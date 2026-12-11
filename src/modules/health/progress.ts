import type { SetValues } from './setValues';

/**
 * Progresso de um exercício neste treino em relação ao treino anterior (spec 4.1: "ao superar a
 * carga ou o volume total"). Só um selo: carga maior vale mais que volume maior.
 */
export type ProgressBadge = 'load' | 'volume';

type Measured = Pick<SetValues, 'weightKg' | 'reps'>;

/** O que o selo compara de uma sessão (o banco também sabe calcular, para o histórico). */
export interface SessionTotals {
  readonly maxWeightKg: number;
  /** Σ carga × repetições. */
  readonly volumeKg: number;
  readonly totalReps: number;
}

export function sessionTotals(sets: readonly Measured[]): SessionTotals {
  return {
    maxWeightKg: Math.max(...sets.map((set) => set.weightKg)),
    volumeKg: sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0),
    totalReps: sets.reduce((sum, set) => sum + set.reps, 0),
  };
}

/**
 * Carga máxima maior → 'load'; senão volume total maior → 'volume'. Se os dois treinos forem só
 * de peso corporal (carga 0), o volume vira o total de repetições, para flexões e barras também
 * mostrarem progresso.
 */
export function totalsProgress(
  today: SessionTotals,
  previous: SessionTotals,
): ProgressBadge | null {
  if (today.maxWeightKg > previous.maxWeightKg) return 'load';
  const bodyweightOnly = today.maxWeightKg === 0 && previous.maxWeightKg === 0;
  const volume = (totals: SessionTotals) => (bodyweightOnly ? totals.totalReps : totals.volumeKg);
  return volume(today) > volume(previous) ? 'volume' : null;
}

/** null = sem selo (sem séries hoje, primeira vez, ou não superou o anterior). */
export function sessionProgress(
  today: readonly Measured[],
  previous: readonly Measured[],
): ProgressBadge | null {
  if (today.length === 0 || previous.length === 0) return null;
  return totalsProgress(sessionTotals(today), sessionTotals(previous));
}

/**
 * Valores para começar a próxima série: a última feita hoje; antes da primeira, a primeira do
 * treino anterior (a 1ª série costuma ser a mais forte). RIR não entra: muda a cada série.
 * null = nada para sugerir (primeira vez).
 */
export function suggestNextSet(
  today: readonly Measured[],
  previous: readonly Measured[],
): Measured | null {
  const source = today.at(-1) ?? previous[0];
  return source === undefined ? null : { weightKg: source.weightKg, reps: source.reps };
}
