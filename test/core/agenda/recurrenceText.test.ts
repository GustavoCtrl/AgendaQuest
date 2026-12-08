import type { RecurrenceRule } from '@/core/agenda/recurrence';
import { describeRecurrence, weekdaysText } from '@/core/agenda/recurrenceText';
import type { EpochMs } from '@/core/types/primitives';

function local(year: number, month: number, day: number, hour = 0): EpochMs {
  return new Date(year, month - 1, day, hour).getTime();
}

const START = local(2026, 12, 7, 18);

describe('weekdaysText', () => {
  it('lista os dias em ordem, com "e" no fim', () => {
    expect(weekdaysText([1])).toBe('segunda');
    expect(weekdaysText([3, 1])).toBe('segunda e quarta');
    expect(weekdaysText([5, 1, 3])).toBe('segunda, quarta e sexta');
    expect(weekdaysText([0, 6])).toBe('domingo e sábado');
  });

  it('atalhos: segunda a sexta e todos os dias', () => {
    expect(weekdaysText([1, 2, 3, 4, 5])).toBe('segunda a sexta');
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6])).toBe('todos os dias');
  });
});

describe('describeRecurrence', () => {
  it('cada frequência', () => {
    const never = { kind: 'never' } as const;
    const cases: [RecurrenceRule, string][] = [
      [{ frequency: 'daily', weekdays: [], end: never }, 'Todo dia'],
      [{ frequency: 'weekly', weekdays: [1, 3], end: never }, 'Toda semana: segunda e quarta'],
      [{ frequency: 'biweekly', weekdays: [1], end: never }, 'A cada 2 semanas: segunda'],
      [{ frequency: 'monthly', weekdays: [], end: never }, 'Todo mês, no dia 7'],
      [
        { frequency: 'monthly', weekdays: [], end: never, monthDay: 31 },
        'Todo mês, no dia 31 (ou no último dia do mês)',
      ],
      [
        { frequency: 'monthly', weekdays: [], end: never, monthInterval: 3 },
        'A cada 3 meses, no dia 7',
      ],
      [
        { frequency: 'monthly', weekdays: [], end: never, monthDay: 30, monthInterval: 6 },
        'A cada 6 meses, no dia 30 (ou no último dia do mês)',
      ],
    ];
    for (const [rule, text] of cases) expect(describeRecurrence(rule, START, START)).toBe(text);
  });

  it('fim por data (ano só se for outro) e por quantidade', () => {
    const daily = { frequency: 'daily', weekdays: [] } as const;
    expect(
      describeRecurrence(
        { ...daily, end: { kind: 'until', lastDay: local(2026, 12, 31) } },
        START,
        START,
      ),
    ).toBe('Todo dia · até 31 de dez.');
    expect(
      describeRecurrence(
        { ...daily, end: { kind: 'until', lastDay: local(2027, 1, 31) } },
        START,
        START,
      ),
    ).toMatch(/^Todo dia · até 31 de jan\. de 2027$/);
    expect(describeRecurrence({ ...daily, end: { kind: 'count', count: 1 } }, START, START)).toBe(
      'Todo dia · 1 vez',
    );
    expect(describeRecurrence({ ...daily, end: { kind: 'count', count: 10 } }, START, START)).toBe(
      'Todo dia · 10 vezes',
    );
  });
});
