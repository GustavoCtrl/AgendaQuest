import { ATTRIBUTE_TIER_XP } from './avatarBody';
import { BODY_TYPE_OPTIONS } from './avatarCatalog';
import type { AvatarConfig, BodyType } from './types';
import { BODY_TYPES } from './types';

/*
 * "Refletir minhas medidas" (Passo 14c): o tipo de corpo do avatar vem das medidas reais. O IMC
 * sozinho classifica mal quem é musculoso; por isso ele é cruzado com a relação cintura/altura e
 * com a Força. As medidas só escolhem o tipo de corpo: silhueta, biotipo e o resto seguem manuais,
 * e a Força continua desenhando o músculo.
 */

/** Peso e cintura mais recentes (body_measurements); null = nunca registrado. */
export interface BodyReading {
  readonly weightKg: number | null;
  readonly waistCm: number | null;
}

/** Cintura/altura abaixo disto: cintura fina, sem gordura abdominal relevante. */
export const LEAN_WAIST_TO_HEIGHT = 0.5;
/** IMC a partir do qual a faixa já é de sobrepeso. */
const OVERWEIGHT_BMI = 25;
/** Força a partir do 2º patamar (1500 XP) conta como "Força alta" para explicar IMC alto. */
export const MUSCULAR_STRENGTH_XP = ATTRIBUTE_TIER_XP[1] as number;

/** Limite de cima de cada faixa de IMC (BODY_TYPES na mesma ordem; a última não tem limite). */
const BMI_LIMITS = [18.5, 25, 30, 35, 40];

export function bmiOf(weightKg: number, heightCm: number): number {
  const meters = heightCm / 100;
  return weightKg / (meters * meters);
}

/** A faixa de IMC (os 6 tipos de corpo). */
export function bmiBand(bmi: number): BodyType {
  const index = BMI_LIMITS.findIndex((limit) => bmi < limit);
  return BODY_TYPES[index === -1 ? BODY_TYPES.length - 1 : index] as BodyType;
}

export type MissingMeasure = 'weight' | 'height';

export type MeasuredBody =
  | {
      readonly status: 'ok';
      readonly bodyType: BodyType;
      readonly bmi: number;
      /** Faixa só pelo IMC, antes de cruzar com a cintura e a Força. */
      readonly band: BodyType;
      /** null = cintura nunca registrada. */
      readonly waistToHeight: number | null;
      /**
       * bmi: vale a faixa do IMC. muscle: IMC alto, cintura fina e Força alta → Normal (a Força
       * desenha o volume). leanWaist: IMC alto e cintura fina, Força baixa → no máximo Sobrepeso.
       */
      readonly reason: 'bmi' | 'muscle' | 'leanWaist';
    }
  | { readonly status: 'missing'; readonly missing: readonly MissingMeasure[] };

const ORDER = (bodyType: BodyType) => BODY_TYPES.indexOf(bodyType);

export function measuredBodyType({
  reading,
  heightCm,
  strengthXp,
}: {
  readonly reading: BodyReading;
  readonly heightCm: number | null;
  readonly strengthXp: number;
}): MeasuredBody {
  const missing: MissingMeasure[] = [];
  if (reading.weightKg === null) missing.push('weight');
  if (heightCm === null) missing.push('height');
  if (reading.weightKg === null || heightCm === null) return { status: 'missing', missing };

  const bmi = bmiOf(reading.weightKg, heightCm);
  const band = bmiBand(bmi);
  const waistToHeight = reading.waistCm === null ? null : reading.waistCm / heightCm;
  const leanWaist = waistToHeight !== null && waistToHeight < LEAN_WAIST_TO_HEIGHT;
  if (bmi >= OVERWEIGHT_BMI && leanWaist) {
    if (strengthXp >= MUSCULAR_STRENGTH_XP) {
      return { status: 'ok', bodyType: 'normal', bmi, band, waistToHeight, reason: 'muscle' };
    }
    if (ORDER(band) > ORDER('overweight')) {
      return {
        status: 'ok',
        bodyType: 'overweight',
        bmi,
        band,
        waistToHeight,
        reason: 'leanWaist',
      };
    }
  }
  return { status: 'ok', bodyType: band, bmi, band, waistToHeight, reason: 'bmi' };
}

/** O avatar como é desenhado: com as medidas ligadas e completas, o tipo de corpo vem delas. */
export function resolveAvatarBody(avatar: AvatarConfig, measured: MeasuredBody): AvatarConfig {
  if (!avatar.reflectMeasurements || measured.status !== 'ok') return avatar;
  if (avatar.bodyType === measured.bodyType) return avatar;
  return { ...avatar, bodyType: measured.bodyType };
}

const oneDecimal = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const twoDecimals = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const labelOf = (bodyType: BodyType) =>
  BODY_TYPE_OPTIONS.find((option) => option.id === bodyType)?.label ?? bodyType;

/** Explicação mostrada no Editor: o resultado e o porquê, ou o que falta. */
export function measuredBodyText(measured: MeasuredBody): string {
  if (measured.status === 'missing') {
    const weight = measured.missing.includes('weight');
    const height = measured.missing.includes('height');
    if (weight && height) {
      return 'Informe a altura acima e registre o peso em Medidas. Até lá, vale o tipo de corpo escolhido abaixo.';
    }
    if (height) return 'Informe a altura acima. Até lá, vale o tipo de corpo escolhido abaixo.';
    return 'Registre o peso em Medidas. Até lá, vale o tipo de corpo escolhido abaixo.';
  }
  const bmi = `IMC ${oneDecimal.format(measured.bmi)}`;
  const label = labelOf(measured.bodyType);
  if (measured.waistToHeight === null) {
    return `${label} pelo ${bmi}. Registre a cintura em Medidas para separar músculo de gordura.`;
  }
  const ratio = `cintura/altura ${twoDecimals.format(measured.waistToHeight)}`;
  if (measured.reason === 'muscle') {
    return `${label}: ${bmi}, mas ${ratio} com Força alta indica musculatura (a Força já desenha o volume).`;
  }
  if (measured.reason === 'leanWaist') {
    return `${label}: ${bmi}, mas ${ratio} indica que não é obesidade.`;
  }
  return `${label} pelo ${bmi} (${ratio}).`;
}

/**
 * Lê a altura digitada: centímetros ("175", "175,5") ou metros ("1,75" vira 175). null = vazio ou
 * fora da faixa aceita.
 */
export function parseHeightCm(text: string, min: number, max: number): number | null {
  const value = Number(text.trim().replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(value)) return null;
  const cm = value > 0 && value < 3 ? value * 100 : value;
  const rounded = Math.round(cm * 10) / 10;
  return rounded >= min && rounded <= max ? rounded : null;
}
