import type { RepositoryDependencies } from '@/core/database/repository';
import { DataIntegrityError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import { DEFAULT_EASE, newCardDueAt } from './spacedRepetition';
import type {
  Flashcard,
  FlashcardId,
  FlashcardOrigin,
  FlashcardSchedule,
  FlashcardState,
  StudySessionId,
  StudyTopicId,
} from './types';
import { FLASHCARD_ORIGINS, FLASHCARD_STATES } from './types';

export interface FlashcardRow {
  readonly id: string;
  readonly topic_id: string;
  readonly source_session_id: string | null;
  readonly origin: string;
  readonly front: string;
  readonly back: string;
  readonly state: string;
  readonly ease_factor: number;
  readonly interval_days: number;
  readonly repetitions: number;
  readonly lapses: number;
  readonly next_review_at: number | null;
  readonly last_reviewed_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'flashcards';
export const FLASHCARD_COLUMN_NAMES = [
  'id',
  'topic_id',
  'source_session_id',
  'origin',
  'front',
  'back',
  'state',
  'ease_factor',
  'interval_days',
  'repetitions',
  'lapses',
  'next_review_at',
  'last_reviewed_at',
  'created_at',
  'updated_at',
  'deleted_at',
] as const;
const COLUMNS = FLASHCARD_COLUMN_NAMES.join(', ');

/**
 * Card que ainda entra nas revisões automáticas: nem excluído, nem dominado, nem arquivado.
 * Escrito igual à condição do índice parcial idx_flashcards_topic_due (migration 0009): só assim
 * o SQLite usa o índice.
 */
export const ACTIVE_CARD =
  "deleted_at IS NULL AND state IN ('new', 'learning', 'review', 'relearning')";

function isState(value: string): value is FlashcardState {
  return (FLASHCARD_STATES as readonly string[]).includes(value);
}

function isOrigin(value: string): value is FlashcardOrigin {
  return (FLASHCARD_ORIGINS as readonly string[]).includes(value);
}

export function rowToFlashcard(row: FlashcardRow): Flashcard {
  if (!isState(row.state)) {
    throw new DataIntegrityError(TABLE, row.id, `unknown state "${row.state}"`);
  }
  if (!isOrigin(row.origin)) {
    throw new DataIntegrityError(TABLE, row.id, `unknown origin "${row.origin}"`);
  }
  return {
    id: row.id as FlashcardId,
    topicId: row.topic_id as StudyTopicId,
    sourceSessionId: row.source_session_id as StudySessionId | null,
    origin: row.origin,
    front: row.front,
    back: row.back,
    state: row.state,
    easeFactor: row.ease_factor,
    intervalDays: row.interval_days,
    repetitions: row.repetitions,
    lapses: row.lapses,
    nextReviewAt: row.next_review_at,
    lastReviewedAt: row.last_reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

/** Cards por página na lista do tópico: devolver todas as linhas custa caro no aparelho. */
export const FLASHCARD_PAGE_SIZE = 20;

/** Onde a página seguinte começa: o último card da página anterior. */
export interface FlashcardCursor {
  readonly createdAt: EpochMs;
  readonly id: FlashcardId;
}

export interface FlashcardPage {
  readonly cards: readonly Flashcard[];
  /** null = não há mais cards. */
  readonly next: FlashcardCursor | null;
}

export interface NewFlashcardInput {
  readonly topicId: StudyTopicId;
  readonly sourceSessionId: StudySessionId | null;
  readonly origin?: FlashcardOrigin;
  /** Já validados e sem espaços nas pontas (flashcardService). */
  readonly front: string;
  readonly back: string;
}

export interface FlashcardRepository {
  /** Card novo: vence no dia seguinte. Não confere o tópico (o serviço confere). */
  create(input: NewFlashcardInput): Promise<Flashcard>;
  /** Só cards não excluídos. */
  getById(id: FlashcardId): Promise<Flashcard | null>;
  /**
   * Uma página dos cards vivos do tópico (qualquer estado), do mais novo para o mais antigo,
   * começando depois de `after` (null = do começo).
   */
  topicPage(
    topicId: StudyTopicId,
    after?: FlashcardCursor | null,
    limit?: number,
  ): Promise<FlashcardPage>;
  /** Troca frente e verso. null = não existe (ou foi excluído). */
  updateText(id: FlashcardId, front: string, back: string): Promise<Flashcard | null>;
  /** Grava o agendamento depois de uma resposta. null = não existe. */
  applySchedule(id: FlashcardId, next: FlashcardSchedule): Promise<Flashcard | null>;
  /** Exclusão lógica: o histórico de respostas fica. false = não existia ou já excluído. */
  softDelete(id: FlashcardId): Promise<boolean>;
  /** Vencimento mais cedo entre os cards que entram nas revisões; null = nenhum. */
  earliestDue(topicId: StudyTopicId): Promise<EpochMs | null>;
  /**
   * Cards de uma revisão: os do tópico que vencem antes de `dueBefore` e ainda não foram
   * respondidos nesta sessão de revisão, do vencimento mais antigo ao mais novo.
   */
  dueForReview(
    topicId: StudyTopicId,
    dueBefore: EpochMs,
    sessionId: StudySessionId,
  ): Promise<Flashcard[]>;
}

export function createFlashcardRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): FlashcardRepository {
  async function getById(id: FlashcardId): Promise<Flashcard | null> {
    const row = await db.getFirst<FlashcardRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToFlashcard(row);
  }

  return {
    getById,

    async create(input) {
      const now = clock.now();
      const card: Flashcard = {
        id: ids.newId<FlashcardId>(),
        topicId: input.topicId,
        sourceSessionId: input.sourceSessionId,
        origin: input.origin ?? 'manual',
        front: input.front,
        back: input.back,
        state: 'new',
        easeFactor: DEFAULT_EASE,
        intervalDays: 0,
        repetitions: 0,
        lapses: 0,
        nextReviewAt: newCardDueAt(now),
        lastReviewedAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.run(
        `INSERT INTO ${TABLE} (${COLUMNS})
         VALUES (${FLASHCARD_COLUMN_NAMES.map(() => '?').join(', ')})`,
        [
          card.id,
          card.topicId,
          card.sourceSessionId,
          card.origin,
          card.front,
          card.back,
          card.state,
          card.easeFactor,
          card.intervalDays,
          card.repetitions,
          card.lapses,
          card.nextReviewAt,
          card.lastReviewedAt,
          now,
          now,
          null,
        ],
      );
      return card;
    },

    async topicPage(topicId, after = null, limit = FLASHCARD_PAGE_SIZE) {
      // Um a mais que o pedido diz se existe a página seguinte, sem contar o tópico inteiro.
      const rows = await db.getAll<FlashcardRow>(
        `SELECT ${COLUMNS} FROM ${TABLE}
         WHERE topic_id = ?1 AND deleted_at IS NULL
           AND (?2 IS NULL OR created_at < ?2 OR (created_at = ?2 AND id < ?3))
         ORDER BY created_at DESC, id DESC
         LIMIT ?4`,
        [topicId, after?.createdAt ?? null, after?.id ?? null, limit + 1],
      );
      const cards = rows.slice(0, limit).map(rowToFlashcard);
      const last = cards[cards.length - 1];
      return {
        cards,
        next:
          rows.length > limit && last !== undefined
            ? { createdAt: last.createdAt, id: last.id }
            : null,
      };
    },

    async updateText(id, front, back) {
      const result = await db.run(
        `UPDATE ${TABLE} SET front = ?, back = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [front, back, clock.now(), id],
      );
      return result.changes === 0 ? null : getById(id);
    },

    async applySchedule(id, next) {
      const result = await db.run(
        `UPDATE ${TABLE} SET state = ?, ease_factor = ?, interval_days = ?, repetitions = ?,
           lapses = ?, next_review_at = ?, last_reviewed_at = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          next.state,
          next.easeFactor,
          next.intervalDays,
          next.repetitions,
          next.lapses,
          next.nextReviewAt,
          next.lastReviewedAt,
          clock.now(),
          id,
        ],
      );
      return result.changes === 0 ? null : getById(id);
    },

    async softDelete(id) {
      const now = clock.now();
      const result = await db.run(
        `UPDATE ${TABLE} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        [now, now, id],
      );
      return result.changes > 0;
    },

    async earliestDue(topicId) {
      const row = await db.getFirst<{ due: number | null }>(
        `SELECT min(next_review_at) AS due FROM ${TABLE} WHERE topic_id = ? AND ${ACTIVE_CARD}`,
        [topicId],
      );
      return row?.due ?? null;
    },

    async dueForReview(topicId, dueBefore, sessionId) {
      const rows = await db.getAll<FlashcardRow>(
        `SELECT ${COLUMNS} FROM ${TABLE}
         WHERE topic_id = ?1 AND ${ACTIVE_CARD} AND next_review_at < ?2
           AND NOT EXISTS (
             SELECT 1 FROM review_logs r WHERE r.session_id = ?3 AND r.flashcard_id = ${TABLE}.id
           )
         ORDER BY next_review_at, created_at, id`,
        [topicId, dueBefore, sessionId],
      );
      return rows.map(rowToFlashcard);
    },
  };
}
