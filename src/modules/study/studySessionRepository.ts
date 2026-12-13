import type { EventId } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import { DataIntegrityError, ValidationError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import type {
  ReviewRating,
  StudySession,
  StudySessionId,
  StudySessionTarget,
  StudySubjectId,
  StudyTopicId,
} from './types';
import type { TopicHistory } from './studyTimer';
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
  readonly review_planned_at: number | null;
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
  // Migration v9.
  'review_planned_at',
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
  /**
   * Sessão de uma repetição de bloco recorrente, criada junto com o evento. O tópico vem da série
   * e pode já ter sido excluído (a tela mostra "tópico excluído", como num bloco avulso).
   */
  createForOccurrence(eventId: EventId, topicId: StudyTopicId): Promise<void>;
  /**
   * Sessão de um evento de revisão marcado pelo app, com o início que ele deu ao evento
   * (review_planned_at). O evento já precisa existir.
   */
  createForReview(eventId: EventId, topicId: StudyTopicId, plannedAt: EpochMs): Promise<void>;
  /** Sessão do evento; null = o evento não tem sessão. */
  getByEventId(eventId: EventId): Promise<StudySession | null>;
  /**
   * A revisão em aberto (agendada ou em andamento) do tópico com o início mais tarde, e o início que
   * o app deu a ela (null = início que não foi o app que deu). null = nenhuma.
   */
  pendingReview(
    topicId: StudyTopicId,
  ): Promise<{ readonly eventId: EventId; readonly plannedAt: EpochMs | null } | null>;
  /** Anota o início que o app deu à revisão ao movê-la. */
  setReviewPlannedAt(eventId: EventId, plannedAt: EpochMs): Promise<void>;
  /**
   * Troca o tópico enquanto a sessão não foi concluída (studied_at nulo). null = não existe ou já
   * concluída (o tópico fica fixo). Lança ValidationError (topicId) se o tópico não existir mais.
   */
  changeTopic(eventId: EventId, topicId: StudyTopicId): Promise<StudySession | null>;
  /**
   * Liga o cronômetro (timer_started_at = agora) se estiver parado e a sessão não foi concluída.
   * Já rodando: nada muda. null = não existe.
   */
  startTimer(eventId: EventId): Promise<StudySession | null>;
  /** Para o cronômetro somando o trecho em andamento a duration_sec. Parado: nada muda. */
  pauseTimer(eventId: EventId): Promise<StudySession | null>;
  /**
   * Pausa os cronômetros de outros blocos (só um roda por vez). Devolve os títulos dos eventos
   * vivos que foram pausados, para avisar na tela.
   */
  pauseOtherTimers(eventId: EventId): Promise<readonly string[]>;
  /**
   * Blocos de estudo concluídos do tópico em eventos vivos, sem contar o evento `exceptEventId`.
   * Revisões não contam.
   */
  topicHistory(topicId: StudyTopicId, exceptEventId: EventId): Promise<TopicHistory>;
  /**
   * Marca a sessão como estudada agora (o cronômetro precisa estar parado). Sem tempo cronometrado,
   * grava `plannedSec` com duration_is_planned = 1 ("(planejado)"). null = não existe, já
   * concluída ou com o cronômetro rodando.
   */
  conclude(eventId: EventId, plannedSec: number): Promise<StudySession | null>;
  /**
   * Desfaz a conclusão (Reabrir): limpa studied_at; a duração planejada sai (não foi estudo
   * medido), o tempo cronometrado fica. null = não existe ou não estava concluída.
   */
  unconclude(eventId: EventId): Promise<StudySession | null>;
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

  /**
   * Relógio que voltou não desconta: o trecho em andamento conta no mínimo zero. CAST: segundos
   * inteiros mesmo se o driver mandar o instante como REAL.
   */
  async function pause(eventId: EventId): Promise<void> {
    const now = clock.now();
    await db.run(
      `UPDATE ${TABLE}
       SET duration_sec = duration_sec + CAST(max(0, ? - timer_started_at) / 1000 AS INTEGER),
           timer_started_at = NULL, updated_at = ?
       WHERE event_id = ? AND timer_started_at IS NOT NULL`,
      [now, now, eventId],
    );
  }

  return {
    getByEventId,

    async createForReview(eventId, topicId, plannedAt) {
      const now = clock.now();
      await db.run(
        `INSERT INTO ${TABLE} (id, event_id, topic_id, subject_id, review_planned_at, created_at,
           updated_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?)`,
        [ids.newId<StudySessionId>(), eventId, topicId, plannedAt, now, now],
      );
    },

    async pendingReview(topicId) {
      // Pelo índice do tópico, só as sessões não concluídas (studied_at nulo); o evento, pela chave.
      const row = await db.getFirst<{ event_id: string; review_planned_at: number | null }>(
        `SELECT s.event_id, s.review_planned_at FROM ${TABLE} s
         CROSS JOIN events e ON e.id = s.event_id
         WHERE s.topic_id = ? AND s.studied_at IS NULL
           AND e.deleted_at IS NULL AND e.kind = 'review'
           AND e.status IN ('scheduled', 'in_progress')
         ORDER BY e.start_at DESC, e.id DESC LIMIT 1`,
        [topicId],
      );
      return row === null
        ? null
        : { eventId: row.event_id as EventId, plannedAt: row.review_planned_at };
    },

    async setReviewPlannedAt(eventId, plannedAt) {
      await db.run(`UPDATE ${TABLE} SET review_planned_at = ?, updated_at = ? WHERE event_id = ?`, [
        plannedAt,
        clock.now(),
        eventId,
      ]);
    },

    async createForOccurrence(eventId, topicId) {
      const now = clock.now();
      await db.run(
        `INSERT INTO ${TABLE} (id, event_id, topic_id, subject_id, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, ?)`,
        [ids.newId<StudySessionId>(), eventId, topicId, now, now],
      );
    },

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

    async startTimer(eventId) {
      const now = clock.now();
      await db.run(
        `UPDATE ${TABLE} SET timer_started_at = ?, updated_at = ?
         WHERE event_id = ? AND timer_started_at IS NULL AND studied_at IS NULL`,
        [now, now, eventId],
      );
      return getByEventId(eventId);
    },

    async pauseTimer(eventId) {
      await pause(eventId);
      return getByEventId(eventId);
    },

    async pauseOtherTimers(eventId) {
      const running = await db.getAll<{ event_id: string; title: string | null }>(
        `SELECT s.event_id, e.title FROM ${TABLE} s
         LEFT JOIN events e ON e.id = s.event_id AND e.deleted_at IS NULL
         WHERE s.timer_started_at IS NOT NULL AND s.event_id <> ?`,
        [eventId],
      );
      for (const row of running) await pause(row.event_id as EventId);
      return running.flatMap((row) => (row.title === null ? [] : [row.title]));
    },

    async conclude(eventId, plannedSec) {
      const now = clock.now();
      // No SET, toda coluna à direita tem o valor de antes do UPDATE.
      const result = await db.run(
        `UPDATE ${TABLE} SET
           duration_is_planned = CASE WHEN duration_sec = 0 THEN 1 ELSE 0 END,
           duration_sec = CASE WHEN duration_sec = 0 THEN ? ELSE duration_sec END,
           studied_at = ?, updated_at = ?
         WHERE event_id = ? AND studied_at IS NULL AND timer_started_at IS NULL`,
        [Math.max(0, Math.round(plannedSec)), now, now, eventId],
      );
      return result.changes === 0 ? null : getByEventId(eventId);
    },

    async unconclude(eventId) {
      const result = await db.run(
        `UPDATE ${TABLE} SET
           duration_sec = CASE WHEN duration_is_planned = 1 THEN 0 ELSE duration_sec END,
           duration_is_planned = 0, studied_at = NULL, updated_at = ?
         WHERE event_id = ? AND studied_at IS NOT NULL`,
        [clock.now(), eventId],
      );
      return result.changes === 0 ? null : getByEventId(eventId);
    },

    async topicHistory(topicId, exceptEventId) {
      const row = await db.getFirst<{ count: number; last: number | null }>(
        `SELECT count(*) AS count, max(s.studied_at) AS last FROM ${TABLE} s
         JOIN events e ON e.id = s.event_id AND e.deleted_at IS NULL AND e.kind = 'study_block'
         WHERE s.topic_id = ? AND s.studied_at IS NOT NULL AND s.event_id <> ?`,
        [topicId, exceptEventId],
      );
      return { count: row?.count ?? 0, lastStudiedAt: row?.last ?? null };
    },
  };
}
