import { afterRating, progressText, startQueue } from '@/modules/study/reviewQueue';
import type { Flashcard } from '@/modules/study/types';
import { REVIEW_RATING } from '@/modules/study/types';

const { again, hard, good, easy } = REVIEW_RATING;
const card = (front: string) => ({ id: front, front, intervalDays: 0 }) as unknown as Flashcard;
const fronts = (progress: { queue: readonly { card: Flashcard }[] }) =>
  progress.queue.map((item) => item.card.front);

describe('fila da revisão', () => {
  const start = {
    queue: startQueue([card('A'), card('B'), card('C')]),
    tally: { answered: 0, remembered: 0 },
  };

  it('conta o progresso da primeira volta', () => {
    expect(progressText(start)).toBe('Card 1 de 3');
    const one = afterRating(start, good, card('A'));
    expect(fronts(one)).toEqual(['B', 'C']);
    expect(one.tally).toEqual({ answered: 1, remembered: 1 });
    expect(progressText(one)).toBe('Card 2 de 3');
  });

  it('o errado volta no fim, como o banco o deixou, e conta uma vez só', () => {
    const rated = { ...card('A'), intervalDays: 1 };
    const one = afterRating(start, again, rated);
    expect(fronts(one)).toEqual(['B', 'C', 'A']);
    expect(one.queue[2]).toEqual({ card: rated, retry: true });
    expect(one.tally).toEqual({ answered: 1, remembered: 0 });
    expect(progressText(one)).toBe('Card 2 de 3');

    const three = afterRating(afterRating(one, hard, card('B')), easy, card('C'));
    expect(three.tally).toEqual({ answered: 3, remembered: 1 });
    expect(progressText(three)).toBe('Revendo 1 card que você errou');

    // Errar de novo na volta: continua na fila, o placar não muda.
    const retried = afterRating(three, again, rated);
    expect(fronts(retried)).toEqual(['A']);
    expect(retried.tally).toEqual(three.tally);
    const done = afterRating(retried, good, rated);
    expect(done.queue).toEqual([]);
    expect(done.tally).toEqual(three.tally);
  });

  it('a volta dos errados mostra quantos faltam; resumida de outra sessão, parte do placar', () => {
    const resumed = { queue: startQueue([card('D')]), tally: { answered: 4, remembered: 3 } };
    expect(progressText(resumed)).toBe('Card 5 de 5');
    const both = afterRating(
      { ...resumed, queue: [...resumed.queue, { card: card('E'), retry: true }] },
      again,
      card('D'),
    );
    expect(progressText(both)).toBe('Revendo 2 cards que você errou');
    expect(afterRating({ ...start, queue: [] }, good, card('A'))).toEqual({ ...start, queue: [] });
    expect(startQueue([card('F')], [card('G')])).toEqual([
      { card: card('F'), retry: false },
      { card: card('G'), retry: true },
    ]);
  });
});
