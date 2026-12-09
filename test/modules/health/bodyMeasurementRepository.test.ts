import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';
import type { BodyMeasurementRepository } from '@/modules/health/bodyMeasurementRepository';
import {
  BODY_MEASUREMENT_COLUMN_NAMES,
  bodyEventsWithData,
  createBodyMeasurementRepository,
} from '@/modules/health/bodyMeasurementRepository';
import { seriesModuleHooks } from '@/modules/seriesHooks';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const BODY_CHECK: ModuleKind = { moduleType: 'health', kind: 'body_check' };

let harness: RepositoryHarness;
let events: EventRepository;
let measurements: BodyMeasurementRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  events = createEventRepository(harness.deps);
  measurements = createBodyMeasurementRepository(harness.deps);
});
afterEach(() => harness.close());

/** Acompanhamento que começa `daysFromNow` dias depois do relógio de teste. */
function checkIn(daysFromNow: number, moduleKind: ModuleKind = BODY_CHECK): Promise<AgendaEvent> {
  const startAt = (harness.clock.now() + daysFromNow * DAY) as EpochMs;
  return events.create({
    ...moduleKind,
    title: `Medidas ${daysFromNow}`,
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

it('BODY_MEASUREMENT_COLUMN_NAMES corresponde às colunas do schema', async () => {
  const columns = await harness.handle.db.getAll<{ name: string }>(
    'PRAGMA table_info(body_measurements)',
  );
  expect([...BODY_MEASUREMENT_COLUMN_NAMES].sort()).toEqual(columns.map((c) => c.name).sort());
});

describe('set', () => {
  it('grava com a data do início do evento', async () => {
    const event = await checkIn(-1);
    const saved = await measurements.set(event.id, 'waist_cm', 82.5);
    expect(saved).toMatchObject({
      eventId: event.id,
      metric: 'waist_cm',
      value: 82.5,
      measuredAt: event.startAt,
      deletedAt: null,
    });
  });

  it('gravar de novo troca o valor (uma medida de cada tipo por evento)', async () => {
    const event = await checkIn(0);
    const first = await measurements.set(event.id, 'waist_cm', 82.5);
    harness.clock.advance(60_000);
    const second = await measurements.set(event.id, 'waist_cm', 82);
    expect(second).toMatchObject({ id: first.id, value: 82, createdAt: first.createdAt });
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
    expect(await measurements.listForEvent(event.id)).toHaveLength(1);
  });

  it('valor inválido', async () => {
    const event = await checkIn(0);
    expect(await validationFields(measurements.set(event.id, 'waist_cm', 5))).toEqual(['value']);
    expect(await validationFields(measurements.set(event.id, 'weight_kg', 72.55))).toEqual([
      'value',
    ]);
  });

  it('só em acompanhamento corporal vivo', async () => {
    const workout = await checkIn(0, { moduleType: 'health', kind: 'workout' });
    expect(await validationFields(measurements.set(workout.id, 'waist_cm', 82))).toEqual([
      'eventId',
    ]);
    const deleted = await checkIn(0);
    await events.softDelete(deleted.id);
    expect(await validationFields(measurements.set(deleted.id, 'waist_cm', 82))).toEqual([
      'eventId',
    ]);
  });
});

it('clear apaga a medida; dá para gravar de novo depois', async () => {
  const event = await checkIn(0);
  await measurements.set(event.id, 'waist_cm', 82);
  expect(await measurements.clear(event.id, 'waist_cm')).toBe(true);
  expect(await measurements.clear(event.id, 'waist_cm')).toBe(false);
  expect(await measurements.listForEvent(event.id)).toEqual([]);
  await measurements.set(event.id, 'waist_cm', 81);
  expect((await measurements.listForEvent(event.id)).map((m) => m.value)).toEqual([81]);
});

it('listForEvent: na ordem do catálogo; medida desconhecida não aparece', async () => {
  const event = await checkIn(0);
  await measurements.set(event.id, 'calf_cm', 38);
  await measurements.set(event.id, 'weight_kg', 72.5);
  await measurements.set(event.id, 'waist_cm', 82);
  await harness.handle.db.run(
    `INSERT INTO body_measurements (id, event_id, metric, value, measured_at, created_at, updated_at)
     VALUES ('future', ?, 'neck_cm', 38, 0, 0, 0)`,
    [event.id],
  );
  expect((await measurements.listForEvent(event.id)).map((m) => m.metric)).toEqual([
    'weight_kg',
    'waist_cm',
    'calf_cm',
  ]);
});

describe('history', () => {
  it('as de antes, por medida, da mais antiga à mais nova; ignora o próprio, os depois e os excluídos', async () => {
    const old = await checkIn(-60);
    const last = await checkIn(-30);
    const deletedEvent = await checkIn(-10);
    const current = await checkIn(0);
    const later = await checkIn(30);
    await measurements.set(old.id, 'waist_cm', 85);
    await measurements.set(old.id, 'weight_kg', 75);
    await measurements.set(last.id, 'waist_cm', 83);
    await measurements.set(last.id, 'hip_cm', 99);
    await measurements.clear(last.id, 'hip_cm');
    await measurements.set(deletedEvent.id, 'waist_cm', 70);
    await events.softDelete(deletedEvent.id);
    await measurements.set(current.id, 'waist_cm', 82);
    await measurements.set(later.id, 'weight_kg', 71);

    const history = await measurements.history(current, 4);
    expect(Object.fromEntries(history)).toEqual({
      waist_cm: [
        { value: 85, at: old.startAt },
        { value: 83, at: last.startAt },
      ],
      weight_kg: [{ value: 75, at: old.startAt }],
    });
  });

  it('só as `limit` mais recentes', async () => {
    const current = await checkIn(0);
    for (const [days, value] of [
      [-120, 86],
      [-90, 85],
      [-60, 84],
      [-30, 83],
    ] as const) {
      await measurements.set((await checkIn(days)).id, 'waist_cm', value);
    }
    const waist = (await measurements.history(current, 2)).get('waist_cm');
    expect(waist?.map((point) => point.value)).toEqual([84, 83]);
  });

  it('usa o início atual do evento (evento remarcado depois de medir)', async () => {
    const moved = await checkIn(-30);
    const current = await checkIn(0);
    await measurements.set(moved.id, 'waist_cm', 83);
    await events.update(moved.id, {
      startAt: (current.startAt + DAY) as EpochMs,
      endAt: (current.startAt + DAY + HOUR) as EpochMs,
    });
    expect((await measurements.history(current, 4)).size).toBe(0);
  });
});

it('acompanhamentos com medidas contam como "com dados" nas séries', async () => {
  const withData = await checkIn(0);
  const cleared = await checkIn(1);
  const empty = await checkIn(2);
  await measurements.set(withData.id, 'waist_cm', 82);
  await measurements.set(cleared.id, 'waist_cm', 82);
  await measurements.clear(cleared.id, 'waist_cm');
  const ids = [withData.id, cleared.id, empty.id];
  expect(await bodyEventsWithData(harness.handle.db, ids)).toEqual(new Set([withData.id]));
  expect(await seriesModuleHooks.hasData(harness.handle.db, ids)).toEqual(new Set([withData.id]));
});
