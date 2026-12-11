import type { EventId } from '@/core/agenda/types';
import type { SessionSets, SessionSummary } from '@/modules/health/overload';
import { sessionProgress } from '@/modules/health/progress';
import {
  overloadUnit,
  PERIOD_WEEKS,
  periodChange,
  periodWindow,
  sessionEntries,
  summarizeSession,
  topSet,
  weeklyBars,
} from '@/modules/health/overload';

const s = (weightKg: number, reps: number) => ({ weightKg, reps });

/** Dia civil local (TZ do Jest = America/Sao_Paulo). */
const day = (year: number, month: number, date: number, hour = 18) =>
  new Date(year, month - 1, date, hour).getTime();

function session(id: string, startAt: number, ...sets: ReturnType<typeof s>[]): SessionSets {
  return { eventId: id as EventId, startAt, sets };
}

const summary = (id: string, startAt: number, ...sets: ReturnType<typeof s>[]): SessionSummary =>
  summarizeSession(session(id, startAt, ...sets));

describe('topSet', () => {
  it('a série mais pesada; no empate, a com mais repetições', () => {
    expect(topSet([s(60, 10), s(70, 6), s(70, 8), s(65, 12)])).toEqual(s(70, 8));
  });

  it('peso corporal: a com mais repetições', () => {
    expect(topSet([s(0, 12), s(0, 15), s(0, 10)])).toEqual(s(0, 15));
  });

  it('sessão sem séries é erro de programação', () => {
    expect(() => topSet([])).toThrow();
  });
});

it('summarizeSession: séries, melhor série, volume e repetições', () => {
  expect(summary('a', 1, s(60, 10), s(70, 8), s(70, 6))).toEqual({
    eventId: 'a',
    startAt: 1,
    setCount: 3,
    top: s(70, 8),
    volumeKg: 600 + 560 + 420,
    totalReps: 24,
  });
});

describe('sessionEntries', () => {
  const newest = summary('c', 3, s(80, 5));
  const middle = summary('b', 2, s(70, 10), s(70, 10));
  const oldest = summary('a', 1, s(70, 8));

  it('cada sessão ganha o selo contra a seguinte (mais antiga) da lista', () => {
    const entries = sessionEntries([newest, middle], oldest);
    expect(entries.map((entry) => [entry.eventId, entry.badge])).toEqual([
      ['c', 'load'],
      ['b', 'volume'],
    ]);
  });

  it('a última da lista usa `older`; sem ela, é a primeira vez (sem selo)', () => {
    expect(sessionEntries([middle, oldest], null).map((entry) => entry.badge)).toEqual([
      'volume',
      null,
    ]);
  });

  it('não superou → sem selo', () => {
    expect(sessionEntries([oldest], middle)[0]?.badge).toBeNull();
  });

  it('dá o mesmo selo que a regra do Modo Foco sobre as séries cruas', () => {
    const cases: [ReturnType<typeof s>[], ReturnType<typeof s>[]][] = [
      [
        [s(0, 12), s(0, 12)],
        [s(0, 10), s(0, 13)],
      ], // peso corporal: repetições totais
      [[s(0, 30)], [s(5, 5)]], // carga 0 contra carga: volume em kg
      [[s(50, 5), s(50, 5)], [s(50, 10)]], // empate
      [[s(52.5, 3)], [s(50, 10), s(50, 10)]],
    ];
    for (const [today, previous] of cases) {
      const [entry] = sessionEntries([summary('t', 2, ...today)], summary('p', 1, ...previous));
      expect(entry?.badge).toBe(sessionProgress(today, previous));
    }
  });
});

