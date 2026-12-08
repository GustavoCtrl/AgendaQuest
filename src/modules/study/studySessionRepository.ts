import type { EventId } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import { DataIntegrityError, ValidationError } from '@/core/errors';

import type {
  ReviewRating,
  StudySession,
  StudySessionId,
  StudySessionTarget,
  StudySubjectId,
  StudyTopicId,
} from './types';
import { REVIEW_RATING } from './types';

export interface StudySessionRow {
  readonly id: string;
  readonly event_id: string;
  readonly topic_id: string | null;
  readonly subject_id: string | null;
  readonly duration_sec: number;
  readonly self_rating: number | null;
  readonly studied_at: number | null;
  readonly timer_started_at: number | null;
  readonly duration_is_planned: number;
  readonly created_at: number;
  readonly updated_at: number;
}

const TABLE = 'study_sessions';
export const STUDY_SESSION_COLUMN_NAMES = [
  'id',
  'event_id',
  'topic_id',
  'subject_id',
  'duration_sec',
  'self_rating',
  'studied_at',
  'created_at',
  'updated_at',
  // Migration v2 (ADD COLUMN acrescenta no fim da tabela).
  'timer_started_at',
  'duration_is_planned',
] as const;
const COLUMNS = STUDY_SESSION_COLUMN_NAMES.join(', ');

const RATINGS: readonly number[] = Object.values(REVIEW_RATING);

function rowTarget(row: StudySessionRow): StudySessionTarget {
  if (row.topic_id !== null && row.subject_id === null) {
    return { topicId: row.topic_id as StudyTopicId, subjectId: null };
  }
  if (row.topic_id === null && row.subject_id !== null) {
    return { topicId: null, subjectId: row.subject_id as StudySubjectId };
  }
  throw new DataIntegrityError(TABLE, row.id, 'exactly one of topic_id and subject_id must be set');
}

export function rowToStudySession(row: StudySessionRow): StudySession {
  if (row.self_rating !== null && !RATINGS.includes(row.self_rating)) {
    throw new DataIntegrityError(TABLE, row.id, `invalid self_rating ${row.self_rating}`);
  }
  if (row.duration_is_planned !== 0 && row.duration_is_planned !== 1) {
    throw new DataIntegrityError(TABLE, row.id, 'duration_is_planned must be 0 or 1');
  }
  return {
    ...rowTarget(row),
    id: row.id as StudySessionId,
    eventId: row.event_id as EventId,
    durationSec: row.duration_sec,
    selfRating: row.self_rating as ReviewRating | null,
    studiedAt: row.studied_at,
    timerStartedAt: row.timer_started_at,
    durationIsPlanned: row.duration_is_planned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface StudySessionRepository {
  /**
   * Cria a sessão (extensão 1:1) de um bloco de estudo. Lança ValidationError se o evento não for
   * um bloco de estudo vivo (eventId) ou se o tópico não existir mais (topicId).
   */
  createForBlock(eventId: EventId, topicId: StudyTopicId): Promise<StudySession>;
  /** Sessão do evento; null = o evento não tem sessão. */
  getByEventId(eventId: EventId): Promise<StudySession | null>;
  /**
   * Troca o tópico enquanto a sessão não foi concluída (studied_at nulo). null = não existe ou já
   * concluída (o tópico fica fixo). Lança ValidationError (topicId) se o tópico não existir mais.
   */
  changeTopic(eventId: EventId, topicId: StudyTopicId): Promise<StudySession | null>;
}

export function createStudySessionRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): StudySessionRepository {
  async function getByEventId(eventId: EventId): Promise<StudySession | null> {
    const row = await db.getFirst<StudySessionRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE event_id = ?`,
      [eventId],
    );
    return row === null ? null : rowToStudySession(row);
  }

  async function assertLiveTopic(topicId: StudyTopicId): Promise<void> {
    const topic = await db.getFirst<{ id: string }>(
      'SELECT id FROM study_topics WHERE id = ? AND deleted_at IS NULL',
      [topicId],
    );
    if (topic === null) throw new ValidationError([{ field: 'topicId', rule: 'invalid' }]);
  }

  return {
    getByEventId,

    async createForBlock(eventId, topicId) {
      const event = await db.getFirst<{ module_type: string; kind: string }>(
        'SELECT module_type, kind FROM events WHERE id = ? AND deleted_at IS NULL',
        [eventId],
      );
      if (event === null || event.module_type !== 'study' || event.kind !== 'study_block') {
        throw new ValidationError([{ field: 'eventId', rule: 'invalid' }]);
      }
      await assertLiveTopic(topicId);

      const id = ids.newId<StudySessionId>();
      const now = clock.now();
      await db.run(
        `INSERT INTO ${TABLE} (id, event_id, topic_id, subject_id, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, ?)`,
        [id, eventId, topicId, now, now],
      );
      const created = await getByEventId(eventId);
      if (created === null) throw new Error('study session not found after insert');
      return created;
    },

    async changeTopic(eventId, topicId) {
      await assertLiveTopic(topicId);
      const result = await db.run(
        `UPDATE ${TABLE} SET topic_id = ?, updated_at = ?
         WHERE event_id = ? AND studied_at IS NULL AND topic_id IS NOT NULL`,
        [topicId, clock.now(), eventId],
      );
      return result.changes === 0 ? null : getByEventId(eventId);
    },
  };
}
