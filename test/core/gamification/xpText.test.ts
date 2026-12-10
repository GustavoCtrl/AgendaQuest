import type { XpLedgerEntry } from '@/core/gamification/types';
import type { XpGain } from '@/core/gamification/xpLedgerRepository';
import {
  attributeAmountsText,
  groupGains,
  xpChangeDelta,
  xpChangeText,
} from '@/core/gamification/xpText';

function entry(overrides: Partial<XpGain>): XpGain {
  return {
    id: 'x' as XpLedgerEntry['id'],
    attribute: 'discipline',
    amount: 5,
    sourceType: 'event_completed',
    sourceId: 'e1',
    isDemo: false,
    earnedAt: 1000,
    sourceTitle: 'Treino A',
    ...overrides,
  };
}

const workout = [
  entry({}),
  entry({ attribute: 'strength', amount: 20, sourceType: 'workout_completed' }),
  entry({ attribute: 'strength', amount: 10, sourceType: 'workout_overload' }),
];

it('attributeAmountsText: soma por atributo, na ordem Força · Intelecto · Disciplina', () => {
  expect(attributeAmountsText(workout)).toBe('Força +30 · Disciplina +5');
});

it('xpChangeText: ganho, perda ou nada', () => {
  expect(xpChangeText({ granted: workout, revoked: [] })).toBe(
    '+35 XP · Força +30 · Disciplina +5',
  );
  expect(xpChangeText({ granted: [], revoked: workout })).toBe('−35 XP: saiu o XP deste evento');
  expect(xpChangeText({ granted: [], revoked: [] })).toBeNull();
  expect(xpChangeDelta({ granted: workout, revoked: [] })).toBe(35);
  expect(xpChangeDelta({ granted: [], revoked: workout })).toBe(-35);
});

it('groupGains: um item por evento, mais novo primeiro, até o limite', () => {
  const gains = [
    ...workout.map((gain) => ({ ...gain, sourceId: 'w', earnedAt: 3000 })),
    entry({ sourceId: 'g', earnedAt: 2000, sourceTitle: 'Mercado', amount: 2 }),
    entry({ sourceId: 'old', earnedAt: 1000, sourceTitle: null }),
  ];
  expect(groupGains(gains, 2)).toEqual([
    {
      sourceId: 'w',
      title: 'Treino A',
      earnedAt: 3000,
      total: 35,
      amountsText: 'Força +30 · Disciplina +5',
    },
    { sourceId: 'g', title: 'Mercado', earnedAt: 2000, total: 2, amountsText: 'Disciplina +2' },
  ]);
  expect(groupGains(gains, 10).map((group) => group.title)).toEqual(['Treino A', 'Mercado', null]);
});
