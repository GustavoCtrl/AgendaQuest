import type { AgendaEvent } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { XpAward } from '@/core/gamification/xpRules';
import { workoutRecordAward, XP_AMOUNTS } from '@/core/gamification/xpRules';

import { createBodyMeasurementRepository } from './bodyMeasurementRepository';
import { sessionProgress } from './progress';
import type { WorkoutExerciseId, WorkoutSet } from './types';
import { createWorkoutSetRepository } from './workoutSetRepository';

/**
 * XP de Força ao concluir (Passo 11): treino com séries (+ recordes, o mesmo selo ↑ Carga/↑ Volume
 * do Modo Foco) e medidas corporais com alguma medida. Sem registros, só a Disciplina do núcleo.
 */
export async function healthXpRewards(
  deps: RepositoryDependencies,
  event: AgendaEvent,
): Promise<XpAward[]> {
  if (event.moduleType !== 'health') return [];

  if (event.kind === 'body_check') {
    const measurements = await createBodyMeasurementRepository(deps).listForEvent(event.id);
    return measurements.length === 0
      ? []
      : [
          {
            attribute: 'strength',
            amount: XP_AMOUNTS.bodyCheckCompleted,
            sourceType: 'body_check_completed',
          },
        ];
  }

  const setsRepo = createWorkoutSetRepository(deps);
  const sets = await setsRepo.listForEvent(event.id);
  if (sets.length === 0) return [];

  const byExercise = new Map<WorkoutExerciseId, WorkoutSet[]>();
  for (const set of sets) {
    const list = byExercise.get(set.exerciseId) ?? [];
    list.push(set);
    byExercise.set(set.exerciseId, list);
  }
  let records = 0;
  for (const [exerciseId, today] of byExercise) {
    const previous = await setsRepo.lastSession(exerciseId, {
      id: event.id,
      startAt: event.startAt,
    });
    if (previous !== null && sessionProgress(today, previous.sets) !== null) records += 1;
  }

  const awards: XpAward[] = [
    { attribute: 'strength', amount: XP_AMOUNTS.workoutCompleted, sourceType: 'workout_completed' },
  ];
  const record = workoutRecordAward(records);
  if (record !== null) awards.push(record);
  return awards;
}
