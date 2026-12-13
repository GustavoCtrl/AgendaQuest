import type { AgendaEvent } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';
import {
  cardCountText,
  cardScheduleText,
  dayAndTimeText,
  intervalText,
  relativeDayText,
  rememberedText,
  reviewPlanText,
} from '@/modules/study/flashcardText';
import type { Flashcard } from '@/modules/study/types';

/** Domingo, 13 de dez. de 2026, 10:00 em São Paulo. */
const NOW = new Date(2026, 11, 13, 10).getTime() as EpochMs;
const at = (day: number, hour = 0, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime() as EpochMs;

const CARD = {
  state: 'review',
  nextReviewAt: at(14),
} as Flashcard;

describe('relativeDayText / dayAndTimeText', () => {
  it('hoje, amanhã ou o dia da semana com a data', () => {
    expect(relativeDayText(at(13, 23), NOW)).toBe('hoje');
    expect(relativeDayText(at(14, 0), NOW)).toBe('amanhã');
    expect(relativeDayText(at(21, 8), NOW)).toBe('seg., 21 de dez.');
    expect(dayAndTimeText(at(14, 19), NOW)).toBe('amanhã, 19:00');
  });
});

describe('cardScheduleText', () => {
  it('diz quando o card volta', () => {
    expect(cardScheduleText(CARD, NOW)).toBe('Revisa amanhã');
    expect(cardScheduleText({ ...CARD, nextReviewAt: at(21) }, NOW)).toBe(
      'Revisa em seg., 21 de dez.',
    );
    expect(cardScheduleText({ ...CARD, nextReviewAt: at(10) }, NOW)).toBe('Revisa hoje');
    expect(cardScheduleText({ ...CARD, nextReviewAt: at(13) }, NOW)).toBe('Revisa hoje');
    expect(cardScheduleText({ ...CARD, nextReviewAt: null }, NOW)).toBe('Sem revisão marcada');
  });

  it('dominado e arquivado não têm data', () => {
    expect(cardScheduleText({ ...CARD, state: 'mastered' }, NOW)).toBe('Dominado');
    expect(cardScheduleText({ ...CARD, state: 'archived' }, NOW)).toBe('Arquivado');
  });
});

describe('reviewPlanText', () => {
  const event = { startAt: at(14, 19) } as AgendaEvent;

  it('marcada, movida ou a que já existia', () => {
    expect(reviewPlanText({ change: 'created', event }, NOW)).toBe(
      'Revisão marcada para amanhã, 19:00.',
    );
    expect(reviewPlanText({ change: 'moved', event }, NOW)).toBe(
      'Revisão movida para amanhã, 19:00.',
    );
    expect(reviewPlanText({ change: 'kept', event }, NOW)).toBe('Próxima revisão: amanhã, 19:00.');
  });

  it('sem revisão: nada a dizer', () => {
    expect(reviewPlanText({ change: 'none', event: null }, NOW)).toBeNull();
  });
});

describe('textos da revisão', () => {
  it('conta os cards no singular e no plural', () => {
    expect(cardCountText(1)).toBe('1 card');
    expect(cardCountText(5)).toBe('5 cards');
  });

  it('mostra o intervalo em dias, meses ou anos', () => {
    expect(intervalText(1)).toBe('1 d');
    expect(intervalText(59)).toBe('59 d');
    expect(intervalText(63)).toBe('2 meses');
    expect(intervalText(200)).toBe('7 meses');
    expect(intervalText(400)).toBe('1 ano');
    expect(intervalText(800)).toBe('2 anos');
  });

  it('resume quantos lembrou; nada respondido = nada a dizer', () => {
    expect(rememberedText({ answered: 7, remembered: 6 })).toBe('Lembrou 6 de 7');
    expect(rememberedText({ answered: 0, remembered: 0 })).toBeNull();
  });
});
