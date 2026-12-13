import type { ReviewTally } from './reviewLogRepository';
import type { Flashcard, ReviewRating } from './types';
import { REVIEW_RATING } from './types';

/** Um card na fila da revisão. `retry` = errado nesta revisão, volta no fim (não conta de novo). */
export interface QueueItem {
  readonly card: Flashcard;
  readonly retry: boolean;
}

export interface ReviewProgress {
  readonly queue: readonly QueueItem[];
  /** Respostas desta revisão, contando cada card pela primeira (como no banco). */
  readonly tally: ReviewTally;
}

/** A fila ao abrir: os cards que faltam, na ordem do vencimento; depois os errados a rever. */
export function startQueue(
  cards: readonly Flashcard[],
  retry: readonly Flashcard[] = [],
): QueueItem[] {
  return [
    ...cards.map((card) => ({ card, retry: false })),
    ...retry.map((card) => ({ card, retry: true })),
  ];
}

/**
 * Depois de responder o primeiro da fila: ele sai; se errou, volta no fim como o banco o deixou
 * (`rated`). Só a primeira resposta de cada card entra no placar.
 */
export function afterRating(
  progress: ReviewProgress,
  rating: ReviewRating,
  rated: Flashcard,
): ReviewProgress {
  const [current, ...rest] = progress.queue;
  if (current === undefined) return progress;
  const again = rating === REVIEW_RATING.again;
  return {
    queue: again ? [...rest, { card: rated, retry: true }] : rest,
    tally: current.retry
      ? progress.tally
      : {
          answered: progress.tally.answered + 1,
          remembered: progress.tally.remembered + (rating >= REVIEW_RATING.good ? 1 : 0),
        },
  };
}

/** "Card 3 de 7"; depois da primeira volta, quantos errados faltam rever. */
export function progressText({ queue, tally }: ReviewProgress): string {
  const firstPass = queue.filter((item) => !item.retry).length;
  if (firstPass === 0) {
    return queue.length === 1
      ? 'Revendo 1 card que você errou'
      : `Revendo ${queue.length} cards que você errou`;
  }
  return `Card ${tally.answered + 1} de ${tally.answered + firstPass}`;
}