describe('periodChange', () => {
  it('menos de 2 sessões → null', () => {
    expect(periodChange([])).toBeNull();
    expect(periodChange([summary('a', 1, s(60, 10))])).toBeNull();
  });

  it('melhor carga da primeira contra a da última sessão do período', () => {
    const change = periodChange([
      summary('a', 1, s(60, 10)),
      summary('b', 2, s(80, 3)), // o meio não entra
      summary('c', 3, s(75, 8)),
    ]);
    expect(change).toEqual({ unit: 'kg', from: 60, to: 75, delta: 15 });
  });

  it('queda aparece como número negativo (o texto decide como mostrar)', () => {
    expect(periodChange([summary('a', 1, s(80, 5)), summary('b', 2, s(70, 5))])?.delta).toBe(-10);
  });

  it('arredonda cargas fracionadas', () => {
    const change = periodChange([summary('a', 1, s(22.5, 10)), summary('b', 2, s(32.8, 10))]);
    expect(change?.delta).toBe(10.3);
  });

  it('só peso corporal → compara repetições', () => {
    const change = periodChange([summary('a', 1, s(0, 12)), summary('b', 2, s(0, 18))]);
    expect(change).toEqual({ unit: 'reps', from: 12, to: 18, delta: 6 });
  });

  it('a unidade vem só da primeira e da última sessão (igual à lista de exercícios)', () => {
    const change = periodChange([
      summary('a', 1, s(0, 12)),
      summary('b', 2, s(10, 8)), // carga no meio não muda a unidade
      summary('c', 3, s(0, 18)),
    ]);
    expect(change).toEqual({ unit: 'reps', from: 12, to: 18, delta: 6 });
  });

  it('se a primeira ou a última teve carga, compara carga (peso corporal conta 0 kg)', () => {
    const sessions = [summary('a', 1, s(0, 20)), summary('b', 2, s(10, 8))];
    expect(overloadUnit(sessions)).toBe('kg');
    expect(periodChange(sessions)).toEqual({ unit: 'kg', from: 0, to: 10, delta: 10 });
  });
});

describe('periodWindow', () => {
  const now = day(2026, 12, 10); // quinta-feira

  it.each([
    ['3m', 13],
    ['6m', 26],
    ['1y', 52],
  ] as const)('%s = %i semanas civis, a atual inclusive', (period, weeks) => {
    expect(PERIOD_WEEKS[period]).toBe(weeks);
    const window = periodWindow(now, period, 1);
    expect(window.end).toBe(new Date(2026, 11, 14).getTime()); // segunda seguinte
    expect(new Date(window.start).getDay()).toBe(1);
    const days = Math.round((window.end - window.start) / 86_400_000);
    expect(days).toBe(weeks * 7);
  });

  it('respeita o início da semana escolhido (domingo)', () => {
    const window = periodWindow(now, '3m', 0);
    expect(window.end).toBe(new Date(2026, 11, 13).getTime());
    expect(new Date(window.start).getDay()).toBe(0);
  });

  it('semanas começam à meia-noite local mesmo atravessando horário de verão antigo', () => {
    // Out/2018: no Brasil a meia-noite de 04/11 não existiu (o dia começou à 01:00).
    const window = periodWindow(day(2019, 1, 10), '6m', 0);
    for (const bar of weeklyBars([], window, 0, 'kg')) {
      expect(new Date(bar.weekStart).getDay()).toBe(0);
      expect(new Date(bar.weekStart).getMinutes()).toBe(0);
    }
  });
});

describe('weeklyBars', () => {
  const window = periodWindow(day(2026, 12, 10), '3m', 1);

  it('uma barra por semana; semana sem treino fica vazia (null)', () => {
    const bars = weeklyBars([], window, 1, 'kg');
    expect(bars).toHaveLength(13);
    expect(bars.every((bar) => bar.value === null)).toBe(true);
    expect(bars[0]?.weekStart).toBe(window.start);
  });

  it('maior valor da semana; sessões fora da janela não entram', () => {
    const bars = weeklyBars(
      [
        summary('antes', window.start - 1, s(200, 1)),
        summary('a', day(2026, 12, 7), s(70, 8)), // segunda desta semana
        summary('b', day(2026, 12, 9), s(75, 5)),
        summary('c', day(2026, 11, 30), s(72.5, 6)),
      ],
      window,
      1,
      'kg',
    );
    expect(bars.at(-1)?.value).toBe(75);
    expect(bars.at(-2)?.value).toBe(72.5);
    expect(bars.slice(0, -2).every((bar) => bar.value === null)).toBe(true);
  });

  it('em repetições, usa as repetições da melhor série', () => {
    const bars = weeklyBars([summary('a', day(2026, 12, 8), s(0, 15))], window, 1, 'reps');
    expect(bars.at(-1)?.value).toBe(15);
  });

  it('domingo cai na semana certa conforme o início escolhido', () => {
    const sunday = summary('d', day(2026, 12, 6), s(60, 5));
    expect(weeklyBars([sunday], window, 1, 'kg').at(-2)?.value).toBe(60);
    const sundayWindow = periodWindow(day(2026, 12, 10), '3m', 0);
    expect(weeklyBars([sunday], sundayWindow, 0, 'kg').at(-1)?.value).toBe(60);
  });
});
