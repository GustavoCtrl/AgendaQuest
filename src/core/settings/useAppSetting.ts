import { useCallback, useEffect, useMemo, useState } from 'react';

import { useDatabase } from '../database/DatabaseProvider';
import { systemClock } from '../time/clock';
import { createSettingsRepository } from './settingsRepository';
import type { AppSettingKey, AppSettings } from './types';

export type AppSettingState<K extends AppSettingKey> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly value: AppSettings[K] }
  | { readonly status: 'error'; readonly error: unknown };

export interface AppSettingHandle<K extends AppSettingKey> {
  readonly state: AppSettingState<K>;
  /** Relê do banco (ex.: ao voltar o foco para a tela). */
  reload(): void;
  /** Grava e atualiza o estado. Rejeita com ValidationError se o valor for inválido. */
  set(value: AppSettings[K]): Promise<void>;
}

/** Uma configuração do app, lida do banco. */
export function useAppSetting<K extends AppSettingKey>(key: K): AppSettingHandle<K> {
  const db = useDatabase();
  const repository = useMemo(() => createSettingsRepository({ db, clock: systemClock }), [db]);
  const [state, setState] = useState<AppSettingState<K>>({ status: 'loading' });

  const reload = useCallback(() => {
    repository.get(key).then(
      (value) => setState({ status: 'ready', value }),
      (error: unknown) => setState({ status: 'error', error }),
    );
  }, [repository, key]);

  useEffect(reload, [reload]);

  const set = useCallback(
    async (value: AppSettings[K]) => {
      await repository.set(key, value);
      setState({ status: 'ready', value });
    },
    [repository, key],
  );

  return { state, reload, set };
}
