import type { ValidationIssue } from '@/core/errors';

/** Limites de uma série. Os CHECKs do banco só garantem carga ≥ 0, reps ≥ 1 e RIR de 0 a 10. */
export const MAX_WEIGHT_KG = 1000;
export const MAX_REPS = 1000;
export const MAX_RIR = 10;

export interface SetValues {
  /** 0 = só peso corporal. */
  readonly weightKg: number;
  readonly reps: number;
  /** Repetições de reserva; null = não informado. */
  readonly rir: number | null;
}

/** Regras de uma série já em números (repositório e tela usam as mesmas). */
export function validateSetValues({ weightKg, reps, rir }: SetValues): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!Number.isFinite(weightKg) || weightKg < 0 || weightKg > MAX_WEIGHT_KG) {
    issues.push({ field: 'weightKg', rule: 'invalid' });
  }
  if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) {
    issues.push({ field: 'reps', rule: 'invalid' });
  }
  if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > MAX_RIR)) {
    issues.push({ field: 'rir', rule: 'invalid' });
  }
  return issues;
}

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

const INVALID = { ok: false } as const;

/** Carga digitada: "30", "32,5" ou "32.5" (até 2 casas). Vazio é inválido: 0 = peso corporal. */
export function parseWeightKg(text: string): Parsed<number> {
  const trimmed = text.trim();
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(trimmed)) return INVALID;
  const value = Number(trimmed.replace(',', '.'));
  return value <= MAX_WEIGHT_KG ? { ok: true, value } : INVALID;
}

/** Repetições digitadas: inteiro de 1 a MAX_REPS. */
export function parseReps(text: string): Parsed<number> {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return INVALID;
  const value = Number(trimmed);
  return value >= 1 && value <= MAX_REPS ? { ok: true, value } : INVALID;
}

/** RIR digitado: vazio = não informado (null); senão inteiro de 0 a MAX_RIR. */
export function parseRir(text: string): Parsed<number | null> {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d{1,2}$/.test(trimmed)) return INVALID;
  const value = Number(trimmed);
  return value <= MAX_RIR ? { ok: true, value } : INVALID;
}
