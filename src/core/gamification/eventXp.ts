import type { AgendaEvent } from '../agenda/types';
import type { RepositoryDependencies } from '../database/repository';
import type { XpLedgerEntry } from './types';
import { createXpLedgerRepository } from './xpLedgerRepository';
import type { XpAward } from './xpRules';
import { disciplineAward } from './xpRules';

/**
 * O que o módulo do evento acrescenta ao XP de Disciplina quando ele é concluído (treino com
 * séries → Força; bloco de estudo → Intelecto...). Entregue pela raiz do app (src/modules/xpRewards),
 * para o núcleo dar XP sem importar os módulos. Lê o banco por `deps` (a mesma transação).
 */
export type ModuleXpRewards = (
  deps: RepositoryDependencies,
  event: AgendaEvent,
) => Promise<readonly XpAward[]>;

export const NO_MODULE_XP: ModuleXpRewards = async () => [];

/** O que mudou no XP com uma mudança de situação. */
export interface XpChange {
  readonly granted: readonly XpLedgerEntry[];
  readonly revoked: readonly XpLedgerEntry[];
}

export const NO_XP_CHANGE: XpChange = { granted: [], revoked: [] };

/**
 * Deixa o XP do evento de acordo com a situação dele, logo depois de mudá-la (na mesma transação):
 * concluído → ganha (Disciplina + módulo), uma única vez; qualquer outra situação → perde só o
 * que este evento tinha dado (Reabrir). Pular nunca dá XP.
 */
export async function settleEventXp(
  deps: RepositoryDependencies,
  event: AgendaEvent,
  moduleRewards: ModuleXpRewards,
): Promise<XpChange> {
  const ledger = createXpLedgerRepository(deps);
  if (event.status !== 'completed' || event.deletedAt !== null) {
    return { granted: [], revoked: await ledger.revokeSource(event.id) };
  }
  const awards = [
    disciplineAward(event.startAt, event.completedAt),
    ...(await moduleRewards(deps, event)),
  ];
  const granted = await ledger.grant(
    awards
      .filter((award) => award.amount > 0)
      .map((award) => ({
        ...award,
        sourceId: event.id,
        isDemo: event.isDemo,
        earnedAt: event.completedAt,
      })),
  );
  return { granted, revoked: [] };
}

/** Evento excluído: o XP dele sai junto. */
export async function revokeEventXp(
  deps: RepositoryDependencies,
  eventId: string,
): Promise<readonly XpLedgerEntry[]> {
  return createXpLedgerRepository(deps).revokeSource(eventId);
}
