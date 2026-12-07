import { useMemo } from 'react';

import { useDatabase } from '@/core/database/DatabaseProvider';
import type { RepositoryDependencies } from '@/core/database/repository';
import { deviceIdGenerator } from '@/core/ids/deviceIdGenerator';
import { systemClock } from '@/core/time/clock';

import type { WorkoutExerciseRepository } from './exerciseRepository';
import { createWorkoutExerciseRepository } from './exerciseRepository';
import type { WorkoutSetRepository } from './workoutSetRepository';
import { createWorkoutSetRepository } from './workoutSetRepository';

function useDeviceDependencies(): RepositoryDependencies {
  const db = useDatabase();
  return useMemo(() => ({ db, clock: systemClock, ids: deviceIdGenerator }), [db]);
}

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
