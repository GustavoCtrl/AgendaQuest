import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';
import type { ExerciseHistoryRepository } from '@/modules/health/exerciseHistoryRepository';
import { createExerciseHistoryRepository } from '@/modules/health/exerciseHistoryRepository';
import type { WorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { summarizeSession } from '@/modules/health/overload';
import type { WorkoutExercise } from '@/modules/health/types';
import type { WorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import { createWorkoutSetRepository } from '@/modules/health/workoutSetRepository';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

const DAY = 86_400_000;
const HOUR = 3_600_000;

let harness: RepositoryHarness;
let events: EventRepository;
let exercises: WorkoutExerciseRepository;
let sets: WorkoutSetRepository;
let history: ExerciseHistoryRepository;
let bench: WorkoutExercise;
let squat: WorkoutExercise;
let start: EpochMs;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  events = createEventRepository(harness.deps);
  exercises = createWorkoutExerciseRepository(harness.deps);
  sets = createWorkoutSetRepository(harness.deps);
  history = createExerciseHistoryRepository(harness.deps);
  bench = await exercises.create({ name: 'Supino reto' });
  squat = await exercises.create({ name: 'Agachamento' });
  start = harness.clock.now();
});
afterEach(() => harness.close());

/** Treino `daysFromStart` dias depois do início do teste. */
function workout(daysFromStart: number): Promise<AgendaEvent> {
  const startAt = (start + daysFromStart * DAY) as EpochMs;
  return events.create({
    moduleType: 'health',
    kind: 'workout',
    title: `Treino ${daysFromStart}`,
    notes: null,
    startAt,
    endAt: (startAt + HOUR) as EpochMs,
  });
}

/** Registra as séries agora (o relógio anda um minuto por série). */
async function log(
  event: AgendaEvent,
  exercise: WorkoutExercise,
  ...values: [weightKg: number, reps: number][]
): Promise<void> {
  for (const [weightKg, reps] of values) {
    harness.clock.advance(60_000);
    await sets.add({ eventId: event.id, exerciseId: exercise.id, weightKg, reps, rir: null });
  }
}

const window = (fromDay: number, toDay: number) => ({
  start: (start + fromDay * DAY) as EpochMs,
  end: (start + toDay * DAY) as EpochMs,
});

