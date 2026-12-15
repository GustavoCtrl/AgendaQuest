import type { BodyType, Frame, Silhouette } from './types';

/**
 * XP de um atributo em que começa cada patamar visual (Passo 14): o mesmo para a Força (físico), o
 * Intelecto (aura e runas) e a Disciplina (postura e equipamento). No ritmo do Passo 10, cerca de
 * 1 mês, 3 meses, 6 meses e 1 ano.
 */
export const ATTRIBUTE_TIER_XP = [500, 1500, 3500, 7000] as const;

/** Patamar 0 a 4 de um atributo pelo XP dele. */
export function attributeTier(xp: number): number {
  return ATTRIBUTE_TIER_XP.filter((threshold) => xp >= threshold).length;
}

/**
 * Progresso contínuo 0–1 de um atributo: cada patamar vale um quarto, preenchido aos poucos. Assim
 * o corpo muda um pouco a cada treino, e não só ao virar de patamar.
 */
export function attributeProgress(xp: number): number {
  const value = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  const tier = attributeTier(value);
  if (tier >= ATTRIBUTE_TIER_XP.length) return 1;
  const start = tier === 0 ? 0 : (ATTRIBUTE_TIER_XP[tier - 1] as number);
  const end = ATTRIBUTE_TIER_XP[tier] as number;
  return (tier + (value - start) / (end - start)) / ATTRIBUTE_TIER_XP.length;
}

/**
 * Medidas do corpo de frente, em unidades da grade do desenho (120 × 240). As larguras são
 * metades (do centro até a borda). O desenho (avatarGeometry) só lê estes números.
 */
export interface BodyParams {
  readonly shoulder: number;
  readonly chest: number;
  readonly waist: number;
  readonly hip: number;
  /** 0–1: barriga (alarga a cintura e arredonda a parte de baixo do tronco). */
  readonly belly: number;
  readonly upperArm: number;
  readonly forearm: number;
  readonly thigh: number;
  readonly calf: number;
  /** Meia largura do pescoço. */
  readonly neck: number;
  /** Volume do busto (silhueta feminina; 0 na masculina). */
  readonly bust: number;
  /** 0–1: linhas de definição (peitoral, abdômen, bíceps). */
  readonly definition: number;
  /** 0–1: postura (0 curvada, 1 imponente): da Disciplina ou do estado (avatarExpression.ts). */
  readonly posture: number;
}

type Shape = Omit<BodyParams, 'definition' | 'posture' | 'bust'>;

/** O corpo de IMC normal, sem treino, na silhueta masculina: o ponto de partida. */
const LEAN: Shape = {
  shoulder: 23,
  chest: 19,
  waist: 16.5,
  hip: 17,
  belly: 0.1,
  upperArm: 5.6,
  forearm: 4.6,
  thigh: 8.5,
  calf: 6,
  neck: 5.4,
};

const NO_CHANGE: Shape = {
  shoulder: 0,
  chest: 0,
  waist: 0,
  hip: 0,
  belly: 0,
  upperArm: 0,
  forearm: 0,
  thigh: 0,
  calf: 0,
  neck: 0,
};

/**
 * Volume de gordura de cada tipo de corpo, somado ao corpo normal. Não é só a barriga: tronco,
 * ombros, braços (bíceps e antebraço), coxas, panturrilhas e pescoço crescem juntos, para os
 * membros acompanharem o tronco. Os ombros crescem quase tanto quanto o peito: o braço nasce sempre
 * no alto e por fora do tronco.
 */
const FAT: Readonly<Record<BodyType, Shape>> = {
  underweight: {
    shoulder: -3,
    chest: -3.5,
    waist: -3.5,
    hip: -3,
    belly: -0.1,
    upperArm: -1.2,
    forearm: -0.8,
    thigh: -1.5,
    calf: -1,
    neck: -0.4,
  },
  normal: NO_CHANGE,
  overweight: {
    shoulder: 2.2,
    chest: 2.6,
    waist: 4,
    hip: 2.6,
    belly: 0.3,
    upperArm: 1.7,
    forearm: 1.1,
    thigh: 2.2,
    calf: 1.2,
    neck: 0.4,
  },
  obese1: {
    shoulder: 4.4,
    chest: 5,
    waist: 7.6,
    hip: 5,
    belly: 0.55,
    upperArm: 3.3,
    forearm: 2.1,
    thigh: 4.2,
    calf: 2.3,
    neck: 0.8,
  },
  obese2: {
    shoulder: 6.4,
    chest: 7.2,
    waist: 11,
    hip: 7.4,
    belly: 0.75,
    upperArm: 4.6,
    forearm: 2.9,
    thigh: 6,
    calf: 3.2,
    neck: 1.1,
  },
  obese3: {
    shoulder: 8.4,
    chest: 9.2,
    waist: 14.4,
    hip: 9.6,
    belly: 0.9,
    upperArm: 5.8,
    forearm: 3.6,
    thigh: 7.8,
    calf: 4.1,
    neck: 1.4,
  },
};

/**
 * O que a Força acrescenta no último patamar, em qualquer tipo de corpo: ombros largos, peito,
 * braços e pernas mais fortes e a cintura um pouco mais firme. Ela não tira gordura: o tipo de
 * corpo continua o mesmo (Passo 14c pode sugerir outro pelas medidas).
 */
const MUSCLE: Shape = {
  shoulder: 5.5,
  chest: 4,
  waist: -1,
  hip: 0,
  belly: 0,
  upperArm: 2,
  forearm: 1.3,
  thigh: 1.5,
  calf: 1.2,
  neck: 0.8,
};

