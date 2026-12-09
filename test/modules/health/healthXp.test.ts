import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';
import { createBodyMeasurementRepository } from '@/modules/health/bodyMeasurementRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { healthXpRewards } from '@/modules/health/healthXp';
import type { WorkoutExercise } from '@/modules/health/types';
import type { WorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import { createWorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import { moduleXpRewards } from '@/modules/xpRewards';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

const DAY = 86_400_000;
const HOUR = 3_600_000;

let harness: RepositoryHarness;
let events: EventRepository;
let sets: WorkoutSetRepository;
let exercises: WorkoutExercise[];

beforeEach(async () => {
  harness = await createRepositoryHarness();
  events = createEventRepository(harness.deps);
  sets = createWorkoutSetRepository(harness.deps);
  const repo = createWorkoutExerciseRepository(harness.deps);
  exercises = [];
  for (const name of ['Agachamento', 'Supino reto', 'Remada', 'Desenvolvimento']) {
    exercises.push(await repo.create({ name }));
  }
});
afterEach(() => harness.close());

function event(day: number, moduleKind: ModuleKind): Promise<AgendaEvent> {
  const startAt = (harness.clock.now() + day * DAY) as EpochMs;
  return events.create({ ...moduleKind, title: 'x', startAt, endAt: (startAt + HOUR) as EpochMs });
}

const workout = (day: number) => event(day, { moduleType: 'health', kind: 'workout' });

async function logSet(target: AgendaEvent, index: number, weightKg: number, reps = 10) {
  const exercise = exercises[index];
  if (exercise === undefined) throw new Error(`no exercise ${index}`);
  await sets.add({ eventId: target.id, exerciseId: exercise.id, weightKg, reps, rir: null });
}

const amounts = async (target: AgendaEvent) =>
  (await healthXpRewards(harness.deps, target)).map((award) => [award.sourceType, award.amount]);

it('treino sem séries não dá Força (só a Disciplina do núcleo)', async () => {
  expect(await amounts(await workout(0))).toEqual([]);
});

it('primeiro treino com séries: +20, sem recorde (não há com o que comparar)', async () => {
  const today = await workout(0);
  await logSet(today, 0, 60);
  expect(await amounts(today)).toEqual([['workout_completed', 20]]);
});

it('recorde (↑ Carga ou ↑ Volume) vale +5 por exercício', async () => {
  const before = await workout(0);
  await logSet(before, 0, 60);
  await logSet(before, 1, 40);
  const today = await workout(2);
  await logSet(today, 0, 62.5); // ↑ Carga
  await logSet(today, 1, 40); // igual: sem selo
  expect(await amounts(today)).toEqual([
    ['workout_completed', 20],
    ['workout_overload', 5],
  ]);
});

it('recordes somam no máximo +15 por treino', async () => {
  const before = await workout(0);
  const today = await workout(2);
  for (let index = 0; index < 4; index += 1) {
    await logSet(before, index, 40);
    await logSet(today, index, 40, 12); // ↑ Volume nos quatro
  }
  expect(await amounts(today)).toEqual([
    ['workout_completed', 20],
    ['workout_overload', 15],
  ]);
});

it('compara com o treino anterior ao evento, não com um posterior', async () => {
  const today = await workout(0);
  await logSet(today, 0, 60);
  const later = await workout(3);
  await logSet(later, 0, 50);
  expect(await amounts(today)).toEqual([['workout_completed', 20]]);
});

it('medidas corporais: +10 com alguma medida, nada sem medidas', async () => {
  const check = await event(0, { moduleType: 'health', kind: 'body_check' });
  expect(await amounts(check)).toEqual([]);
  await createBodyMeasurementRepository(harness.deps).set(check.id, 'weight_kg', 80);
  expect(await amounts(check)).toEqual([['body_check_completed', 10]]);
});

it('moduleXpRewards: evento Geral não tem extra', async () => {
  const general = await event(0, { moduleType: 'general', kind: 'generic' });
  expect(await moduleXpRewards(harness.deps, general)).toEqual([]);
});
