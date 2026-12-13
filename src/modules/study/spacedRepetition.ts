import { addDays, startOfDay } from '@/core/agenda/calendar';
import type { EpochMs } from '@/core/types/primitives';

import type { FlashcardSchedule, ReviewRating } from './types';
import { REVIEW_RATING } from './types';

/**
 * Repetição espaçada (Passo 13): SM-2 adaptado às 4 notas da spec 3.2 (Errei, Difícil, Bom,
 * Fácil). O vencimento é sempre um dia inteiro (meia-noite local): o card vence "no dia X".
 *
 * Bom em sequência dá 1 → 4 → 10 → 25 → 63 dias com a facilidade inicial (2,5), perto do que a
 * spec sugere (24 h, 3 a 7 dias, 2 a 3 semanas, 1 mês).
 */

/** Facilidade de um card novo e o piso dela (o banco tem CHECK >= 1,3). */
export const DEFAULT_EASE = 2.5;
export const MIN_EASE = 1.3;
/** Com um acerto que leva o intervalo a 60 dias ou mais, o card fica "dominado". */
export const MASTERED_INTERVAL_DAYS = 60;

/** Bom no segundo acerto: o card volta em 4 dias, qualquer que seja a facilidade. */
const SECOND_GOOD_DAYS = 4;
/** Fácil num card novo. */
const FIRST_EASY_DAYS = 4;
const HARD_FACTOR = 1.2;
const EASY_BONUS = 1.3;
const EASE_AFTER_LAPSE = -0.2;
const EASE_AFTER_HARD = -0.15;
const EASE_AFTER_EASY = 0.15;

/** Intervalo (dias) que cada nota daria ao card agora: os números mostrados nos botões. */
export type IntervalPreview = Readonly<Record<ReviewRating, number>>;

type ScheduleInput = Pick<
  FlashcardSchedule,
  'state' | 'easeFactor' | 'intervalDays' | 'repetitions'
>;

export function nextIntervals(card: ScheduleInput): IntervalPreview {
  const { again, hard, good, easy } = REVIEW_RATING;
  if (card.repetitions === 0) {
    return { [again]: 1, [hard]: 1, [good]: 1, [easy]: FIRST_EASY_DAYS };
  }
  const previous = Math.max(1, card.intervalDays);
  const hardDays = Math.max(1, Math.round(previous * HARD_FACTOR));
  const goodDays = Math.max(
    hardDays + 1,
    Math.round(previous * card.easeFactor),
    card.repetitions === 1 ? SECOND_GOOD_DAYS : 0,
  );
  const easyDays = Math.max(goodDays + 1, Math.round(goodDays * EASY_BONUS));
  return { [again]: 1, [hard]: hardDays, [good]: goodDays, [easy]: easyDays };
}

/** Duas casas: a facilidade não acumula erro de ponto flutuante a cada revisão. */
function clampEase(ease: number): number {
  return Math.max(MIN_EASE, Math.round(ease * 100) / 100);
}

/** O dia (meia-noite local) que fica `days` dias depois do dia de `instant`. */
export function dueDay(instant: EpochMs, days: number): EpochMs {
  return addDays(startOfDay(instant), days);
}

/** Vencimento de um card recém-criado: a primeira revisão é no dia seguinte (24 h da spec). */
export function newCardDueAt(createdAt: EpochMs): EpochMs {
  return dueDay(createdAt, 1);
}

/**
 * O card depois de uma resposta em `reviewedAt`.
 * - Errei: volta amanhã, do começo (repetições 0). Se o card já tinha sido aprendido, é um lapso:
 *   conta em `lapses` e a facilidade cai 0,2. Errar de novo enquanto reaprende não pune duas vezes.
 * - Difícil: intervalo × 1,2, facilidade −0,15.
 * - Bom: intervalo × facilidade.
 * - Fácil: o de Bom × 1,3, facilidade +0,15.
 * Um acerto com intervalo de 60 dias ou mais deixa o card "dominado".
 */
export function schedule(
  card: ScheduleInput & Pick<FlashcardSchedule, 'lapses'>,
  rating: ReviewRating,
  reviewedAt: EpochMs,
): FlashcardSchedule {
  const intervalDays = nextIntervals(card)[rating];
  const base = { lastReviewedAt: reviewedAt, nextReviewAt: dueDay(reviewedAt, intervalDays) };

  if (rating === REVIEW_RATING.again) {
    const lapse = card.repetitions > 0;
    return {
      ...base,
      state: lapse ? 'relearning' : card.state === 'relearning' ? 'relearning' : 'learning',
      easeFactor: lapse ? clampEase(card.easeFactor + EASE_AFTER_LAPSE) : card.easeFactor,
      intervalDays,
      repetitions: 0,
      lapses: card.lapses + (lapse ? 1 : 0),
    };
  }

  const easeChange =
    rating === REVIEW_RATING.hard
      ? EASE_AFTER_HARD
      : rating === REVIEW_RATING.easy
        ? EASE_AFTER_EASY
        : 0;
  return {
    ...base,
    state: intervalDays >= MASTERED_INTERVAL_DAYS ? 'mastered' : 'review',
    easeFactor: clampEase(card.easeFactor + easeChange),
    intervalDays,
    repetitions: card.repetitions + 1,
    lapses: card.lapses,
  };
}
