import { addDays } from '@/core/agenda/calendar';
import type { EventRepository, NewEventInput } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventSeriesService } from '@/core/agenda/eventSeries';
import { createEventSeriesService, EVENT_SERIES_COLUMN_NAMES } from '@/core/agenda/eventSeries';
import type { RecurrenceRule } from '@/core/agenda/recurrence';
import { MATERIALIZE_AHEAD_DAYS } from '@/core/agenda/recurrence';
import type { AgendaEvent, EventId } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let harness: RepositoryHarness;
let series: EventSeriesService;
/** Repetições que o módulo de mentira diz ter registros. */
let withModuleData: EventId[];
/** Chamadas de occurrencesCreated. */
let created: { seriesId: string; count: number }[];
let events: EventRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  // Relógio do harness: domingo, 6/12/2026, 09:00 em São Paulo.
  withModuleData = [];
  created = [];
  series = createEventSeriesService(
    { ...harness.deps, db: harness.handle.db },
    {
      // Módulos de mentira: registram as repetições criadas e dizem quais "têm dados".
      occurrencesCreated: async (_deps, createdIn, eventIds) => {
        created.push({ seriesId: createdIn.id, count: eventIds.length });
      },
      hasData: async (_executor, eventIds) =>
        new Set(eventIds.filter((id) => withModuleData.includes(id))),
    },
  );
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

  it('a cada 3 meses: guarda o intervalo e cria só nos meses certos', async () => {
    const quarterly: RecurrenceRule = {
      frequency: 'monthly',
      weekdays: [],
      end: { kind: 'count', count: 3 },
      monthInterval: 3,
    };
    const first = await series.create(input(local(2027, 1, 31, 8)), quarterly);
    await series.materializeUntil(local(2028, 1, 1));
    expect(await agendaText()).toEqual([
      '2027-01-31 08 Treino A',
      '2027-04-30 08 Treino A',
      '2027-07-31 08 Treino A',
    ]);
    const seriesId = first.occurrence!.seriesId;
    expect(await seriesRow(seriesId)).toMatchObject({ month_interval: 3, month_day: null });
    expect((await series.getById(seriesId))!.rule).toEqual(quarterly);
  });

  it('todo mês guarda month_interval NULL', async () => {
    const first = await series.create(input(local(2027, 1, 7, 8)), {
      frequency: 'monthly',
      weekdays: [],
      end: { kind: 'never' },
    });
    expect(await seriesRow(first.occurrence!.seriesId)).toMatchObject({ month_interval: null });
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

/** Eventos visíveis como "AAAA-MM-DD HH título", em ordem. */
async function agendaText(): Promise<string[]> {
  return (await seriesEvents()).map((event) => {
    const d = new Date(event.startAt);
    const pad = (x: number) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())} ${event.title}`;
  });
}

async function seriesRow(id: string) {
  return harness.handle.db.getFirst<{
    occurrence_count: number | null;
    until_day: number | null;
    deleted_at: number | null;
    month_day: number | null;
    month_interval: number | null;
  }>(
    'SELECT occurrence_count, until_day, deleted_at, month_day, month_interval FROM event_series WHERE id = ?',
    [id],
  );
}

/** Série seg./qua. às 18h, 3 semanas (6 vezes): 7, 9, 14, 16, 21, 23/12. */
async function sixMonWed(): Promise<AgendaEvent[]> {
  await series.create(input(local(2026, 12, 7, 18)), {
    ...MON_WED,
    end: { kind: 'count', count: 6 },
  });
  return seriesEvents();
}

describe('updateOccurrence: só este', () => {
  it('muda só esta repetição, que vira exceção; a série não muda', async () => {
    const all = await sixMonWed();
    const updated = await series.updateOccurrence(
      all[2]!.id,
      { patch: { title: 'Treino leve' }, rule: null },
      'this',
    );

    expect(updated).toMatchObject({ title: 'Treino leve', occurrence: { exception: true } });
    expect(await agendaText()).toEqual([
      '2026-12-07 18 Treino A',
      '2026-12-09 18 Treino A',
      '2026-12-14 18 Treino leve',
      '2026-12-16 18 Treino A',
      '2026-12-21 18 Treino A',
      '2026-12-23 18 Treino A',
    ]);
    expect(await seriesRow(all[0]!.occurrence!.seriesId)).toMatchObject({ occurrence_count: 6 });
  });

  it('sem mudança de verdade: não vira exceção', async () => {
    const all = await sixMonWed();
    const updated = await series.updateOccurrence(
      all[2]!.id,
      { patch: { title: ' Treino A ' }, rule: null },
      'this',
    );
    expect(updated?.occurrence?.exception).toBe(false);
  });

  it('evento avulso: edição simples', async () => {
    const single = await events.create(input(local(2026, 12, 8, 7)));
    const updated = await series.updateOccurrence(
      single.id,
      { patch: { title: 'Outro' }, rule: null },
      'following',
    );
    expect(updated).toMatchObject({ title: 'Outro', occurrence: null });
  });

  it('evento excluído: null', async () => {
    const all = await sixMonWed();
    await events.softDelete(all[0]!.id);
    expect(
      await series.updateOccurrence(all[0]!.id, { patch: { title: 'X' }, rule: null }, 'this'),
    ).toBeNull();
  });
});

describe('updateOccurrence: este e os próximos', () => {
  it('divide a série: anteriores intactos, deste em diante com as mudanças', async () => {
    const all = await sixMonWed();
    const edited = all[2]!;
    const oldSeriesId = edited.occurrence!.seriesId;
    const updated = await series.updateOccurrence(
      edited.id,
      {
        patch: {
          title: 'Treino B',
          startAt: local(2026, 12, 14, 19),
          endAt: local(2026, 12, 14, 20),
        },
        rule: { ...MON_WED, end: { kind: 'count', count: 4 } },
      },
      'following',
    );

    // Mesmo evento (o que estiver ligado a ele continua), agora primeiro da série nova.
    expect(updated).toMatchObject({ id: edited.id, title: 'Treino B' });
    expect(updated!.occurrence).toEqual({
      seriesId: expect.not.stringMatching(oldSeriesId),
      occurrenceStart: local(2026, 12, 14, 19),
      exception: false,
    });
    expect(await agendaText()).toEqual([
      '2026-12-07 18 Treino A',
      '2026-12-09 18 Treino A',
      '2026-12-14 19 Treino B',
      '2026-12-16 19 Treino B',
      '2026-12-21 19 Treino B',
      '2026-12-23 19 Treino B',
    ]);
    // A antiga passa a gerar só as 2 anteriores (não volta a criar nada depois).
    expect(await seriesRow(oldSeriesId)).toMatchObject({
      occurrence_count: 2,
      until_day: null,
      deleted_at: null,
    });
    harness.clock.advance(60 * DAY);
    await series.materializeUntil(local(2027, 6, 1));
    expect(await agendaText()).toHaveLength(6);
  });

  it('repetições futuras com dados ficam como estão, presas à nova série no mesmo dia', async () => {
    const all = await sixMonWed();
    const [, , edited, wed16, mon21] = all;
    await events.setStatus(wed16!.id, 'completed');
    withModuleData = [mon21!.id];

    await series.updateOccurrence(
      edited!.id,
      {
        patch: {
          title: 'Treino B',
          startAt: local(2026, 12, 14, 19),
          endAt: local(2026, 12, 14, 20),
        },
        rule: { ...MON_WED, end: { kind: 'count', count: 4 } },
      },
      'following',
    );

    expect(await agendaText()).toEqual([
      '2026-12-07 18 Treino A',
      '2026-12-09 18 Treino A',
      '2026-12-14 19 Treino B',
      '2026-12-16 18 Treino A', // concluído: não mudou e a nova série não criou outro no dia
      '2026-12-21 18 Treino A', // tem registros do módulo
      '2026-12-23 19 Treino B',
    ]);
    const kept = await events.getById(wed16!.id);
    expect(kept).toMatchObject({ status: 'completed', occurrence: { exception: true } });
    expect(kept!.occurrence!.seriesId).toBe(
      (await events.getById(edited!.id))!.occurrence!.seriesId,
    );
  });

  it('"Não repete": este fica avulso, os próximos saem (os com dados ficam, avulsos)', async () => {
    const all = await sixMonWed();
    await series.updateOccurrence(all[3]!.id, { patch: { title: 'Editado' }, rule: null }, 'this');
    const updated = await series.updateOccurrence(
      all[2]!.id,
      { patch: { title: 'Último' }, rule: null },
      'following',
    );
    expect(updated).toMatchObject({ title: 'Último', occurrence: null });
    expect(await agendaText()).toEqual([
      '2026-12-07 18 Treino A',
      '2026-12-09 18 Treino A',
      '2026-12-14 18 Último',
      '2026-12-16 18 Editado',
    ]);
    expect(await events.getById(all[3]!.id)).toMatchObject({ occurrence: null });
  });

  it('a partir da primeira repetição: a série antiga é excluída', async () => {
    const all = await sixMonWed();
    const oldSeriesId = all[0]!.occurrence!.seriesId;
    await series.updateOccurrence(
      all[0]!.id,
      { patch: { title: 'Novo' }, rule: { ...MON_WED, end: { kind: 'count', count: 6 } } },
      'following',
    );
    expect(await series.getById(oldSeriesId)).toBeNull();
    expect((await agendaText()).every((line) => line.endsWith('Novo'))).toBe(true);
    expect(await agendaText()).toHaveLength(6);
  });

  it('regra inválida: ValidationError e nada muda', async () => {
    const all = await sixMonWed();
    const before = await agendaText();
    const error = await rejectionOf(
      series.updateOccurrence(
        all[2]!.id,
        {
          patch: { title: 'X' },
          rule: { frequency: 'weekly', weekdays: [], end: { kind: 'never' } },
        },
        'following',
      ),
    );
    expect(isAppError(error, 'validation')).toBe(true);
    expect(await agendaText()).toEqual(before);
    expect(await seriesRow(all[0]!.occurrence!.seriesId)).toMatchObject({ occurrence_count: 6 });
  });

  it('todo mês do dia 31 continuado em 28 de fev. guarda o dia 31', async () => {
    await series.create(input(local(2027, 1, 31, 8)), {
      frequency: 'monthly',
      weekdays: [],
      end: { kind: 'count', count: 4 },
    });
    const feb = (await seriesEvents())[1]!;
    const updated = await series.updateOccurrence(
      feb.id,
      {
        patch: { title: 'Aluguel' },
        rule: {
          frequency: 'monthly',
          weekdays: [],
          end: { kind: 'count', count: 3 },
          monthDay: 31,
        },
      },
      'following',
    );
    expect(await seriesRow(updated!.occurrence!.seriesId)).toMatchObject({ month_day: 31 });
    // 30/4 fica além das 8 semanas da série nova: a agenda navega até lá.
    await series.materializeUntil(local(2027, 6, 1));
    expect(await agendaText()).toEqual([
      '2027-01-31 08 Treino A',
      '2027-02-28 08 Aluguel',
      '2027-03-31 08 Aluguel',
      '2027-04-30 08 Aluguel',
    ]);
  });
});

describe('deleteOccurrence', () => {
  it('só este: os outros ficam e ele não volta', async () => {
    const all = await sixMonWed();
    expect(await series.deleteOccurrence(all[2]!.id, 'this')).toBe(true);
    harness.clock.advance(60 * DAY);
    await series.materializeUntil(local(2027, 6, 1));
    expect(await agendaText()).toHaveLength(5);
    expect(await events.getById(all[2]!.id)).toBeNull();
  });

  it('este e os próximos: a série termina antes dele; os com dados ficam', async () => {
    const all = await sixMonWed();
    await events.setStatus(all[4]!.id, 'skipped');
    expect(await series.deleteOccurrence(all[2]!.id, 'following')).toBe(true);
    expect(await agendaText()).toEqual([
      '2026-12-07 18 Treino A',
      '2026-12-09 18 Treino A',
      '2026-12-21 18 Treino A',
    ]);
    expect(await seriesRow(all[0]!.occurrence!.seriesId)).toMatchObject({ occurrence_count: 2 });
    // Pulado: fica, mas fora da série (a regra dele acabou).
    expect(await events.getById(all[4]!.id)).toMatchObject({ status: 'skipped', occurrence: null });
  });

  it('a partir da primeira: a série é excluída', async () => {
    const all = await sixMonWed();
    await series.deleteOccurrence(all[0]!.id, 'following');
    expect(await agendaText()).toEqual([]);
    expect(await series.getById(all[0]!.occurrence!.seriesId)).toBeNull();
  });

  it('evento que não existe: false', async () => {
    const all = await sixMonWed();
    await events.softDelete(all[0]!.id);
    expect(await series.deleteOccurrence(all[0]!.id, 'following')).toBe(false);
  });
});

describe('ganchos dos módulos', () => {
  it('occurrencesCreated recebe só as repetições realmente criadas, por série', async () => {
    const first = await series.create(input(local(2026, 12, 7, 18)), {
      ...MON_WED,
      end: { kind: 'count', count: 6 },
    });
    const id = first.occurrence!.seriesId;
    expect(created).toEqual([{ seriesId: id, count: 6 }]);
    // Nada novo para criar: o gancho não é chamado.
    harness.clock.advance(60 * DAY);
    await series.materializeUntil();
    expect(created).toHaveLength(1);
  });

  it('attach roda antes das repetições; erro nele desfaz tudo', async () => {
    const order: string[] = [];
    const service = createEventSeriesService(
      { ...harness.deps, db: harness.handle.db },
      {
        occurrencesCreated: async () => {
          order.push('occurrences');
        },
        hasData: async () => new Set(),
      },
    );
    await service.create(input(local(2026, 12, 7, 18)), MON_WED, async () => {
      order.push('attach');
    });
    expect(order).toEqual(['attach', 'occurrences']);

    await expect(
      service.create(input(local(2026, 12, 8, 18)), MON_WED, async () => {
        throw new Error('tópico sumiu');
      }),
    ).rejects.toThrow('tópico sumiu');
    expect(await countRows('event_series')).toBe(1);
  });

  it('moduleUpdate que muda algo faz de "Só este" uma exceção', async () => {
    const all = await sixMonWed();
    const updated = await series.updateOccurrence(
      all[1]!.id,
      { patch: {}, rule: null, moduleUpdate: async () => true },
      'this',
    );
    expect(updated?.occurrence?.exception).toBe(true);
  });
});
