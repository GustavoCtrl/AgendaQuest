import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';
import type { WorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import type { WorkoutExercise, WorkoutSetId } from '@/modules/health/types';
import type { WorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import {
  createWorkoutSetRepository,
  WORKOUT_SET_COLUMN_NAMES,
} from '@/modules/health/workoutSetRepository';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const WORKOUT: ModuleKind = { moduleType: 'health', kind: 'workout' };

let harness: RepositoryHarness;
let events: EventRepository;
let exercises: WorkoutExerciseRepository;
let sets: WorkoutSetRepository;
let squat: WorkoutExercise;
let bench: WorkoutExercise;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  events = createEventRepository(harness.deps);
  exercises = createWorkoutExerciseRepository(harness.deps);
  sets = createWorkoutSetRepository(harness.deps);
  squat = await exercises.create({ name: 'Agachamento' });
  bench = await exercises.create({ name: 'Supino reto' });
});
afterEach(() => harness.close());

/** Treino que começa `daysFromNow` dias depois do relógio de teste. */
function workout(daysFromNow: number, moduleKind: ModuleKind = WORKOUT): Promise<AgendaEvent> {
  const startAt = (harness.clock.now() + daysFromNow * DAY) as EpochMs;
  return events.create({
    ...moduleKind,
    title: `Treino ${daysFromNow}`,
    notes: null,
    startAt,
    endAt: (startAt + HOUR) as EpochMs,
  });
}

async function validationFields(promise: Promise<unknown>): Promise<string[]> {
  const error = await rejectionOf(promise);
  if (!isAppError(error, 'validation')) throw error;
  return error.issues.map((issue) => issue.field);
}

it('WORKOUT_SET_COLUMN_NAMES corresponde às colunas de workout_sets no schema', async () => {
  const columns = await harness.handle.db.getAll<{ name: string }>(
    'PRAGMA table_info(workout_sets)',
  );
  expect([...WORKOUT_SET_COLUMN_NAMES].sort()).toEqual(columns.map((c) => c.name).sort());
});

describe('add', () => {
  it('numera as séries por exercício dentro do treino e grava o horário do registro', async () => {
    const event = await workout(0);
    harness.clock.advance(60_000);
    const first = await sets.add({
      eventId: event.id,
      exerciseId: squat.id,
      weightKg: 60,
      reps: 10,
      rir: 2,
    });
    expect(first).toMatchObject({
      eventId: event.id,
      exerciseId: squat.id,
      setIndex: 1,
      weightKg: 60,
      reps: 10,
      rir: 2,
      note: null,
      performedAt: harness.clock.now(),
      deletedAt: null,
    });

    harness.clock.advance(60_000);
    const second = await sets.add({
      eventId: event.id,
      exerciseId: squat.id,
      weightKg: 62.5,
      reps: 8,
      rir: null,
    });
    harness.clock.advance(60_000);
    const otherExercise = await sets.add({
      eventId: event.id,
      exerciseId: bench.id,
      weightKg: 40,
      reps: 10,
      rir: null,
    });

    expect(second.setIndex).toBe(2);
    expect(otherExercise.setIndex).toBe(1);
    expect(await sets.listForEvent(event.id)).toEqual([first, second, otherExercise]);
  });

  it('aceita peso corporal (0 kg)', async () => {
    const event = await workout(0);
    await expect(
      sets.add({ eventId: event.id, exerciseId: squat.id, weightKg: 0, reps: 15, rir: null }),
    ).resolves.toMatchObject({ weightKg: 0 });
  });

  it('rejeita valores inválidos sem gravar nada', async () => {
    const event = await workout(0);
    expect(
      await validationFields(
        sets.add({ eventId: event.id, exerciseId: squat.id, weightKg: -1, reps: 0, rir: 11 }),
      ),
    ).toEqual(['weightKg', 'reps', 'rir']);
    expect(await sets.listForEvent(event.id)).toEqual([]);
  });

  it('só registra em treino vivo', async () => {
    const general = await workout(0, { moduleType: 'general', kind: 'generic' });
    const deleted = await workout(1);
    await events.softDelete(deleted.id);
    for (const event of [general, deleted]) {
      expect(
        await validationFields(
          sets.add({ eventId: event.id, exerciseId: squat.id, weightKg: 60, reps: 10, rir: null }),
        ),
      ).toEqual(['eventId']);
    }
  });

  it('não registra exercício excluído', async () => {
    const event = await workout(0);
    await exercises.softDelete(squat.id);
    expect(
      await validationFields(
        sets.add({ eventId: event.id, exerciseId: squat.id, weightKg: 60, reps: 10, rir: null }),
      ),
    ).toEqual(['exerciseId']);
  });
});

