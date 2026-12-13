import type { EventId } from '@/core/agenda/types';
import type { SessionSummary } from '@/modules/health/overload';
import {
  amountText,
  changeText,
  fromToText,
  lastTrainedText,
  parseExerciseIdParam,
  recordText,
  sessionDetailText,
  setCountText,
  volumeText,
  weekText,
} from '@/modules/health/overloadText';

const NOW = new Date(2026, 11, 10, 20).getTime();
const at = (month: number, day: number, year = 2026) => new Date(year, month - 1, day, 7).getTime();

const session = (overrides: Partial<SessionSummary>): SessionSummary => ({
  eventId: 'e' as EventId,
  startAt: NOW,
  setCount: 3,
  top: { weightKg: 60, reps: 10 },
  volumeKg: 1840,
  totalReps: 30,
  ...overrides,
});

describe('changeText', () => {
  it('ganho, queda e repetições, com o período', () => {
    expect(changeText({ unit: 'kg', from: 60, to: 75, delta: 15 }, '3m')).toBe('+15 kg em 3 meses');
    expect(changeText({ unit: 'kg', from: 80, to: 77.5, delta: -2.5 }, '6m')).toBe(
      '−2,5 kg em 6 meses',
    );
    expect(changeText({ unit: 'reps', from: 12, to: 18, delta: 6 }, '1y')).toBe('+6 reps em 1 ano');
  });

  it('sem mudança e sem sessões suficientes', () => {
    expect(changeText({ unit: 'kg', from: 60, to: 60, delta: 0 }, '3m')).toBe(
      'Mesma carga em 3 meses',
    );
    expect(changeText({ unit: 'reps', from: 12, to: 12, delta: 0 }, '3m')).toBe(
      'Mesmas repetições em 3 meses',
    );
    expect(changeText(null, '3m')).toBe('Poucos treinos no período para comparar');
  });
});

it('fromToText: kg com vírgula decimal e peso corporal; repetições', () => {
  expect(fromToText({ unit: 'kg', from: 60, to: 72.5, delta: 12.5 })).toBe('60 kg → 72,5 kg');
  expect(fromToText({ unit: 'kg', from: 0, to: 10, delta: 10 })).toBe('peso corporal → 10 kg');
  expect(fromToText({ unit: 'reps', from: 12, to: 18, delta: 6 })).toBe('12 → 18 reps');
});

it('amountText: valor do gráfico', () => {
  expect(amountText(75, 'kg')).toBe('75 kg');
  expect(amountText(0, 'kg')).toBe('peso corporal');
  expect(amountText(18, 'reps')).toBe('18 reps');
});

it('recordText: melhor série e data (ano só se for outro)', () => {
  const record = { weightKg: 80, reps: 6, unit: 'kg' as const, eventId: 'e' as EventId };
  expect(recordText({ ...record, startAt: at(10, 12) }, NOW)).toBe(
    'Recorde: 80 kg × 6 · 12 de out.',
  );
  expect(recordText({ ...record, startAt: at(3, 2, 2025) }, NOW)).toBe(
    'Recorde: 80 kg × 6 · 2 de mar. de 2025',
  );
  expect(
    recordText({ ...record, weightKg: 0, reps: 18, unit: 'reps', startAt: at(12, 1) }, NOW),
  ).toBe('Recorde: peso corporal × 18 · 1 de dez.');
});

it('lastTrainedText', () => {
  expect(lastTrainedText(at(12, 8), NOW)).toBe('Último treino: 8 de dez.');
  expect(lastTrainedText(null, NOW)).toBe('Ainda sem séries');
});

it('séries e volume da sessão (peso corporal: repetições)', () => {
  expect(setCountText(1)).toBe('1 série');
  expect(setCountText(4)).toBe('4 séries');
  expect(volumeText(session({}))).toBe('1.840 kg');
  expect(volumeText(session({ volumeKg: 0, totalReps: 45 }))).toBe('45 reps');
  expect(sessionDetailText(session({ setCount: 1, volumeKg: 487.5 }))).toBe(
    '1 série · volume 487,5 kg',
  );
});

it('weekText: semana atual e anteriores', () => {
  const thisWeek = at(12, 7);
  expect(weekText(thisWeek, thisWeek, NOW)).toBe('esta semana');
  expect(weekText(at(11, 30), thisWeek, NOW)).toBe('semana de 30 de nov.');
});

it('parseExerciseIdParam: só UUID v7', () => {
  const id = '01a2562b-2d80-72d0-95a9-cb015008bc54';
  expect(parseExerciseIdParam(id)).toBe(id);
  expect(parseExerciseIdParam([id, 'x'])).toBe(id);
  expect(parseExerciseIdParam('abc')).toBeNull();
  expect(parseExerciseIdParam(undefined)).toBeNull();
});