describe('sessionsPage', () => {
  it('da mais recente para a mais antiga, com melhor série, volume e selo', async () => {
    const first = await workout(0);
    await log(first, bench, [60, 10], [60, 8]);
    const second = await workout(7);
    await log(second, bench, [60, 10], [60, 10]);
    const third = await workout(14);
    await log(third, bench, [65, 6]);

    const page = await history.sessionsPage(bench.id);
    expect(page.next).toBeNull();
    expect(
      page.sessions.map((entry) => [entry.eventId, entry.top, entry.volumeKg, entry.badge]),
    ).toEqual([
      [third.id, { weightKg: 65, reps: 6 }, 390, 'load'],
      [second.id, { weightKg: 60, reps: 10 }, 1200, 'volume'],
      [first.id, { weightKg: 60, reps: 10 }, 1080, null],
    ]);
  });

  it('pagina pelo cursor sem pular nem repetir; o selo da última da página vê a próxima', async () => {
    const created: AgendaEvent[] = [];
    for (let index = 0; index < 5; index += 1) {
      const event = await workout(index * 3);
      await log(event, bench, [50 + index, 5]);
      created.push(event);
    }
    // Dois treinos no mesmo horário: o desempate é o id.
    const twin = await workout(12);
    await log(twin, bench, [40, 5]);

    const paged = [];
    let page = await history.sessionsPage(bench.id, { limit: 2 });
    for (;;) {
      paged.push(...page.sessions);
      if (page.next === null) break;
      page = await history.sessionsPage(bench.id, { limit: 2, after: page.next });
    }
    const whole = await history.sessionsPage(bench.id, { limit: 10 });

    // Página a página dá exatamente o mesmo que tudo de uma vez, selos inclusive.
    expect(paged).toEqual(whole.sessions);
    expect(new Set(paged.map((entry) => entry.eventId)).size).toBe(6);
    const twins = paged.filter((entry) => entry.startAt === twin.startAt);
    expect(twins).toHaveLength(2);
    expect((twins[0]?.eventId ?? '') > (twins[1]?.eventId ?? '')).toBe(true);
    expect(paged.at(-1)).toMatchObject({ eventId: created[0]?.id, badge: null });
    expect(paged[0]?.badge).toBeNull(); // 40 kg depois de 54 kg: não superou
  });

  it('ignora séries excluídas, treinos excluídos e outros exercícios', async () => {
    const kept = await workout(0);
    await log(kept, bench, [60, 10]);
    await log(kept, squat, [100, 5]);
    const deletedEvent = await workout(2);
    await log(deletedEvent, bench, [90, 5]);
    await events.softDelete(deletedEvent.id);
    const onlyDeletedSet = await workout(4);
    await log(onlyDeletedSet, bench, [95, 5]);
    const [set] = await sets.listForEvent(onlyDeletedSet.id);
    if (set === undefined) throw new Error('missing set');
    await sets.softDelete(set.id);

    const page = await history.sessionsPage(bench.id);
    expect(page.sessions.map((entry) => entry.eventId)).toEqual([kept.id]);
    expect(page.sessions[0]?.setCount).toBe(1);
  });

  it('o resumo do banco é a mesma conta de summarizeSession sobre as séries cruas', async () => {
    const values: [number, number][][] = [
      [
        [60, 10],
        [70, 6],
        [70, 8],
        [65, 12],
      ], // empate na carga: vale a com mais repetições
      [
        [0, 12],
        [0, 15],
      ],
      [
        [22.5, 10],
        [32.75, 4],
        [32.75, 4],
      ],
    ];
    for (const [index, sessionValues] of values.entries()) {
      const event = await workout(index);
      await log(event, bench, ...sessionValues);
      await log(event, squat, [200, 20]); // outro exercício não entra
    }
    const page = await history.sessionsPage(bench.id);
    for (const entry of page.sessions) {
      const raw = (await sets.listForEvent(entry.eventId)).filter(
        (set) => set.exerciseId === bench.id,
      );
      const { badge: _badge, ...fromDb } = entry;
      expect(fromDb).toEqual(
        summarizeSession({ eventId: entry.eventId, startAt: entry.startAt, sets: raw }),
      );
    }
    const inWindow = await history.sessionsInWindow(bench.id, window(0, 10));
    expect(inWindow).toEqual(
      [...page.sessions].reverse().map(({ badge: _badge, ...summary }) => summary),
    );
  });

  it('exercício nunca feito → página vazia', async () => {
    expect(await history.sessionsPage(bench.id)).toEqual({ sessions: [], next: null });
  });
});

it('sessionsInWindow: só as sessões que começam na janela, da mais antiga para a mais recente', async () => {
  const before = await workout(0);
  await log(before, bench, [50, 5]);
  const a = await workout(10);
  await log(a, bench, [60, 5], [62.5, 3]);
  const b = await workout(20);
  await log(b, bench, [65, 5]);
  await log(b, squat, [120, 5]);
  const after = await workout(30);
  await log(after, bench, [70, 5]);

  const inside = await history.sessionsInWindow(bench.id, window(10, 30));
  expect(
    inside.map((session) => [session.eventId, session.top.weightKg, session.setCount]),
  ).toEqual([
    [a.id, 62.5, 2],
    [b.id, 65, 1],
  ]);
});

