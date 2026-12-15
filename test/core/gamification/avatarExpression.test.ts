import { disciplinePosture, NEUTRAL_POSTURE } from '@/core/gamification/avatarBody';
import { characterPosture, EXPRESSIONS } from '@/core/gamification/avatarExpression';
import type { CharacterConditionId } from '@/core/gamification/characterCondition';

const IDS = Object.keys(EXPRESSIONS) as CharacterConditionId[];

describe('postura pelo estado', () => {
  it('parado vale por cima da Disciplina, do mais caído para o menos', () => {
    for (const xp of [0, 500, 7000]) {
      expect(characterPosture('rusty', xp)).toBe(0);
      expect(characterPosture('slack', xp)).toBeGreaterThan(0);
      expect(characterPosture('slack', xp)).toBeLessThan(NEUTRAL_POSTURE);
      expect(characterPosture('resting', xp)).toBe(NEUTRAL_POSTURE);
    }
  });

  it('Tranquilo e Em ritmo ficam com a postura da Disciplina', () => {
    for (const xp of [0, 500, 7000]) {
      expect(characterPosture('calm', xp)).toBe(disciplinePosture(xp));
      expect(characterPosture('rhythm', xp)).toBe(disciplinePosture(xp));
    }
  });
});

describe('expressões', () => {
  it('cada estado tem uma boca própria', () => {
    expect(new Set(IDS.map((id) => EXPRESSIONS[id].mouth)).size).toBe(IDS.length);
  });

  it('só o Enferrujado desgasta o equipamento, e só quem descansa dorme', () => {
    expect(IDS.filter((id) => EXPRESSIONS[id].worn)).toEqual(['rusty']);
    expect(IDS.filter((id) => EXPRESSIONS[id].sleeping)).toEqual(['resting']);
    expect(EXPRESSIONS.resting.lid).toBe(1);
  });
});
