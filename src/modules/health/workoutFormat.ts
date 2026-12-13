import type { SetValues } from './setValues';

/** Até 2 casas, vírgula decimal, sem zeros sobrando: 30 → "30", 32.5 → "32,5". */
const weightFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** Sem separador de milhar: o campo de carga só aceita "1000", não "1.000". */
const weightInputFormat = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 2,
  useGrouping: false,
});

/** Carga como se digita no campo: 32.5 → "32,5" (o inverso de parseWeightKg). */
export function weightInputText(weightKg: number): string {
  return weightInputFormat.format(weightKg);
}

/** "30 kg", "32,5 kg"; 0 = "peso corporal". */
export function formatWeight(weightKg: number): string {
  return weightKg === 0 ? 'peso corporal' : `${weightFormat.format(weightKg)} kg`;
}

/** Uma série: "30 kg × 10", "peso corporal × 12". */
export function formatSet({ weightKg, reps }: Pick<SetValues, 'weightKg' | 'reps'>): string {
  return `${formatWeight(weightKg)} × ${reps}`;
}

/**
 * Resumo de uma sessão de um exercício (séries na ordem), sem repetir o que é igual:
 * - tudo igual:          "3×10 — 30 kg"
 * - mesma carga:         "30 kg — 10, 8, 6"
 * - cargas diferentes:   "30 kg × 10 · 32,5 kg × 8"
 * Sem séries: "".
 */
export function summarizeSession(sets: readonly SetValues[]): string {
  const [first] = sets;
  if (first === undefined) return '';
  const sameWeight = sets.every((set) => set.weightKg === first.weightKg);
  if (!sameWeight) return sets.map(formatSet).join(' · ');
  const sameReps = sets.every((set) => set.reps === first.reps);
  if (sameReps) return `${sets.length}×${first.reps} — ${formatWeight(first.weightKg)}`;
  return `${formatWeight(first.weightKg)} — ${sets.map((set) => set.reps).join(', ')}`;
}