/**
 * Biotipo (estrutura óssea): um ajuste sutil e somado, que não mexe na barriga nem na definição.
 * O ectomorfo é mais estreito de ombros, quadril e punhos; o endomorfo, mais largo.
 */
const FRAME: Readonly<Record<Frame, Shape>> = {
  ectomorph: {
    shoulder: -1.6,
    chest: -1.4,
    waist: -1,
    hip: -1,
    belly: 0,
    upperArm: -0.5,
    forearm: -0.5,
    thigh: -0.7,
    calf: -0.5,
    neck: -0.4,
  },
  mesomorph: NO_CHANGE,
  endomorph: {
    shoulder: 1.6,
    chest: 1.6,
    waist: 1.4,
    hip: 1.4,
    belly: 0,
    upperArm: 0.5,
    forearm: 0.6,
    thigh: 0.9,
    calf: 0.6,
    neck: 0.5,
  },
};

/**
 * Quanto a gordura esconde a definição muscular (0 = nada): com muita gordura, a Força aparece no
 * volume dos ombros e braços mais do que nas linhas do abdômen.
 */
const DEFINITION_HIDDEN: Readonly<Record<BodyType, number>> = {
  underweight: 0,
  normal: 0,
  overweight: 0.25,
  obese1: 0.45,
  obese2: 0.6,
  obese3: 0.7,
};

/**
 * A silhueta feminina: ombros bem mais estreitos e arredondados, caixa torácica, braços, pulsos e
 * pescoço finos; cintura marcada; quadril e coxas mais cheios (ombros mais estreitos que o
 * quadril, menos no corpo bem atlético).
 */
const FEMALE_DELTA: Shape = {
  shoulder: -5.6,
  chest: -2.6,
  waist: -3.4,
  hip: 4,
  belly: 0,
  upperArm: -1.9,
  forearm: -1.3,
  thigh: 2.4,
  calf: 0.3,
  neck: -1.4,
};

/** Busto da silhueta feminina por tipo de corpo. */
const FEMALE_BUST: Readonly<Record<BodyType, number>> = {
  underweight: 2.2,
  normal: 3,
  overweight: 3.7,
  obese1: 4.4,
  obese2: 5,
  obese3: 5.6,
};

/**
 * Limite natural da cintura: nunca mais fina que 58% dos ombros nem que uma fração do quadril
 * (evita a cintura de vespa com muita Força). Na feminina a cintura pode ser mais marcada.
 */
export const MIN_WAIST_TO_SHOULDER = 0.58;
export const MIN_WAIST_TO_HIP: Readonly<Record<Silhouette, number>> = {
  male: 0.8,
  female: 0.7,
};

/**
 * Quanto o ombro passa, no mínimo, da lateral do peito (masculina) ou do busto (feminina), em
 * unidades da grade: a ponta do ombro fica sempre por fora do tronco logo abaixo dela.
 */
export const SHOULDER_OVER_CHEST: Readonly<Record<Silhouette, number>> = {
  male: 1.2,
  female: 0.3,
};

/** Postura sem Disciplina aplicada (Passo 14c). */
export const NEUTRAL_POSTURE = 0.5;

/**
 * Postura pela Disciplina (Passo 14c): da neutra (sem XP) à imponente no último patamar, aos
 * poucos. A Disciplina nunca curva o personagem: curvado só fica quem está parado há dias
 * (avatarExpression.characterPosture).
 */
export function disciplinePosture(disciplineXp: number): number {
  return NEUTRAL_POSTURE + (1 - NEUTRAL_POSTURE) * attributeProgress(disciplineXp);
}

/**
 * O corpo do tipo e da silhueta escolhidos com a Força por cima: quatro eixos independentes
 * (gordura, silhueta, biotipo e músculo) somados ao corpo normal. A gordura não limita o músculo
 * nem o contrário: Normal com Força alta fica definido; Sobrepeso com Força alta, forte e volumoso.
 * A definição só aparece depois do primeiro patamar, e menos quanto mais gordura houver.
 */
export function bodyParams(
  bodyType: BodyType,
  silhouette: Silhouette,
  strengthXp: number,
  {
    frame = 'mesomorph',
    posture = NEUTRAL_POSTURE,
  }: { readonly frame?: Frame; readonly posture?: number } = {},
): BodyParams {
  const progress = attributeProgress(strengthXp);
  const fat = FAT[bodyType];
  const bones = FRAME[frame];
  const female = silhouette === 'female' ? 1 : 0;
  const shape = Object.fromEntries(
    (Object.keys(LEAN) as (keyof Shape)[]).map((key) => {
      const value =
        LEAN[key] + fat[key] + bones[key] + MUSCLE[key] * progress + FEMALE_DELTA[key] * female;
      return [key, Math.max(0, value)];
    }),
  ) as unknown as Shape;
  const bust = female * FEMALE_BUST[bodyType];
  // O ombro nunca fica mais estreito que a lateral do peito (ou do busto): sem degrau na axila.
  const shoulder = Math.max(
    shape.shoulder,
    female
      ? shape.chest + bust * 0.3 + SHOULDER_OVER_CHEST.female
      : shape.chest + SHOULDER_OVER_CHEST.male,
  );
  const waist = Math.max(
    shape.waist,
    shoulder * MIN_WAIST_TO_SHOULDER,
    shape.hip * MIN_WAIST_TO_HIP[silhouette],
  );
  const trained = Math.min(1, Math.max(0, (progress - 0.25) / 0.75));
  return {
    ...shape,
    shoulder,
    belly: Math.min(1, shape.belly),
    waist,
    bust,
    definition: trained * (1 - DEFINITION_HIDDEN[bodyType]),
    posture: Math.min(1, Math.max(0, posture)),
  };
}
