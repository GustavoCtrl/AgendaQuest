import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventId } from '@/core/agenda/types';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { createWorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import { occurrenceHasData } from '@/modules/occurrenceData';

import type { RepositoryHarness } from '../support/repositoryHarness';
import { createRepositoryHarness } from '../support/repositoryHarness';

const HOUR = 3_600_000;

let harness: RepositoryHarness;
afterEach(() => harness.close());

it('só eventos com séries de treino registradas (não excluídas) têm dados', async () => {
  harness = await createRepositoryHarness();
  const events = createEventRepository(harness.deps);
  const sets = createWorkoutSetRepository(harness.deps);
  const squat = await createWorkoutExerciseRepository(harness.deps).create({ name: 'Agachamento' });
  const now = harness.clock.now();
  const workout = (title: string) =>
    events.create({
      moduleType: 'health',
      kind: 'workout',
      title,
      startAt: now + HOUR,
      endAt: now + 2 * HOUR,
    });
  const [logged, removed, empty] = [await workout('A'), await workout('B'), await workout('C')];
  await sets.add({ eventId: logged.id, exerciseId: squat.id, weightKg: 60, reps: 10, rir: null });
  const gone = await sets.add({
    eventId: removed.id,
    exerciseId: squat.id,
    weightKg: 60,
    reps: 10,
    rir: null,
  });
  await sets.softDelete(gone.id);

  const found = await occurrenceHasData(harness.handle.db, [logged.id, removed.id, empty.id]);
  expect([...found]).toEqual([logged.id]);
  expect(await occurrenceHasData(harness.handle.db, [] as EventId[])).toEqual(new Set());
});
