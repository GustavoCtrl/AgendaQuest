import type { SqlDatabase } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import type { ModuleXpRewards, XpChange } from '../gamification/eventXp';
import { NO_XP_CHANGE, settleEventXp } from '../gamification/eventXp';
import { createEventRepository } from './eventRepository';
import type { AgendaEvent, EventId, EventStatus } from './types';

export interface StatusChange {
  /** Evento como ficou no banco; null = não existe mais. */
  readonly event: AgendaEvent | null;
  readonly xp: XpChange;
}

export interface EventStatusService {
  /**
   * Muda a situação e acerta o XP na mesma transação (Concluir dá, Reabrir tira o que o evento
   * deu). Lança ValidationError se a situação for inválida.
   */
  setStatus(eventId: EventId, status: EventStatus): Promise<StatusChange>;
}

export function createEventStatusService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
  moduleRewards: ModuleXpRewards,
): EventStatusService {
  return {
    setStatus(eventId, status) {
      return deps.db.transaction(async (tx) => {
        const scoped = { ...deps, db: tx };
        const event = await createEventRepository(scoped).setStatus(eventId, status);
        if (event === null) return { event: null, xp: NO_XP_CHANGE };
        return { event, xp: await settleEventXp(scoped, event, moduleRewards) };
      });
    },
  };
}
