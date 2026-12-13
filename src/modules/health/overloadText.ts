import { formatShortDate } from '@/core/agenda/format';
import { isUuidV7 } from '@/core/ids/uuidv7';
import type { EpochMs } from '@/core/types/primitives';

import type { PersonalRecord } from './exerciseHistoryRepository';
import type { OverloadPeriod, OverloadUnit, PeriodChange, SessionSummary } from './overload';
import type { ProgressBadge } from './progress';
import type { WorkoutExerciseId } from './types';
import { formatSet, formatWeight } from './workoutFormat';

/** Textos do histórico de cargas (Passo 12), em pt-BR. */

export const PERIOD_LABEL: Readonly<Record<OverloadPeriod, string>> = {
  '3m': '3 meses',
  '6m': '6 meses',
  '1y': '1 ano',
};

export const BADGE_LABEL: Readonly<Record<ProgressBadge, string>> = {
  load: '↑ Carga',
  volume: '↑ Volume',
};

export const BADGE_DESCRIPTION: Readonly<Record<ProgressBadge, string>> = {
  load: 'Progresso: carga maior que no treino anterior',
  volume: 'Progresso: volume maior que no treino anterior',
};

const MINUS = '−';
const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** Valor do gráfico ou da variação: "75 kg", "peso corporal" (0 kg) ou "18 reps". */
export function amountText(value: number, unit: OverloadUnit): string {
  return unit === 'kg' ? formatWeight(value) : `${numberFormat.format(value)} reps`;
}

function signedText(delta: number, unit: OverloadUnit): string {
  const sign = delta > 0 ? '+' : MINUS;
  const size = numberFormat.format(Math.abs(delta));
  return unit === 'kg' ? `${sign}${size} kg` : `${sign}${size} reps`;
}

/**
 * Manchete da variação no período: "+15 kg em 3 meses", "−2,5 kg em 6 meses", "+6 reps em 1 ano",
 * "Mesma carga em 3 meses". Menos de 2 sessões: "Poucos treinos no período para comparar".
 */
export function changeText(change: PeriodChange | null, period: OverloadPeriod): string {
  if (change === null) return 'Poucos treinos no período para comparar';
  const span = PERIOD_LABEL[period];
  if (change.delta === 0) {
    return change.unit === 'kg' ? `Mesma carga em ${span}` : `Mesmas repetições em ${span}`;
  }
  return `${signedText(change.delta, change.unit)} em ${span}`;
}

/** De onde para onde: "60 kg → 75 kg", "12 → 18 reps". */
export function fromToText(change: PeriodChange): string {
  if (change.unit === 'reps') {
    return `${numberFormat.format(change.from)} → ${numberFormat.format(change.to)} reps`;
  }
  return `${formatWeight(change.from)} → ${formatWeight(change.to)}`;
}

/** "Recorde: 80 kg × 6 · 12 de out." */
export function recordText(record: PersonalRecord, now: EpochMs): string {
  return `Recorde: ${formatSet(record)} · ${formatShortDate(record.startAt, now)}`;
}

/** "Último treino: 8 de dez."; nunca treinado: "Ainda sem séries". */
export function lastTrainedText(lastStartAt: EpochMs | null, now: EpochMs): string {
  return lastStartAt === null
    ? 'Ainda sem séries'
    : `Último treino: ${formatShortDate(lastStartAt, now)}`;
}

/** "1 série", "3 séries". */
export function setCountText(count: number): string {
  return count === 1 ? '1 série' : `${count} séries`;
}

/** Volume da sessão: "1.840 kg"; só peso corporal: total de repetições ("45 reps"). */
export function volumeText(session: SessionSummary): string {
  return session.volumeKg > 0
    ? `${numberFormat.format(session.volumeKg)} kg`
    : `${numberFormat.format(session.totalReps)} reps`;
}

/** Linha de detalhe de uma sessão: "3 séries · volume 1.840 kg". */
export function sessionDetailText(session: SessionSummary): string {
  return `${setCountText(session.setCount)} · volume ${volumeText(session)}`;
}

/** Semana do gráfico: "esta semana" ou "semana de 7 de dez.". */
export function weekText(weekStart: EpochMs, thisWeekStart: EpochMs, now: EpochMs): string {
  return weekStart === thisWeekStart
    ? 'esta semana'
    : `semana de ${formatShortDate(weekStart, now)}`;
}

/** Id do exercício vindo da rota; null = inválido. */
export function parseExerciseIdParam(
  value: string | string[] | undefined,
): WorkoutExerciseId | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw !== undefined && isUuidV7(raw) ? (raw as WorkoutExerciseId) : null;
}
