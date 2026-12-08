import { useMemo } from 'react';

import { useDeviceDependencies } from '@/core/database/useDeviceDependencies';

import type { WorkoutExerciseRepository } from './exerciseRepository';
import { createWorkoutExerciseRepository } from './exerciseRepository';
import type { WorkoutSetRepository } from './workoutSetRepository';
import { createWorkoutSetRepository } from './workoutSetRepository';

/** Catálogo de exercícios ligado ao banco do aparelho. */
export function useWorkoutExerciseRepository(): WorkoutExerciseRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createWorkoutExerciseRepository(deps), [deps]);
}

/** Séries de treino ligadas ao banco do aparelho. */
export function useWorkoutSetRepository(): WorkoutSetRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createWorkoutSetRepository(deps), [deps]);
}
