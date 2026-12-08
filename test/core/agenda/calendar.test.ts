import {
  addDays,
  dayWindow,
  groupEventsByDay,
  isSameDay,
  startOfDay,
  startOfWeek,
  weekDays,
  weekWindow,
} from '@/core/agenda/calendar';
import type { AgendaEvent, EventId } from '@/core/agenda/types';

const HOUR = 3_600_000;

/** Instante local (mês 1–12, como se lê). */
function local(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

function event(title: string, startAt: number, endAt: number): AgendaEvent {
  return {
    id: title as EventId,
    moduleType: 'general',
    kind: 'generic',
    title,
    notes: null,
    startAt,
    endAt,
    status: 'scheduled',
    completedAt: null,
    isDemo: false,
    occurrence: null,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
  };
}

describe('fuso dos testes', () => {
  it('é America/Sao_Paulo (jest.config.js)', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Sao_Paulo');
  });
});

describe('startOfDay / addDays', () => {
  it('início do dia local', () => {
    expect(startOfDay(local(2026, 12, 7, 15, 30))).toBe(local(2026, 12, 7));
    expect(startOfDay(local(2026, 12, 7))).toBe(local(2026, 12, 7));
  });

  it('soma dias de calendário atravessando mês e ano', () => {
    expect(addDays(local(2026, 12, 30, 10), 3)).toBe(local(2027, 1, 2));
    expect(addDays(local(2026, 3, 1), -1)).toBe(local(2026, 2, 28));
  });

  it('dia em que a meia-noite não existiu (início do horário de verão em 04/11/2018): começa 01:00', () => {
    const day = startOfDay(local(2018, 11, 4, 12));
    expect(new Date(day).getHours()).toBe(1);
    const window = dayWindow(local(2018, 11, 4, 12));
    expect(window.end - window.start).toBe(23 * HOUR);
    expect(addDays(local(2018, 11, 3), 1)).toBe(day);
  });

  it('dia de 25 horas (fim do horário de verão em 16/02/2019)', () => {
    const window = dayWindow(local(2019, 2, 16, 12));
    expect(window.end - window.start).toBe(25 * HOUR);
    expect(window.end).toBe(local(2019, 2, 17));
  });

  it('isSameDay', () => {
    expect(isSameDay(local(2026, 12, 7, 0, 1), local(2026, 12, 7, 23, 59))).toBe(true);
    expect(isSameDay(local(2026, 12, 7, 23, 59), local(2026, 12, 8, 0, 0))).toBe(false);
  });
});

describe('semana', () => {
  // 07/12/2026 é uma segunda-feira.
  it('começando no domingo', () => {
    expect(startOfWeek(local(2026, 12, 7, 10), 0)).toBe(local(2026, 12, 6));
    expect(startOfWeek(local(2026, 12, 6, 0), 0)).toBe(local(2026, 12, 6));
    expect(startOfWeek(local(2026, 12, 12, 23), 0)).toBe(local(2026, 12, 6));
  });

  it('começando na segunda', () => {
    expect(startOfWeek(local(2026, 12, 7, 10), 1)).toBe(local(2026, 12, 7));
    expect(startOfWeek(local(2026, 12, 6, 10), 1)).toBe(local(2026, 11, 30)); // domingo → segunda anterior
  });

  it('weekWindow e weekDays cobrem 7 dias civis', () => {
    expect(weekWindow(local(2026, 12, 9), 0)).toEqual({
      start: local(2026, 12, 6),
      end: local(2026, 12, 13),
    });
    expect(weekDays(local(2026, 12, 9), 1)).toEqual(
      [7, 8, 9, 10, 11, 12, 13].map((d) => local(2026, 12, d)),
    );
  });

  it('semana com a troca de horário de verão: 7 dias civis, não 7 × 24 h', () => {
    const days = weekDays(local(2018, 11, 6), 0); // semana de 04/11/2018
    expect(days.map((d) => new Date(d).getDate())).toEqual([4, 5, 6, 7, 8, 9, 10]);
    const window = weekWindow(local(2018, 11, 6), 0);
    expect(window.end).toBe(local(2018, 11, 11));
  });
});

describe('groupEventsByDay', () => {
  const days = [local(2026, 12, 7), local(2026, 12, 8), local(2026, 12, 9)];

  it('coloca cada evento nos dias que ele toca, marcando o que continua', () => {
    const night = event('plantão', local(2026, 12, 7, 22), local(2026, 12, 8, 6));
    const morning = event('dentista', local(2026, 12, 8, 9), local(2026, 12, 8, 10));
    const trip = event('viagem', local(2026, 12, 7, 8), local(2026, 12, 9, 18));
    const sorted = [trip, night, morning]; // ordem de listInWindow (por início)

    const [d7, d8, d9] = groupEventsByDay(sorted, days);

    expect(
      d7?.entries.map((e) => [e.event.title, e.continuesFromPreviousDay, e.continuesToNextDay]),
    ).toEqual([
      ['viagem', false, true],
      ['plantão', false, true],
    ]);
    expect(
      d8?.entries.map((e) => [e.event.title, e.continuesFromPreviousDay, e.continuesToNextDay]),
    ).toEqual([
      ['viagem', true, true],
      ['plantão', true, false],
      ['dentista', false, false],
    ]);
    expect(
      d9?.entries.map((e) => [e.event.title, e.continuesFromPreviousDay, e.continuesToNextDay]),
    ).toEqual([['viagem', true, false]]);
  });

  it('evento que termina exatamente à meia-noite não aparece no dia seguinte', () => {
    const late = event('até meia-noite', local(2026, 12, 7, 23), local(2026, 12, 8, 0));
    const [d7, d8] = groupEventsByDay([late], days);
    expect(d7?.entries).toEqual([
      { event: late, continuesFromPreviousDay: false, continuesToNextDay: false },
    ]);
    expect(d8?.entries).toEqual([]);
  });

  it('dias sem evento vêm vazios, na ordem pedida', () => {
    expect(groupEventsByDay([], days).map((d) => [d.dayStart, d.entries.length])).toEqual(
      days.map((d) => [d, 0]),
    );
  });
});
