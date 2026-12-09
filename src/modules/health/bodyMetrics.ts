import { formatShortDate } from '@/core/agenda/format';
import type { ValidationIssue } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import type { Parsed } from './setValues';
import type { BodyMetric } from './types';
import { BODY_METRICS } from './types';

export type BodyMetricUnit = 'kg' | 'cm';

export interface BodyMetricInfo {
  readonly label: string;
  readonly unit: BodyMetricUnit;
  /** Faixa aceita (inclusive): pega erro de digitação, como 825 no lugar de 82,5. */
  readonly min: number;
  readonly max: number;
}

const WEIGHT = { unit: 'kg', min: 20, max: 400 } as const;
const LENGTH = { unit: 'cm', min: 10, max: 300 } as const;

export const BODY_METRIC_INFO: Readonly<Record<BodyMetric, BodyMetricInfo>> = {
  weight_kg: { label: 'Peso', ...WEIGHT },
  chest_cm: { label: 'Peitoral', ...LENGTH },
  waist_cm: { label: 'Cintura', ...LENGTH },
  hip_cm: { label: 'Quadril', ...LENGTH },
  biceps_cm: { label: 'Bíceps', ...LENGTH },
  thigh_cm: { label: 'Coxa', ...LENGTH },
  calf_cm: { label: 'Panturrilha', ...LENGTH },
};

export function isBodyMetric(value: string): value is BodyMetric {
  return (BODY_METRICS as readonly string[]).includes(value);
}

/** Valor já em número: dentro da faixa da medida e com no máximo 1 casa decimal. */
export function validateMeasurement(metric: BodyMetric, value: number): ValidationIssue[] {
  const { min, max } = BODY_METRIC_INFO[metric];
  const oneDecimal = Number.isFinite(value) && Math.abs(value * 10 - Math.round(value * 10)) < 1e-9;
  return oneDecimal && value >= min && value <= max ? [] : [{ field: 'value', rule: 'invalid' }];
}

/**
 * Medida digitada: "82", "82,5" ou "82.5" (1 casa). Vazio = sem medida (null), para apagar.
 * Fora da faixa da medida é inválido.
 */
export function parseMeasurement(metric: BodyMetric, text: string): Parsed<number | null> {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d{1,3}([.,]\d)?$/.test(trimmed)) return { ok: false };
  const value = Number(trimmed.replace(',', '.'));
  return validateMeasurement(metric, value).length === 0 ? { ok: true, value } : { ok: false };
}

/** 1 casa, vírgula decimal, sem zero sobrando e sem separador de milhar. */
const numberFormat = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 1,
  useGrouping: false,
});

/** Como se digita no campo: 82.5 → "82,5" (o inverso de parseMeasurement). */
export function measurementInputText(value: number): string {
  return numberFormat.format(value);
}

/** "82,5 cm", "75 kg". */
export function formatMeasurement(metric: BodyMetric, value: number): string {
  return `${numberFormat.format(value)} ${BODY_METRIC_INFO[metric].unit}`;
}

/** Diferença sem ruído de ponto flutuante (82,5 − 82,1 = 0,4, não 0,40000000000000568). */
export function measurementDelta(current: number, previous: number): number {
  return Math.round((current - previous) * 10) / 10;
}

/** "+0,5 cm", "−2 cm" (sinal de menos de verdade), "sem mudança". */
export function formatDelta(metric: BodyMetric, delta: number): string {
  if (delta === 0) return 'sem mudança';
  const sign = delta > 0 ? '+' : '−';
  return `${sign}${formatMeasurement(metric, Math.abs(delta))}`;
}

/** Mensagem do campo com valor inválido: "Use um número de 10 a 300 (ex.: 82,5)". */
export function measurementRangeHint(metric: BodyMetric): string {
  const { min, max, unit } = BODY_METRIC_INFO[metric];
  const example = unit === 'kg' ? '72,5' : '82,5';
  return `Use um número de ${min} a ${max} (ex.: ${example}).`;
}

/**
 * Linha abaixo do campo: "Anterior: 83 cm em 8 de nov. · −0,5 cm" (a diferença só com valor de
 * hoje). `now` decide se a data leva o ano. Sem medida anterior: null.
 */
export function previousMeasurementText(
  metric: BodyMetric,
  previous: { readonly value: number; readonly at: EpochMs } | undefined,
  current: number | null,
  now: EpochMs,
): string | null {
  if (previous === undefined) return null;
  const base = `Anterior: ${formatMeasurement(metric, previous.value)} em ${formatShortDate(previous.at, now)}`;
  return current === null
    ? base
    : `${base} · ${formatDelta(metric, measurementDelta(current, previous.value))}`;
}

const DAY_MS = 86_400_000;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Tempo entre duas medições, pelo calendário: "12 dias", "1 mês", "3 meses", "1 ano e 2 meses".
 * Mesmo dia: null.
 */
export function periodText(from: EpochMs, to: EpochMs): string | null {
  const a = new Date(from);
  const b = new Date(to);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) months -= 1;
  if (months < 1) {
    const startOfA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
    const startOfB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
    const days = Math.round((startOfB - startOfA) / DAY_MS);
    return days < 1 ? null : plural(days, 'dia', 'dias');
  }
  if (months < 12) return plural(months, 'mês', 'meses');
  const years = plural(Math.floor(months / 12), 'ano', 'anos');
  const rest = months % 12;
  return rest === 0 ? years : `${years} e ${plural(rest, 'mês', 'meses')}`;
}

/** Quantas medições a linha de evolução mostra (as mais recentes). */
export const TREND_POINTS = 5;

/**
 * Evolução de uma medida, da mais antiga para a mais nova: "Cintura: 84 → 83,5 → 82 cm · −2 cm em
 * 3 meses". Menos de 2 medições: null.
 */
export function trendText(
  metric: BodyMetric,
  points: readonly { readonly value: number; readonly at: EpochMs }[],
): string | null {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined || points.length < 2) return null;
  const { label, unit } = BODY_METRIC_INFO[metric];
  const values = points.map((point) => numberFormat.format(point.value)).join(' → ');
  const change = formatDelta(metric, measurementDelta(last.value, first.value));
  const period = periodText(first.at, last.at);
  return `${label}: ${values} ${unit} · ${change}${period === null ? '' : ` em ${period}`}`;
}
