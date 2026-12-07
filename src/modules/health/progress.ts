import type { SetValues } from './setValues';

/**
 * Progresso de um exercício neste treino em relação ao treino anterior (spec 4.1: "ao superar a
 * carga ou o volume total"). Só um selo: carga maior vale mais que volume maior.
 */
export type ProgressBadge = 'load' | 'volume';

type Measured = Pick<SetValues, 'weightKg' | 'reps'>;

function maxWeight(sets: readonly Measured[]): number {
  return Math.max(...sets.map((set) => set.weightKg));
}

/**
 * Volume total = Σ carga × repetições. Se os dois treinos forem só de peso corporal (carga 0),
 * o volume vira o total de repetições, para flexões e barras também mostrarem progresso.
 */
function volumes(today: readonly Measured[], previous: readonly Measured[]): [number, number] {
  const bodyweightOnly = maxWeight(today) === 0 && maxWeight(previous) === 0;
  const total = (sets: readonly Measured[]) =>
    sets.reduce((sum, set) => sum + (bodyweightOnly ? set.reps : set.weightKg * set.reps), 0);
  return [total(today), total(previous)];
}

/** null = sem selo (sem séries hoje, primeira vez, ou não superou o anterior). */
export function sessionProgress(
  today: readonly Measured[],
  previous: readonly Measured[],
): ProgressBadge | null {
  if (today.length === 0 || previous.length === 0) return null;
  if (maxWeight(today) > maxWeight(previous)) return 'load';
  const [todayVolume, previousVolume] = volumes(today, previous);
  return todayVolume > previousVolume ? 'volume' : null;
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
