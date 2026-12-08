import type { EventId } from '@/core/agenda/types';
import type { WorkoutExerciseId, WorkoutSet, WorkoutSetId } from '@/modules/health/types';
import { workoutExercises } from '@/modules/health/workoutSession';

const SUPINO = 'ex-supino' as WorkoutExerciseId;
const REMADA = 'ex-remada' as WorkoutExerciseId;
const AGACHAMENTO = 'ex-agachamento' as WorkoutExerciseId;

let nextSet = 0;
function set(exerciseId: WorkoutExerciseId, setIndex: number): WorkoutSet {
  nextSet += 1;
  return {
    id: `set-${nextSet}` as WorkoutSetId,
    eventId: 'ev-1' as EventId,
    exerciseId,
    setIndex,
    weightKg: 30,
    reps: 10,
    rir: null,
    note: null,
    performedAt: nextSet,
    createdAt: nextSet,
    updatedAt: nextSet,
    deletedAt: null,
  };
}

function summary(groups: ReturnType<typeof workoutExercises>) {
  return groups.map((group) => [group.exerciseId, group.sets.map((s) => s.setIndex)]);
}

describe('workoutExercises', () => {
  it('sem séries nem exercícios na tela → vazio', () => {
    expect(workoutExercises([])).toEqual([]);
  });

  it('agrupa na ordem da primeira série, com as séries ordenadas pelo número', () => {
    const sets = [set(REMADA, 1), set(SUPINO, 1), set(REMADA, 3), set(SUPINO, 2), set(REMADA, 2)];
    expect(summary(workoutExercises(sets))).toEqual([
      [REMADA, [1, 2, 3]],
      [SUPINO, [1, 2]],
    ]);
  });

  it('exercícios na tela vêm primeiro, na ordem da tela, mesmo sem série', () => {
    const sets = [set(REMADA, 1), set(SUPINO, 1)];
    expect(summary(workoutExercises(sets, [SUPINO, AGACHAMENTO, REMADA]))).toEqual([
      [SUPINO, [1]],
      [AGACHAMENTO, []],
      [REMADA, [1]],
    ]);
  });

  it('exercício que perdeu a única série continua no lugar', () => {
    const sets = [set(REMADA, 1)];
    expect(summary(workoutExercises(sets, [SUPINO, REMADA]))).toEqual([
      [SUPINO, []],
      [REMADA, [1]],
    ]);
  });

  it('séries de exercício fora da tela entram no fim; repetidos na tela contam uma vez', () => {
    const sets = [set(AGACHAMENTO, 1), set(SUPINO, 1)];
    expect(summary(workoutExercises(sets, [SUPINO, SUPINO]))).toEqual([
      [SUPINO, [1]],
      [AGACHAMENTO, [1]],
    ]);
  });
});
