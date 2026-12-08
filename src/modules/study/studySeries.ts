import type { EventSeries, OccurrenceDataProbe } from '@/core/agenda/eventSeries';
import type { EventId, EventSeriesId } from '@/core/agenda/types';
import type { SqlExecutor } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { DataIntegrityError, ValidationError } from '@/core/errors';

import { createStudySessionRepository } from './studySessionRepository';
import type { StudyTopicId } from './types';

/**
 * Blocos de estudo recorrentes (Passo 9c): a série guarda o tópico (study_series) e cada
 * repetição criada ganha a sua própria sessão com ele.
 */

/** Liga a série recém-criada ao tópico. Lança ValidationError (topicId) se o tópico não existe. */
export async function attachStudySeries(
  { db, clock }: RepositoryDependencies,
  seriesId: EventSeriesId,
  topicId: StudyTopicId,
): Promise<void> {
  const topic = await db.getFirst<{ id: string }>(
    'SELECT id FROM study_topics WHERE id = ? AND deleted_at IS NULL',
    [topicId],
  );
  if (topic === null) throw new ValidationError([{ field: 'topicId', rule: 'invalid' }]);
  const now = clock.now();
  await db.run(
    'INSERT INTO study_series (series_id, topic_id, created_at, updated_at) VALUES (?, ?, ?, ?)',
    [seriesId, topicId, now, now],
  );
}

/** Gancho das séries: sessão de cada repetição nova de um bloco de estudo. */
export async function createStudyOccurrenceSessions(
  deps: RepositoryDependencies,
  series: EventSeries,
  eventIds: readonly EventId[],
): Promise<void> {
  if (series.moduleType !== 'study' || series.kind !== 'study_block') return;
  const row = await deps.db.getFirst<{ topic_id: string }>(
    'SELECT topic_id FROM study_series WHERE series_id = ?',
    [series.id],
  );
  // A série e o tópico nascem na mesma transação: faltar é dado corrompido.
  if (row === null) throw new DataIntegrityError('study_series', series.id, 'missing topic');
  const sessions = createStudySessionRepository(deps);
  for (const eventId of eventIds) {
    await sessions.createForOccurrence(eventId, row.topic_id as StudyTopicId);
  }
}

/**
 * Blocos com estudo de verdade: cronômetro usado, concluído ou com texto escrito (resumo,
 * Feynman ou âncoras). Estes não saem da agenda nem mudam de tópico com a série.
 */
export const studyEventsWithData: OccurrenceDataProbe = async (executor: SqlExecutor, eventIds) => {
  if (eventIds.length === 0) return new Set();
  const rows = await executor.getAll<{ readonly event_id: string }>(
    `SELECT s.event_id FROM study_sessions s
     LEFT JOIN study_session_contents c ON c.session_id = s.id
     WHERE s.event_id IN (${eventIds.map(() => '?').join(', ')})
       AND (s.studied_at IS NOT NULL OR s.duration_sec > 0 OR s.timer_started_at IS NOT NULL
         OR trim(coalesce(c.blank_summary, '')) <> ''
         OR trim(coalesce(c.feynman_explanation, '')) <> ''
         OR c.anchor_looks_like IS NOT NULL OR c.anchor_why_exists IS NOT NULL
         OR c.anchor_where_breaks IS NOT NULL)`,
    [...eventIds],
  );
  return new Set(rows.map((row) => row.event_id as EventId));
};
