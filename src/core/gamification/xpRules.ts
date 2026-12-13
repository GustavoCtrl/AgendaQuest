import { startOfDay } from '../agenda/calendar';
import type { EpochMs } from '../types/primitives';
import type { Attribute, XpSourceType } from './types';

/**
 * Quanto vale cada conquista (decisões do Passo 11). Todos os números de XP ficam aqui; os módulos
 * usam estes valores ao dizer o que o seu evento rendeu.
 */
export const XP_AMOUNTS = {
  /** Disciplina: concluído em dia (até o fim do dia local marcado; adiantado também conta). */
  eventOnTime: 5,
  /** Disciplina: concluído depois desse dia. */
  eventLate: 2,
  /** Força: treino com pelo menos uma série. */
  workoutCompleted: 20,
  /** Força: por exercício com recorde (↑ Carga ou ↑ Volume) no treino... */
  workoutRecordPerExercise: 5,
  /** ...até este total por treino. */
  workoutRecordMax: 15,
  /** Força: medidas corporais com pelo menos uma medida. */
  bodyCheckCompleted: 10,
  /** Intelecto: bloco de estudo concluído. */
  studyCompleted: 15,
  /** Intelecto: Resumo em Branco escrito. */
  blankSummary: 10,
  /** Intelecto: explicação Feynman escrita. */
  feynmanExplanation: 10,
  /** Intelecto: revisão de flashcards concluída em dia, com pelo menos 1 card respondido. */
  reviewOnTime: 10,
  /** Intelecto: a mesma revisão concluída depois desse dia. */
  reviewLate: 5,
} as const;

/** Uma parte do XP de um evento concluído. Pular nunca dá nem tira XP. */
export interface XpAward {
  readonly attribute: Attribute;
  /** Inteiro > 0. */
  readonly amount: number;
  readonly sourceType: XpSourceType;
}

/**
 * Em dia = concluído até o fim do dia (local) em que estava marcado. Concluir antes, até num dia
 * anterior, conta como em dia: nada feito adiantado é rotulado como atrasado.
 */
export function completedOnTime(startAt: EpochMs, completedAt: EpochMs): boolean {
  return startOfDay(completedAt) <= startOfDay(startAt);
}

/** Disciplina de qualquer evento concluído: +5 em dia, +2 atrasado. */
export function disciplineAward(startAt: EpochMs, completedAt: EpochMs): XpAward {
  return {
    attribute: 'discipline',
    amount: completedOnTime(startAt, completedAt) ? XP_AMOUNTS.eventOnTime : XP_AMOUNTS.eventLate,
    sourceType: 'event_completed',
  };
}

/** Recordes de um treino: 5 por exercício, no máximo 15. null = nenhum recorde. */
export function workoutRecordAward(exercisesWithRecord: number): XpAward | null {
  const amount = Math.min(
    XP_AMOUNTS.workoutRecordMax,
    Math.max(0, Math.floor(exercisesWithRecord)) * XP_AMOUNTS.workoutRecordPerExercise,
  );
  return amount === 0 ? null : { attribute: 'strength', amount, sourceType: 'workout_overload' };
}
