import type { OccurrenceDataProbe } from '@/core/agenda/eventSeries';
import type { EventId } from '@/core/agenda/types';

/**
 * Repetições com registros dos módulos: ao mudar ou encerrar uma série ("Este e os próximos"),
 * estas não saem da agenda nem são reescritas. Hoje: séries de treino registradas. O estudo
 * recorrente (9c) acrescenta sessões com tempo ou conteúdo.
 */
export const occurrenceHasData: OccurrenceDataProbe = async (executor, eventIds) => {
  if (eventIds.length === 0) return new Set();
  const rows = await executor.getAll<{ readonly event_id: string }>(
    `SELECT DISTINCT event_id FROM workout_sets
     WHERE deleted_at IS NULL AND event_id IN (${eventIds.map(() => '?').join(', ')})`,
    [...eventIds],
  );
  return new Set(rows.map((row) => row.event_id as EventId));
};
