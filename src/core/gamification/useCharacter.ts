import { useCallback, useEffect, useMemo, useState } from 'react';

import { useDeviceDependencies } from '../database/useDeviceDependencies';
import type { LevelProgress } from './level';
import { levelProgress } from './level';
import { readCharacterStats } from './characterRepository';
import type { AttributeXp, AvatarConfig } from './types';
import { createXpLedgerRepository, totalXp } from './xpLedgerRepository';
import type { GainGroup } from './xpText';
import { groupGains } from './xpText';

/** Um evento concluído gera no máximo 4 entradas (Disciplina + até 3 do módulo). */
const MAX_ENTRIES_PER_EVENT = 4;

export interface CharacterSnapshot {
  readonly xp: AttributeXp;
  readonly progress: LevelProgress;
  /** null = ainda não personalizado (desenha-se o avatar padrão). */
  readonly avatar: AvatarConfig | null;
  /** Últimos ganhos, um por evento (vazio se não pedido). */
  readonly recent: readonly GainGroup[];
  /** Quando foi lido (para datas relativas a "agora" sem chamar o relógio ao desenhar). */
  readonly loadedAt: number;
}

export type CharacterState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly character: CharacterSnapshot }
  | { readonly status: 'error'; readonly error: unknown };

/**
 * XP, nível, avatar e (opcional) últimos ganhos do personagem. `reload` ao voltar o foco para a tela: o XP
 * muda no Modo Foco, que é outra tela.
 */
export function useCharacter(options: { readonly recentGains?: number } = {}): {
  readonly state: CharacterState;
  reload(): void;
} {
  const deps = useDeviceDependencies();
  const ledger = useMemo(() => createXpLedgerRepository(deps), [deps]);
  const recentGains = options.recentGains ?? 0;
  const [state, setState] = useState<CharacterState>({ status: 'loading' });

  const reload = useCallback(() => {
    const load = async (): Promise<CharacterSnapshot> => {
      const { xp, avatar } = await readCharacterStats(deps.db);
      const recent =
        recentGains > 0
          ? groupGains(await ledger.recent(recentGains * MAX_ENTRIES_PER_EVENT), recentGains)
          : [];
      return {
        xp,
        progress: levelProgress(totalXp(xp)),
        avatar,
        recent,
        loadedAt: deps.clock.now(),
      };
    };
    load().then(
      (character) => setState({ status: 'ready', character }),
      (error: unknown) => setState({ status: 'error', error }),
    );
  }, [ledger, recentGains, deps]);

  useEffect(reload, [reload]);

  return { state, reload };
}
