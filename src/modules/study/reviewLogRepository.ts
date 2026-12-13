import type { RepositoryDependencies } from '@/core/database/repository';

import type { ReviewLog, ReviewLogId } from './types';
import { REVIEW_RATING } from './types';

export interface ReviewTally {
  /** Respostas da sessão. */
  readonly answered: number;
  /** Respostas Bom ou Fácil: a taxa de acerto é remembered / answered. */
  readonly remembered: number;
}

export interface ReviewLogRepository {
  /** Grava uma resposta. O histórico só recebe registros: um trigger impede UPDATE. */
  append(log: Omit<ReviewLog, 'id'>): Promise<ReviewLog>;
  /**
   * Quantos cards a sessão de revisão já respondeu, e de quantos a PRIMEIRA resposta foi Bom ou
   * Fácil (um card errado e revisto no fim da sessão conta uma vez, como não lembrado).
   */
  tally(sessionId: string): Promise<ReviewTally>;
}

export function createReviewLogRepository({
  db,
  ids,
}: RepositoryDependencies): ReviewLogRepository {
  return {
    async append(input) {
      const log: ReviewLog = { ...input, id: ids.newId<ReviewLogId>() };
      await db.run(
        `INSERT INTO review_logs (id, flashcard_id, session_id, rating, reviewed_at, due_at,
           prev_interval_days, new_interval_days, prev_ease_factor, new_ease_factor, response_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          log.id,
          log.flashcardId,
          log.sessionId,
          log.rating,
          log.reviewedAt,
          log.dueAt,
          log.prevIntervalDays,
          log.newIntervalDays,
          log.prevEaseFactor,
          log.newEaseFactor,
          log.responseMs,
        ],
      );
      return log;
    },

    async tally(sessionId) {
      const row = await db.getFirst<{ answered: number; remembered: number | null }>(
        // Coluna solta com min(): o SQLite devolve a nota da linha da primeira resposta do card.
        `SELECT count(*) AS answered, sum(rating >= ?1) AS remembered
         FROM (SELECT rating, min(reviewed_at) FROM review_logs
               WHERE session_id = ?2 GROUP BY flashcard_id)`,
        [REVIEW_RATING.good, sessionId],
      );
      return { answered: row?.answered ?? 0, remembered: row?.remembered ?? 0 };
    },
  };
}