describe('softDelete', () => {
  it('tira a série da lista; a próxima continua depois da maior viva', async () => {
    const event = await workout(0);
    const input = { eventId: event.id, exerciseId: squat.id, weightKg: 60, reps: 10, rir: null };
    const first = await sets.add(input);
    const second = await sets.add(input);

    expect(await sets.softDelete(second.id)).toBe(true);
    expect(await sets.softDelete(second.id)).toBe(false);
    expect(await sets.listForEvent(event.id)).toEqual([first]);
    expect((await sets.add(input)).setIndex).toBe(2);
  });

  it('id inexistente → false', async () => {
    expect(await sets.softDelete('0190a000-0000-7000-8000-000000000000' as WorkoutSetId)).toBe(
      false,
    );
  });
});

describe('lastSession', () => {
  async function log(event: AgendaEvent, weights: number[], exerciseId = squat.id) {
    for (const weightKg of weights) {
      await sets.add({ eventId: event.id, exerciseId, weightKg, reps: 10, rir: null });
    }
  }

  it('primeira vez → null', async () => {
    const today = await workout(0);
    await log(today, [60]);
    expect(await sets.lastSession(squat.id, today)).toBeNull();
  });

  it('pega o treino anterior com o exercício, com as séries em ordem', async () => {
    const older = await workout(-7);
    const previous = await workout(-3);
    const withoutSquat = await workout(-1);
    const today = await workout(0);
    await log(older, [50]);
    await log(previous, [55, 57.5, 60]);
    await log(withoutSquat, [40], bench.id);
    await log(today, [62.5]);

    const last = await sets.lastSession(squat.id, today);
    expect(last).toMatchObject({ eventId: previous.id, eventStartAt: previous.startAt });
    expect(last?.sets.map((set) => [set.setIndex, set.weightKg])).toEqual([
      [1, 55],
      [2, 57.5],
      [3, 60],
    ]);
  });

  it('abrindo um treino antigo, a última sessão é a de antes dele (não a de hoje)', async () => {
    const older = await workout(-7);
    const middle = await workout(-3);
    const today = await workout(0);
    await log(older, [50]);
    await log(middle, [55]);
    await log(today, [60]);

    expect((await sets.lastSession(squat.id, middle))?.eventId).toBe(older.id);
  });

  it('ignora treinos excluídos e séries excluídas', async () => {
    const older = await workout(-7);
    const deletedEvent = await workout(-3);
    const onlyDeletedSets = await workout(-1);
    const today = await workout(0);
    await log(older, [50]);
    await log(deletedEvent, [55]);
    await events.softDelete(deletedEvent.id);
    const lonely = await sets.add({
      eventId: onlyDeletedSets.id,
      exerciseId: squat.id,
      weightKg: 58,
      reps: 10,
      rir: null,
    });
    await sets.softDelete(lonely.id);

    expect((await sets.lastSession(squat.id, today))?.eventId).toBe(older.id);
  });

  it('treinos no mesmo horário: desempata pelo id (o criado antes vem antes)', async () => {
    const first = await workout(0);
    const second = await workout(0);
    await log(first, [50]);
    await log(second, [55]);

    expect((await sets.lastSession(squat.id, second))?.eventId).toBe(first.id);
    expect(await sets.lastSession(squat.id, first)).toBeNull();
  });
});