describe('personalRecord', () => {
  it('a série mais pesada; no empate, mais repetições; depois, a primeira vez', async () => {
    const first = await workout(0);
    await log(first, bench, [80, 6], [70, 10]);
    const second = await workout(7);
    await log(second, bench, [80, 6]);
    const third = await workout(14);
    await log(third, bench, [80, 5], [75, 10]);

    expect(await history.personalRecord(bench.id)).toEqual({
      weightKg: 80,
      reps: 6,
      unit: 'kg',
      eventId: first.id,
      startAt: first.startAt,
    });
  });

  it('só peso corporal → recorde em repetições', async () => {
    const event = await workout(0);
    await log(event, bench, [0, 12], [0, 15]);
    expect(await history.personalRecord(bench.id)).toMatchObject({ reps: 15, unit: 'reps' });
  });

  it('ignora treinos excluídos; nunca feito → null', async () => {
    expect(await history.personalRecord(bench.id)).toBeNull();
    const deleted = await workout(0);
    await log(deleted, bench, [100, 5]);
    await events.softDelete(deleted.id);
    const kept = await workout(1);
    await log(kept, bench, [60, 5]);
    expect(await history.personalRecord(bench.id)).toMatchObject({ weightKg: 60 });
  });
});

describe('overview', () => {
  it('treinados mais recentemente primeiro; nunca treinados no fim, em ordem alfabética', async () => {
    const curl = await exercises.create({ name: 'Rosca direta' });
    await exercises.create({ name: 'Barra fixa' });
    const removed = await exercises.create({ name: 'Remada' });
    await exercises.softDelete(removed.id);

    const old = await workout(0);
    await log(old, squat, [100, 5]);
    const recent = await workout(5);
    await log(recent, curl, [15, 10]);

    const overview = await history.overview(window(0, 7));
    expect(overview.map((item) => [item.exercise.name, item.lastStartAt])).toEqual([
      ['Rosca direta', recent.startAt],
      ['Agachamento', old.startAt],
      ['Barra fixa', null],
      ['Supino reto', null],
    ]);
  });

  it('variação só com as sessões da janela', async () => {
    const outside = await workout(0);
    await log(outside, bench, [40, 10]);
    const first = await workout(10);
    await log(first, bench, [60, 8], [60, 8]);
    await log(first, squat, [100, 5]);
    const last = await workout(20);
    await log(last, bench, [75, 6]);

    const overview = await history.overview(window(10, 30));
    const byName = new Map(overview.map((item) => [item.exercise.name, item]));
    expect(byName.get('Supino reto')?.change).toEqual({ unit: 'kg', from: 60, to: 75, delta: 15 });
    expect(byName.get('Agachamento')?.change).toBeNull();
  });

  it('uma sessão só na janela → sem variação; peso corporal compara repetições', async () => {
    const pushups = await exercises.create({ name: 'Flexão' });
    const single = await workout(10);
    await log(single, bench, [60, 8]);
    const first = await workout(12);
    await log(first, pushups, [0, 12], [0, 15]);
    const last = await workout(20);
    await log(last, pushups, [0, 20]);

    const byName = new Map(
      (await history.overview(window(10, 30))).map((item) => [item.exercise.name, item]),
    );
    expect(byName.get('Supino reto')?.change).toBeNull();
    expect(byName.get('Flexão')?.change).toEqual({ unit: 'reps', from: 15, to: 20, delta: 5 });
  });

  it('dentro da janela, último treino é o de início mais recente, mesmo registrado antes', async () => {
    const newer = await workout(5);
    await log(newer, bench, [60, 5]);
    const older = await workout(2);
    await log(older, bench, [55, 5]); // registrado depois, num treino anterior

    const overview = await history.overview(window(0, 7));
    expect(overview.find((item) => item.exercise.id === bench.id)).toMatchObject({
      lastStartAt: newer.startAt,
      change: { from: 55, to: 60 },
    });
  });

  it('último treino ignora treinos excluídos', async () => {
    const kept = await workout(0);
    await log(kept, bench, [60, 5]);
    const deleted = await workout(3);
    await log(deleted, bench, [60, 5]);
    await events.softDelete(deleted.id);

    const overview = await history.overview(window(0, 7));
    expect(overview.find((item) => item.exercise.id === bench.id)?.lastStartAt).toBe(kept.startAt);
  });
});
