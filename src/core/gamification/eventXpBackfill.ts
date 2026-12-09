import { createEventRepository } from '../agenda/eventRepository';
import type { EventId } from '../agenda/types';
import type { SqlDatabase } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import type { ModuleXpRewards } from './eventXp';
import { settleEventXp } from './eventXp';

/** Eventos por transação: a fila do banco fica livre entre um lote e outro (a agenda não trava). */
const BATCH_SIZE = 25;

/**
 * XP retroativo (decisão do Passo 11): dá o XP de todo evento já concluído, com as mesmas regras de
 * quem conclui agora (inclusive recordes, comparados com o treino anterior de cada um). Seguro de
 * repetir: o que já foi dado não entra de novo. Devolve quantas entradas novas entraram.
 */
export async function backfillEventXp(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
  moduleRewards: ModuleXpRewards,
): Promise<number> {
  const rows = await deps.db.getAll<{ id: string }>(
    `SELECT id FROM events WHERE deleted_at IS NULL AND status = 'completed'
     ORDER BY start_at, id`,
  );
  let granted = 0;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    granted += await deps.db.transaction(async (tx) => {
      const scoped = { ...deps, db: tx };
      const events = createEventRepository(scoped);
      let added = 0;
      for (const { id } of batch) {
        const event = await events.getById(id as EventId);
        if (event === null || event.status !== 'completed') continue;
        added += (await settleEventXp(scoped, event, moduleRewards)).granted.length;
      }
      return added;
    });
  }
  return granted;
}
