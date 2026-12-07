import {
  MAX_REPS,
  MAX_WEIGHT_KG,
  parseReps,
  parseRir,
  parseWeightKg,
  validateSetValues,
} from '@/modules/health/setValues';
import { formatSet, formatWeight, summarizeSession } from '@/modules/health/workoutFormat';

describe('parseWeightKg', () => {
  it.each([
    ['30', 30],
    ['32,5', 32.5],
    ['32.5', 32.5],
    [' 1,25 ', 1.25],
    ['0', 0],
    ['1000', 1000],
  ])('"%s" → %d', (text, value) => {
    expect(parseWeightKg(text)).toEqual({ ok: true, value });
  });

  it.each(['', '  ', '-5', '1000,5', '32,555', '3,2,1', 'abc', '30kg', ',5', '5,'])(
    '"%s" é inválido',
    (text) => {
      expect(parseWeightKg(text)).toEqual({ ok: false });
    },
  );
});

describe('parseReps', () => {
  it.each([
    ['1', 1],
    [' 12 ', 12],
    ['1000', 1000],
  ])('"%s" → %d', (text, value) => {
    expect(parseReps(text)).toEqual({ ok: true, value });
  });

  it.each(['', '0', '-1', '8,5', '1001', 'dez'])('"%s" é inválido', (text) => {
    expect(parseReps(text)).toEqual({ ok: false });
  });
});

describe('parseRir', () => {
  it('vazio = não informado', () => {
    expect(parseRir('')).toEqual({ ok: true, value: null });
    expect(parseRir('  ')).toEqual({ ok: true, value: null });
  });

  it.each([
    ['0', 0],
    ['2', 2],
    ['10', 10],
  ])('"%s" → %d', (text, value) => {
    expect(parseRir(text)).toEqual({ ok: true, value });
  });

  it.each(['11', '-1', '1,5', 'x'])('"%s" é inválido', (text) => {
    expect(parseRir(text)).toEqual({ ok: false });
  });
});

describe('validateSetValues', () => {
  it('aceita série comum, peso corporal e RIR ausente', () => {
    expect(validateSetValues({ weightKg: 32.5, reps: 10, rir: 2 })).toEqual([]);
    expect(validateSetValues({ weightKg: 0, reps: 12, rir: null })).toEqual([]);
  });

  it('aponta cada campo inválido', () => {
    expect(validateSetValues({ weightKg: -1, reps: 0, rir: 11 })).toEqual([
      { field: 'weightKg', rule: 'invalid' },
      { field: 'reps', rule: 'invalid' },
      { field: 'rir', rule: 'invalid' },
    ]);
    expect(validateSetValues({ weightKg: Number.NaN, reps: 8.5, rir: 1.5 })).toHaveLength(3);
    expect(
      validateSetValues({ weightKg: MAX_WEIGHT_KG + 1, reps: MAX_REPS + 1, rir: null }),
    ).toHaveLength(2);
  });
});

describe('formatação', () => {
  it('carga com vírgula e sem zeros sobrando; 0 = peso corporal', () => {
    expect(formatWeight(30)).toBe('30 kg');
    expect(formatWeight(32.5)).toBe('32,5 kg');
    expect(formatWeight(1.25)).toBe('1,25 kg');
    expect(formatWeight(0)).toBe('peso corporal');
    expect(formatSet({ weightKg: 30, reps: 10, rir: null })).toBe('30 kg × 10');
  });

  it.each<[string, { weightKg: number; reps: number }[], string]>([
    ['sem séries', [], ''],
    ['tudo igual', [30, 30, 30].map((weightKg) => ({ weightKg, reps: 10 })), '3×10 — 30 kg'],
    ['uma série', [{ weightKg: 32.5, reps: 8 }], '1×8 — 32,5 kg'],
    [
      'mesma carga, reps diferentes',
      [10, 8, 6].map((reps) => ({ weightKg: 30, reps })),
      '30 kg — 10, 8, 6',
    ],
    [
      'cargas diferentes',
      [
        { weightKg: 30, reps: 10 },
        { weightKg: 32.5, reps: 8 },
      ],
      '30 kg × 10 · 32,5 kg × 8',
    ],
    ['peso corporal', [12, 12].map((reps) => ({ weightKg: 0, reps })), '2×12 — peso corporal'],
  ])('resumo da sessão: %s', (_label, sets, expected) => {
    expect(summarizeSession(sets.map((set) => ({ ...set, rir: null })))).toBe(expected);
  });
});
