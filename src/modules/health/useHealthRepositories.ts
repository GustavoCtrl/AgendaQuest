import { useMemo } from 'react';

import { useDeviceDependencies } from '@/core/database/useDeviceDependencies';

import type { BodyMeasurementRepository } from './bodyMeasurementRepository';
import { createBodyMeasurementRepository } from './bodyMeasurementRepository';
import type { WorkoutExerciseRepository } from './exerciseRepository';
import { createWorkoutExerciseRepository } from './exerciseRepository';
import type { WorkoutSetRepository } from './workoutSetRepository';
import { createWorkoutSetRepository } from './workoutSetRepository';

/** Catálogo de exercícios ligado ao banco do aparelho. */
export function useWorkoutExerciseRepository(): WorkoutExerciseRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createWorkoutExerciseRepository(deps), [deps]);
}

/** Medidas corporais ligadas ao banco do aparelho. */
export function useBodyMeasurementRepository(): BodyMeasurementRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createBodyMeasurementRepository(deps), [deps]);
}

/** Séries de treino ligadas ao banco do aparelho. */
export function useWorkoutSetRepository(): WorkoutSetRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createWorkoutSetRepository(deps), [deps]);
}
