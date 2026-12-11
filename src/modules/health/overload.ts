import type { WeekStart } from '@/core/agenda/calendar';
import { addDays, DAYS_PER_WEEK, startOfWeek } from '@/core/agenda/calendar';
import type { EventId, TimeWindow } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';

import type { ProgressBadge, SessionTotals } from './progress';
import { totalsProgress } from './progress';
import type { SetValues } from './setValues';

/**
 * Sobrecarga progressiva (Passo 12): o histórico de um exercício resumido por sessão, a variação
 * num período e as barras semanais do gráfico. O banco já devolve cada sessão resumida (no
 * aparelho, o custo está em cada linha que volta do banco, não no SQL); `summarizeSession` é a
 * mesma conta em TypeScript, que os testes usam como referência.
 */

export type Measured = Pick<SetValues, 'weightKg' | 'reps'>;

/** Séries de um exercício num treino (sessão = evento de treino; data = início do evento). */
export interface SessionSets {
  readonly eventId: EventId;
  readonly startAt: EpochMs;
  /** Na ordem em que foram feitas. Nunca vazio. */
  readonly sets: readonly Measured[];
}

export interface SessionSummary {
  readonly eventId: EventId;
  readonly startAt: EpochMs;
  readonly setCount: number;
  /** A série mais pesada; no empate, a com mais repetições. */
  readonly top: Measured;
  /** Σ carga × repetições. */
  readonly volumeKg: number;
  readonly totalReps: number;
}

/** Sessão da lista do histórico, com o selo em relação à sessão anterior (regra do Passo 8). */
export interface SessionEntry extends SessionSummary {
  readonly badge: ProgressBadge | null;
}

/** kg = maior carga; reps = exercício só de peso corporal (carga 0 em todas as séries). */
export type OverloadUnit = 'kg' | 'reps';

export function topSet(sets: readonly Measured[]): Measured {
  const [first, ...rest] = sets;
  if (first === undefined) throw new Error('a session has at least one set');
  const best = rest.reduce(
    (best, set) =>
      set.weightKg > best.weightKg || (set.weightKg === best.weightKg && set.reps > best.reps)
        ? set
        : best,
    first,
  );
  return { weightKg: best.weightKg, reps: best.reps };
}

export function summarizeSession(session: SessionSets): SessionSummary {
  return {
    eventId: session.eventId,
    startAt: session.startAt,
    setCount: session.sets.length,
    top: topSet(session.sets),
    volumeKg: session.sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0),
    totalReps: session.sets.reduce((sum, set) => sum + set.reps, 0),
  };
}

function totalsOf(session: SessionSummary): SessionTotals {
  return {
    maxWeightKg: session.top.weightKg,
    volumeKg: session.volumeKg,
    totalReps: session.totalReps,
  };
}

/**
 * Sessões da mais recente para a mais antiga, cada uma com o selo contra a seguinte da lista.
 * `older` = a sessão logo antes da última da lista (null = a última é a primeira vez).
 */
export function sessionEntries(
  newestFirst: readonly SessionSummary[],
  older: SessionSummary | null,
): SessionEntry[] {
  return newestFirst.map((session, index) => {
    const previous = newestFirst[index + 1] ?? older;
    return {
      ...session,
      badge: previous === null ? null : totalsProgress(totalsOf(session), totalsOf(previous)),
    };
  });
}

/** Unidade das sessões mostradas juntas: repetições só se nenhuma série teve carga. */
export function overloadUnit(sessions: readonly SessionSummary[]): OverloadUnit {
  return sessions.some((session) => session.top.weightKg > 0) ? 'kg' : 'reps';
}

/** O número que o gráfico e a variação usam da melhor série de uma sessão. */
export function measuredValue(top: Measured, unit: OverloadUnit): number {
  return unit === 'kg' ? top.weightKg : top.reps;
}

export const OVERLOAD_PERIODS = ['3m', '6m', '1y'] as const;
export type OverloadPeriod = (typeof OVERLOAD_PERIODS)[number];
export const DEFAULT_OVERLOAD_PERIOD: OverloadPeriod = '3m';

/** Semanas de cada período (uma barra por semana): 3 meses ≈ 13, 6 meses = 26, 1 ano = 52. */
export const PERIOD_WEEKS: Readonly<Record<OverloadPeriod, number>> = {
  '3m': 13,
  '6m': 26,
  '1y': 52,
};

/** As últimas N semanas civis, a atual inclusive: [início da 1ª, início da próxima semana). */
export function periodWindow(
  now: EpochMs,
  period: OverloadPeriod,
  weekStartsOn: WeekStart,
): TimeWindow {
  const thisWeek = startOfWeek(now, weekStartsOn);
  const weeks = PERIOD_WEEKS[period];
  return {
    start: addDays(thisWeek, -(weeks - 1) * DAYS_PER_WEEK),
    end: addDays(thisWeek, DAYS_PER_WEEK),
  };
}

export interface PeriodChange {
  readonly unit: OverloadUnit;
  /** Primeira sessão do período. */
  readonly from: number;
  /** Última sessão do período. */
  readonly to: number;
  readonly delta: number;
}

/**
 * Variação entre as melhores séries da primeira e da última sessão do período. Em kg se alguma
 * das duas teve carga; senão, em repetições (lista e detalhe usam a mesma regra).
 */
export function changeBetween(first: Measured, last: Measured): PeriodChange {
  const unit: OverloadUnit = first.weightKg > 0 || last.weightKg > 0 ? 'kg' : 'reps';
  const from = measuredValue(first, unit);
  const to = measuredValue(last, unit);
  // Arredonda para não mostrar 0,30000000000000004 kg (cargas têm até 2 casas).
  return { unit, from, to, delta: Math.round((to - from) * 100) / 100 };
}

/** Primeira contra última sessão do período (da mais antiga para a mais recente). null = menos de 2. */
export function periodChange(oldestFirst: readonly SessionSummary[]): PeriodChange | null {
  const first = oldestFirst[0];
  const last = oldestFirst.at(-1);
  if (first === undefined || last === undefined || oldestFirst.length < 2) return null;
  return changeBetween(first.top, last.top);
}

export interface WeekBar {
  readonly weekStart: EpochMs;
  /** Maior valor da semana; null = semana sem treino (barra vazia, sem nada negativo). */
  readonly value: number | null;
}

/** Uma barra por semana do período, da mais antiga para a atual. */
export function weeklyBars(
  sessions: readonly SessionSummary[],
  window: TimeWindow,
  weekStartsOn: WeekStart,
  unit: OverloadUnit,
): WeekBar[] {
  const best = new Map<EpochMs, number>();
  for (const session of sessions) {
    if (session.startAt < window.start || session.startAt >= window.end) continue;
    const week = startOfWeek(session.startAt, weekStartsOn);
    const value = measuredValue(session.top, unit);
    best.set(week, Math.max(best.get(week) ?? value, value));
  }
  const bars: WeekBar[] = [];
  for (let week = window.start; week < window.end; week = addDays(week, DAYS_PER_WEEK)) {
    bars.push({ weekStart: week, value: best.get(week) ?? null });
  }
  return bars;
}
