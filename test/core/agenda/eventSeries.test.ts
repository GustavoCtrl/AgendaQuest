import { addDays } from '@/core/agenda/calendar';
import type { EventRepository, NewEventInput } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventSeriesService } from '@/core/agenda/eventSeries';
import { createEventSeriesService, EVENT_SERIES_COLUMN_NAMES } from '@/core/agenda/eventSeries';
import type { RecurrenceRule } from '@/core/agenda/recurrence';
import { MATERIALIZE_AHEAD_DAYS } from '@/core/agenda/recurrence';
import type { AgendaEvent } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let harness: RepositoryHarness;
let series: EventSeriesService;
let events: EventRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  // Relógio do harness: domingo, 6/12/2026, 09:00 em São Paulo.
  series = createEventSeriesService({ ...harness.deps, db: harness.handle.db });
  events = createEventRepository(harness.deps);
});
afterEach(() => harness.close());

/** Instante local (mês 1–12). */
function local(year: number, month: number, day: number, hour = 0, minute = 0): EpochMs {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

function input(startAt: EpochMs, title = 'Treino A'): NewEventInput {
  return {
    moduleType: 'health',
    kind: 'workout',
    title,
    notes: '  ',
    startAt,
    endAt: startAt + HOUR,
  };
}

const MON_WED: RecurrenceRule = { frequency: 'weekly', weekdays: [1, 3], end: { kind: 'never' } };

async function seriesEvents(): Promise<AgendaEvent[]> {
  return events.listInWindow({ start: 0, end: local(2030, 1, 1) });
}

async function countRows(table: 'events' | 'event_series'): Promise<number> {
  const row = await harness.handle.db.getFirst<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
  return row?.n ?? 0;
}

it('EVENT_SERIES_COLUMN_NAMES corresponde às colunas de event_series no schema', async () => {
  const columns = await harness.handle.db.getAll<{ name: string }>(
    'PRAGMA table_info(event_series)',
  );
  expect(columns.map((column) => column.name)).toEqual([...EVENT_SERIES_COLUMN_NAMES]);
});

describe('create', () => {
  it('cria a série e as repetições até 8 semanas à frente, ligadas à série', async () => {
    const first = await series.create(input(local(2026, 12, 7, 18)), MON_WED);
    const all = await seriesEvents();

    // Começa amanhã (segunda 7/12): vai até o fim de 1/2/2027 (primeiro dia + 56 dias),
    // 8 semanas × 2 dias + a segunda 1/2.
    expect(all).toHaveLength(17);
    expect(all[0]).toEqual(first);
    expect(first).toMatchObject({
      moduleType: 'health',
      kind: 'workout',
      title: 'Treino A',
      notes: null,
      status: 'scheduled',
      startAt: local(2026, 12, 7, 18),
      endAt: local(2026, 12, 7, 19),
      occurrence: { occurrenceStart: local(2026, 12, 7, 18), exception: false },
    });
    expect(all.map((event) => new Date(event.startAt).getDay())).toEqual(
      Array.from({ length: 17 }, (_, i) => (i % 2 === 0 ? 1 : 3)),
    );
    expect(new Set(all.map((event) => event.occurrence?.seriesId)).size).toBe(1);
    const horizon = addDays(local(2026, 12, 7), MATERIALIZE_AHEAD_DAYS + 1);
    expect(all.at(-1)!.startAt).toBeLessThan(horizon);

    const stored = await series.getById(first.occurrence!.seriesId);
    expect(stored).toMatchObject({
      firstStartAt: local(2026, 12, 7, 18),
      durationMs: HOUR,
      rule: MON_WED,
      materializedUntil: horizon,
    });
  });

  it('início fora da regra: devolve a primeira repetição de verdade', async () => {
    // Terça 8/12 com regra "só segunda": primeira repetição é 14/12.
    const first = await series.create(input(local(2026, 12, 8, 7)), {
      ...MON_WED,
      weekdays: [1],
    });
    expect(first.startAt).toBe(local(2026, 12, 14, 7));
  });

  it('Depois de N vezes: cria só N, mesmo com o horizonte mais longe', async () => {
    await series.create(input(local(2026, 12, 7, 7)), {
      frequency: 'daily',
      weekdays: [],
      end: { kind: 'count', count: 3 },
    });
    expect((await seriesEvents()).map((event) => event.startAt)).toEqual([
      local(2026, 12, 7, 7),
      local(2026, 12, 8, 7),
      local(2026, 12, 9, 7),
    ]);
  });

  it('série que começa daqui a meses: cria 8 semanas a partir do primeiro início', async () => {
    await series.create(input(local(2027, 6, 1, 7)), {
      frequency: 'monthly',
      weekdays: [],
      end: { kind: 'never' },
    });
    expect((await seriesEvents()).map((event) => event.startAt)).toEqual([
      local(2027, 6, 1, 7),
      local(2027, 7, 1, 7),
    ]);
  });

  it('regra ou evento inválido: ValidationError e nada gravado', async () => {
    const error = await rejectionOf(
      series.create(input(local(2026, 12, 7, 7), '  '), { ...MON_WED, weekdays: [] }),
    );
    if (!isAppError(error, 'validation')) throw error;
    expect(error.issues.map((issue) => issue.field)).toEqual(['title', 'recurrenceWeekdays']);
    expect(await countRows('event_series')).toBe(0);
    expect(await countRows('events')).toBe(0);
  });
});

describe('materializeUntil', () => {
  it('com o passar dos dias completa o horizonte; repetir não duplica', async () => {
    await series.create(input(local(2026, 12, 7, 7)), {
      frequency: 'daily',
      weekdays: [],
      end: { kind: 'never' },
    });
    const before = (await seriesEvents()).length;

    // Criada até o fim de 1/2 (7/12 + 56 dias). Uma semana depois (13/12), o horizonte vai ao fim
    // de 7/2: 2/2 a 7/2 = 6 dias novos.
    harness.clock.advance(7 * DAY);
    expect(await series.materializeUntil()).toBe(6);
    expect(await series.materializeUntil()).toBe(0);
    expect(await seriesEvents()).toHaveLength(before + 6);
  });

  it('janela da agenda além do horizonte: cria até o fim da janela', async () => {
    await series.create(input(local(2026, 12, 7, 7)), {
      frequency: 'monthly',
      weekdays: [],
      end: { kind: 'never' },
    });
    await series.materializeUntil(local(2027, 6, 1));
    expect((await seriesEvents()).map((event) => new Date(event.startAt).getMonth() + 1)).toEqual([
      12, 1, 2, 3, 4, 5,
    ]);
  });

  it('repetição excluída ou movida não é recriada', async () => {
    const first = await series.create(input(local(2026, 12, 7, 7)), {
      frequency: 'daily',
      weekdays: [],
      end: { kind: 'never' },
    });
    const all = await seriesEvents();
    await events.softDelete(all[1]!.id);
    await events.update(all[2]!.id, {
      startAt: local(2026, 12, 9, 10),
      endAt: local(2026, 12, 9, 11),
    });
    // Força recalcular tudo desde o início da série.
    await harness.handle.db.run('UPDATE event_series SET materialized_until = ? WHERE id = ?', [
      first.startAt,
      first.occurrence!.seriesId,
    ]);

    expect(await series.materializeUntil()).toBe(0);
    expect(await seriesEvents()).toHaveLength(all.length - 1);
  });

  it('série excluída não ganha repetições novas', async () => {
    const first = await series.create(input(local(2026, 12, 7, 7)), {
      frequency: 'daily',
      weekdays: [],
      end: { kind: 'never' },
    });
    await harness.handle.db.run('UPDATE event_series SET deleted_at = 1 WHERE id = ?', [
      first.occurrence!.seriesId,
    ]);
    harness.clock.advance(30 * DAY);
    expect(await series.materializeUntil()).toBe(0);
  });

  it('sem séries: não faz nada', async () => {
    expect(await series.materializeUntil()).toBe(0);
  });
});
