import { addDays, startOfDay } from '@/core/agenda/calendar';
import type { EpochMs } from '@/core/types/primitives';
import {
  DEFAULT_EASE,
  MIN_EASE,
  newCardDueAt,
  nextIntervals,
  schedule,
} from '@/modules/study/spacedRepetition';
import type { FlashcardSchedule, ReviewRating } from '@/modules/study/types';
import { REVIEW_RATING } from '@/modules/study/types';

const { again, hard, good, easy } = REVIEW_RATING;
/** 6 de dez. de 2026, 21:30 em São Paulo (o jest roda nesse fuso). */
const NOW = new Date(2026, 11, 6, 21, 30).getTime() as EpochMs;

const NEW_CARD: FlashcardSchedule = {
  state: 'new',
  easeFactor: DEFAULT_EASE,
  intervalDays: 0,
  repetitions: 0,
  lapses: 0,
  nextReviewAt: newCardDueAt(NOW),
  lastReviewedAt: null,
};

/** Responde em sequência, cada resposta no dia em que o card venceu. */
function answer(card: FlashcardSchedule, ratings: readonly ReviewRating[]): FlashcardSchedule[] {
  const history: FlashcardSchedule[] = [];
  let current = card;
  let at = NOW;
  for (const rating of ratings) {
    current = schedule(current, rating, at);
    history.push(current);
    at = (current.nextReviewAt ?? at) + 20 * 3_600_000;
  }
  return history;
}

describe('newCardDueAt', () => {
  it('a primeira revisão é no dia seguinte, à meia-noite local', () => {
    expect(newCardDueAt(NOW)).toBe(new Date(2026, 11, 7).getTime());
  });
});

describe('nextIntervals', () => {
  it('card novo: Errei, Difícil e Bom voltam amanhã; Fácil em 4 dias', () => {
    expect(nextIntervals(NEW_CARD)).toEqual({ [again]: 1, [hard]: 1, [good]: 1, [easy]: 4 });
  });

  it('segundo acerto: Bom dá 4 dias', () => {
    const [first] = answer(NEW_CARD, [good]);
    expect(first && nextIntervals(first)).toEqual({ [again]: 1, [hard]: 1, [good]: 4, [easy]: 5 });
  });

  it('cada nota dá um intervalo maior que a anterior, mesmo com a facilidade no piso', () => {
    const preview = nextIntervals({
      state: 'review',
      easeFactor: MIN_EASE,
      intervalDays: 1,
      repetitions: 3,
    });
    expect(preview).toEqual({ [again]: 1, [hard]: 1, [good]: 2, [easy]: 3 });
  });
});

describe('schedule', () => {
  it('Bom em sequência: 1 → 4 → 10 → 25 → 63 dias, e o card fica dominado', () => {
    const history = answer(NEW_CARD, [good, good, good, good, good]);
    expect(history.map((card) => card.intervalDays)).toEqual([1, 4, 10, 25, 63]);
    expect(history.map((card) => card.state)).toEqual([
      'review',
      'review',
      'review',
      'review',
      'mastered',
    ]);
    expect(history.map((card) => card.repetitions)).toEqual([1, 2, 3, 4, 5]);
    expect(history.every((card) => card.easeFactor === DEFAULT_EASE)).toBe(true);
  });

  it('vence à meia-noite local do dia: o card vence "no dia X"', () => {
    const next = schedule(NEW_CARD, easy, NOW);
    expect(next.nextReviewAt).toBe(addDays(startOfDay(NOW), 4));
    expect(next.lastReviewedAt).toBe(NOW);
  });

  it('Errei num card aprendido: lapso, facilidade −0,2, reaprende a partir de amanhã', () => {
    const [, learned] = answer(NEW_CARD, [good, good]);
    if (learned === undefined) throw new Error('sem histórico');
    const lapsed = schedule(learned, again, NOW);
    expect(lapsed).toMatchObject({
      state: 'relearning',
      intervalDays: 1,
      repetitions: 0,
      lapses: 1,
      easeFactor: 2.3,
      nextReviewAt: addDays(startOfDay(NOW), 1),
    });
  });

  it('Errei de novo enquanto reaprende, ou num card novo, não pune duas vezes', () => {
    const [, learned] = answer(NEW_CARD, [good, good]);
    if (learned === undefined) throw new Error('sem histórico');
    const twice = schedule(schedule(learned, again, NOW), again, NOW);
    expect(twice).toMatchObject({ state: 'relearning', lapses: 1, easeFactor: 2.3 });

    expect(schedule(NEW_CARD, again, NOW)).toMatchObject({
      state: 'learning',
      lapses: 0,
      easeFactor: DEFAULT_EASE,
      intervalDays: 1,
    });
  });

  it('Difícil: intervalo × 1,2 e facilidade −0,15; Fácil: bônus e facilidade +0,15', () => {
    const [, , third] = answer(NEW_CARD, [good, good, good]); // 10 dias
    if (third === undefined) throw new Error('sem histórico');
    expect(schedule(third, hard, NOW)).toMatchObject({ intervalDays: 12, easeFactor: 2.35 });
    expect(schedule(third, easy, NOW)).toMatchObject({ intervalDays: 33, easeFactor: 2.65 });
  });

  it('a facilidade nunca fica abaixo de 1,3', () => {
    let card: FlashcardSchedule = {
      ...NEW_CARD,
      easeFactor: 1.35,
      repetitions: 2,
      intervalDays: 4,
    };
    card = schedule(card, hard, NOW);
    expect(card.easeFactor).toBe(MIN_EASE);
    card = schedule(card, again, NOW);
    expect(card.easeFactor).toBe(MIN_EASE);
  });

  it('acerto que chega a 60 dias deixa dominado; Errei num dominado volta a reaprender', () => {
    const mastered = schedule(
      { ...NEW_CARD, state: 'review', repetitions: 4, intervalDays: 24 },
      good,
      NOW,
    );
    expect(mastered).toMatchObject({ state: 'mastered', intervalDays: 60 });
    expect(schedule(mastered, again, NOW)).toMatchObject({ state: 'relearning', lapses: 1 });
  });
});
