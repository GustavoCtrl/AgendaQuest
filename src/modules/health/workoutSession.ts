import { toNameKey } from '@/core/text/nameKey';

import type { WorkoutExercise, WorkoutExerciseId, WorkoutSet } from './types';

export interface ExerciseSets {
  readonly exerciseId: WorkoutExerciseId;
  /** Na ordem da série (set_index). */
  readonly sets: readonly WorkoutSet[];
}

/**
 * Exercícios do treino com as séries de cada um.
 * `shown` são os exercícios já na tela, na ordem da tela: vêm primeiro e continuam mesmo sem série
 * (recém-adicionado, ou a única série foi excluída). Sem série, não ficam salvos: somem ao reabrir.
 * Os demais entram depois, na ordem da primeira série (`sets` vem em ordem de registro).
 */
export function workoutExercises(
  sets: readonly WorkoutSet[],
  shown: readonly WorkoutExerciseId[] = [],
): ExerciseSets[] {
  const byExercise = new Map<WorkoutExerciseId, WorkoutSet[]>();
  for (const exerciseId of shown) {
    if (!byExercise.has(exerciseId)) byExercise.set(exerciseId, []);
  }
  for (const set of sets) {
    const list = byExercise.get(set.exerciseId);
    if (list === undefined) byExercise.set(set.exerciseId, [set]);
    else list.push(set);
  }
  return [...byExercise].map(([exerciseId, list]) => ({
    exerciseId,
    sets: [...list].sort((a, b) => a.setIndex - b.setIndex),
  }));
}

/** Catálogo filtrado pela busca, sem acento nem maiúscula ("elev" acha "Elevação lateral"). */
export function searchExercises(
  catalog: readonly WorkoutExercise[],
  query: string,
): WorkoutExercise[] {
  const key = toNameKey(query);
  if (key === '') return [...catalog];
  return catalog.filter((exercise) => toNameKey(exercise.name).includes(key));
}

/**
 * Oferecer "Criar 'X'": a busca tem texto e nenhum exercício tem exatamente esse nome normalizado
 * (criar "elevacao lateral" com "Elevação lateral" no catálogo daria nome repetido).
 */
export function canCreateExercise(catalog: readonly WorkoutExercise[], query: string): boolean {
  const key = toNameKey(query);
  return key !== '' && !catalog.some((exercise) => toNameKey(exercise.name) === key);
}
