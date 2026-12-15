import type { CharacterConditionId } from './characterCondition';
import { disciplinePosture, NEUTRAL_POSTURE } from './avatarBody';

/*
 * O estado do personagem no desenho (Passo 14d): expressão do rosto, postura e desgaste. Só números
 * e escolhas; quem desenha é AvatarHead (rosto), avatarGeometry (postura) e AvatarAttributes
 * (equipamento e aura).
 */

export interface AvatarExpression {
  /** Quanto a pálpebra cobre do olho: 0 aberto, 1 fechado. */
  readonly lid: number;
  /** Deslocamento da sobrancelha (> 0 desce) na ponta de dentro, no arco e na ponta de fora. */
  readonly brow: { readonly inner: number; readonly arch: number; readonly outer: number };
  readonly mouth: 'smile' | 'open' | 'flat' | 'frown' | 'rest';
  /** Opacidade do rubor das bochechas. */
  readonly blush: number;
  readonly eyeBags: boolean;
  /** Inclinação da cabeça, em graus, girando pelo queixo. */
  readonly headTilt: number;
  /** "z z" ao lado da cabeça. */
  readonly sleeping: boolean;
  /** Equipamento da Disciplina enferrujado e aura do Intelecto apagada. */
  readonly worn: boolean;
}

/** O rosto de sempre: o do Editor e o de quem está Tranquilo. */
const CALM: AvatarExpression = {
  lid: 0,
  brow: { inner: 0, arch: 0, outer: 0 },
  mouth: 'smile',
  blush: 0.22,
  eyeBags: false,
  headTilt: 0,
  sleeping: false,
  worn: false,
};

export const EXPRESSIONS: Readonly<Record<CharacterConditionId, AvatarExpression>> = {
  calm: CALM,
  rhythm: {
    ...CALM,
    brow: { inner: -1.5, arch: -2.1, outer: -1.3 },
    mouth: 'open',
    blush: 0.36,
  },
  slack: {
    ...CALM,
    lid: 0.48,
    brow: { inner: 1, arch: 2, outer: 1.4 },
    mouth: 'flat',
    blush: 0.1,
  },
  rusty: {
    ...CALM,
    lid: 0.56,
    brow: { inner: -1.4, arch: 1, outer: 2.8 },
    mouth: 'frown',
    blush: 0,
    eyeBags: true,
    headTilt: 4,
    worn: true,
  },
  resting: {
    ...CALM,
    lid: 1,
    brow: { inner: 0.6, arch: 0.4, outer: 0.8 },
    mouth: 'rest',
    blush: 0.3,
    headTilt: -5,
    sleeping: true,
  },
};

/** Postura de quem está parado ou descansando (0 bem curvado, 0,5 neutra, 1 imponente). */
const CONDITION_POSTURE: Partial<Record<CharacterConditionId, number>> = {
  rusty: 0,
  slack: 0.2,
  resting: NEUTRAL_POSTURE,
};

/** A postura do estado vale por cima da postura da Disciplina; sem uma própria, vale a Disciplina. */
export function characterPosture(condition: CharacterConditionId, disciplineXp: number): number {
  return CONDITION_POSTURE[condition] ?? disciplinePosture(disciplineXp);
}
