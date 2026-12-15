import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { isSameDay } from '../agenda/calendar';
import { useDeviceDependencies } from '../database/useDeviceDependencies';
import type { LevelProgress } from './level';
import { levelProgress } from './level';
import { createSettingsRepository } from '../settings/settingsRepository';
import type { BodyReading, MeasuredBody } from './avatarMeasurements';
import { measuredBodyType, resolveAvatarBody } from './avatarMeasurements';
import type { CharacterCondition } from './characterCondition';
import { readBodyReading, readCharacterCondition, readCharacterStats } from './characterRepository';
import { useSimulatedCondition } from './simulatedCondition';
import type { AttributeXp, AvatarConfig } from './types';
import { createXpLedgerRepository, totalXp } from './xpLedgerRepository';
import type { GainGroup } from './xpText';
import { groupGains } from './xpText';

/** Um evento concluído gera no máximo 4 entradas (Disciplina + até 3 do módulo). */
const MAX_ENTRIES_PER_EVENT = 4;

export interface CharacterSnapshot {
  readonly xp: AttributeXp;
  readonly progress: LevelProgress;
  /** Como foi salvo; null = ainda não personalizado (desenha-se o avatar padrão). */
  readonly avatar: AvatarConfig | null;
  /**
   * O avatar como é desenhado: com "Refletir minhas medidas", o tipo de corpo vem das medidas
   * (avatarMeasurements.ts). É este que vai para o AvatarImage.
   */
  readonly look: AvatarConfig | null;
  /** Peso e cintura mais recentes e a altura (para o Editor explicar o tipo de corpo). */
  readonly reading: BodyReading;
  readonly heightCm: number | null;
  readonly measured: MeasuredBody;
  /** Como ele está pelos últimos dias (Em ritmo, Largado...). */
  readonly condition: CharacterCondition;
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
 * XP, nível, avatar, estado e (opcional) últimos ganhos do personagem. `reload` ao voltar o foco
 * para a tela: o XP muda no Modo Foco, que é outra tela. Relê sozinho quando o app volta para a
 * frente em outro dia: o estado depende de quantos dias se passaram.
 */
export function useCharacter(options: { readonly recentGains?: number } = {}): {
  readonly state: CharacterState;
  reload(): void;
} {
  const deps = useDeviceDependencies();
  const ledger = useMemo(() => createXpLedgerRepository(deps), [deps]);
  const settings = useMemo(() => createSettingsRepository(deps), [deps]);
  const recentGains = options.recentGains ?? 0;
  const [state, setState] = useState<CharacterState>({ status: 'loading' });
  const loadedAt = useRef<number | null>(null);

  const reload = useCallback(() => {
    const load = async (): Promise<CharacterSnapshot> => {
      const now = deps.clock.now();
      const { xp, avatar } = await readCharacterStats(deps.db);
      const reading = await readBodyReading(deps.db);
      const heightCm = await settings.get('profile.heightCm');
      const measured = measuredBodyType({ reading, heightCm, strengthXp: xp.strength });
      const look =
        avatar === null || !avatar.reflectMeasurements
          ? avatar
          : resolveAvatarBody(avatar, measured);
      const condition = await readCharacterCondition(deps.db, now);
      const recent =
        recentGains > 0
          ? groupGains(await ledger.recent(recentGains * MAX_ENTRIES_PER_EVENT), recentGains)
          : [];
      return {
        xp,
        progress: levelProgress(totalXp(xp)),
        avatar,
        look,
        reading,
        heightCm,
        measured,
        condition,
        recent,
        loadedAt: now,
      };
    };
    load().then(
      (character) => {
        loadedAt.current = character.loadedAt;
        setState({ status: 'ready', character });
      },
      (error: unknown) => setState({ status: 'error', error }),
    );
  }, [ledger, settings, recentGains, deps]);

  useEffect(reload, [reload]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || loadedAt.current === null) return;
      if (!isSameDay(loadedAt.current, deps.clock.now())) reload();
    });
    return () => subscription.remove();
  }, [deps, reload]);

  // Só em desenvolvimento: estado forçado na galeria do avatar.
  const simulated = useSimulatedCondition();
  const shown = useMemo<CharacterState>(
    () =>
      simulated === null || state.status !== 'ready'
        ? state
        : { status: 'ready', character: { ...state.character, condition: simulated } },
    [state, simulated],
  );

  return { state: shown, reload };
}
