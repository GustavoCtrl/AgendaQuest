import type { EventRepository, NewEventInput } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, EventId, EventStatus } from '@/core/agenda/types';
import { MAX_EVENT_SPAN_MS } from '@/core/agenda/types';
import type { ValidationIssue } from '@/core/errors';
import { isAppError } from '@/core/errors';
import { isUuidV7, uuidV7Timestamp } from '@/core/ids/uuidv7';

import type { ManualClock } from '../../support/manualClock';
import { createManualClock } from '../../support/manualClock';
import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase } from '../../support/nodeSqlite';
import type { RecordingExecutor } from '../../support/recordingExecutor';
import { recordingExecutor } from '../../support/recordingExecutor';
import { createTestIdGenerator } from '../../support/testIds';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Início do "dia visível" usado nos testes de janela. */
const D0 = Date.UTC(2026, 11, 7);

let handle: TestDatabase;
let clock: ManualClock;
let recorder: RecordingExecutor;
let events: EventRepository;

beforeEach(async () => {
  handle = await openMigratedTestDatabase();
  clock = createManualClock(D0 - DAY);
  recorder = recordingExecutor(handle.db);
  events = createEventRepository({ db: recorder, clock, ids: createTestIdGenerator(clock) });
});

afterEach(() => handle.close());

function generic(overrides: Partial<NewEventInput> = {}): NewEventInput {
  return {
    moduleType: 'general',
    kind: 'generic',
    title: 'Evento',
    startAt: D0 + 9 * HOUR,
    endAt: D0 + 10 * HOUR,
    ...overrides,
  } as NewEventInput;
}

/** Cria um evento com início/fim relativos a D0. */
function at(title: string, start: number, end: number): Promise<AgendaEvent> {
  return events.create(generic({ title, startAt: D0 + start, endAt: D0 + end }));
}

async function validationIssues(action: () => Promise<unknown>): Promise<ValidationIssue[]> {
  try {
    await action();
  } catch (error) {
    if (isAppError(error, 'validation')) return [...error.issues];
    throw error;
  }
  throw new Error('esperava ValidationError');
}

async function countRows(): Promise<number> {
  const row = await handle.db.getFirst<{ n: number }>('SELECT count(*) AS n FROM events');
  return row?.n ?? -1;
}

function updatesIssued(): string[] {
  return recorder.queries
    .filter((q) => q.method === 'run' && q.sql.includes('UPDATE'))
    .map((q) => q.sql);
}

describe('create', () => {
  it('grava e devolve o evento com UUIDv7, horários do relógio e status inicial', async () => {
    const event = await events.create(
      generic({ title: '  Dentista  ', notes: '   ', moduleType: 'general', kind: 'generic' }),
    );

    expect(isUuidV7(event.id)).toBe(true);
    expect(uuidV7Timestamp(event.id)).toBe(clock.now());
    expect(event).toMatchObject({
      title: 'Dentista', // sem espaços nas pontas
      notes: null, // só espaços = sem notas
      status: 'scheduled',
      completedAt: null,
      isDemo: false,
      createdAt: clock.now(),
      updatedAt: clock.now(),
      deletedAt: null,
    });
    expect(await events.getById(event.id)).toEqual(event);
  });

  it('grava isDemo e notas', async () => {
    const event = await events.create(generic({ isDemo: true, notes: ' Levar exames ' }));
    expect(await events.getById(event.id)).toMatchObject({ isDemo: true, notes: 'Levar exames' });
  });

  it('aceita duração de exatamente 7 dias', async () => {
    const event = await events.create(generic({ startAt: D0, endAt: D0 + MAX_EVENT_SPAN_MS }));
    expect(event.endAt - event.startAt).toBe(MAX_EVENT_SPAN_MS);
  });

  it.each<[string, Partial<NewEventInput>, ValidationIssue[]]>([
    ['título só com espaços', { title: '   ' }, [{ field: 'title', rule: 'required' }]],
    ['fim igual ao início', { startAt: D0, endAt: D0 }, [{ field: 'endAt', rule: 'after_start' }]],
    [
      'fim antes do início',
      { startAt: D0, endAt: D0 - 1 },
      [{ field: 'endAt', rule: 'after_start' }],
    ],
    [
      'duração acima de 7 dias',
      { startAt: D0, endAt: D0 + MAX_EVENT_SPAN_MS + 1 },
      [{ field: 'endAt', rule: 'max_span' }],
    ],
    ['início fracionário', { startAt: D0 + 0.5 }, [{ field: 'startAt', rule: 'invalid' }]],
    ['fim negativo', { startAt: 0, endAt: -1 }, [{ field: 'endAt', rule: 'invalid' }]],
    [
      'kind de outro módulo (vindo de fora do TS)',
      { moduleType: 'health', kind: 'review' } as unknown as Partial<NewEventInput>,
      [{ field: 'kind', rule: 'invalid' }],
    ],
    [
      'vários problemas de uma vez',
      { title: '', startAt: D0, endAt: D0 - HOUR },
      [
        { field: 'title', rule: 'required' },
        { field: 'endAt', rule: 'after_start' },
      ],
    ],
  ])('recusa %s sem gravar nada', async (_label, overrides, expected) => {
    expect(await validationIssues(() => events.create(generic(overrides)))).toEqual(expected);
    expect(await countRows()).toBe(0);
  });
});

describe('getById', () => {
  it('devolve null para ID inexistente', async () => {
    expect(await events.getById('0190a000-0000-7000-8000-000000000000' as EventId)).toBeNull();
  });
});

describe('update', () => {
  it('altera só o título, avança updatedAt e grava só a coluna alterada', async () => {
    const created = await events.create(generic({ notes: 'nota' }));
    clock.advance(5 * MINUTE);

    const updated = await events.update(created.id, { title: ' Novo título ' });

    expect(updated).toEqual({ ...created, title: 'Novo título', updatedAt: clock.now() });
    expect(updatesIssued()).toHaveLength(1);
    expect(updatesIssued()[0]).toMatch(/SET title = \?, updated_at = \?/);
  });

  it('notes: null apaga as notas; undefined mantém', async () => {
    const created = await events.create(generic({ notes: 'nota' }));
    expect(await events.update(created.id, { title: 'x' })).toMatchObject({ notes: 'nota' });
    expect(await events.update(created.id, { notes: null })).toMatchObject({ notes: null });
  });

  it('move início e fim juntos', async () => {
    const created = await events.create(generic());
    const updated = await events.update(created.id, { startAt: D0 + DAY, endAt: D0 + DAY + HOUR });
    expect(updated).toMatchObject({ startAt: D0 + DAY, endAt: D0 + DAY + HOUR });
  });

  it('valida o resultado final: mover só o início para depois do fim é recusado', async () => {
    const created = await events.create(generic());
    expect(
      await validationIssues(() => events.update(created.id, { startAt: created.endAt })),
    ).toEqual([{ field: 'endAt', rule: 'after_start' }]);
    expect(await events.getById(created.id)).toEqual(created);
  });

  it('valida o resultado final: esticar o fim além de 7 dias é recusado', async () => {
    const created = await events.create(generic());
    expect(
      await validationIssues(() =>
        events.update(created.id, { endAt: created.startAt + MAX_EVENT_SPAN_MS + 1 }),
      ),
    ).toEqual([{ field: 'endAt', rule: 'max_span' }]);
  });

  it('patch vazio ou com os mesmos valores não grava nada', async () => {
    const created = await events.create(generic());
    clock.advance(MINUTE);
    expect(await events.update(created.id, {})).toEqual(created);
    expect(
      await events.update(created.id, { title: created.title, startAt: created.startAt }),
    ).toEqual(created);
    expect(updatesIssued()).toHaveLength(0);
  });

  it('devolve null para evento inexistente ou excluído', async () => {
    const created = await events.create(generic());
    await events.softDelete(created.id);
    expect(await events.update(created.id, { title: 'x' })).toBeNull();
    expect(
      await events.update('0190a000-0000-7000-8000-000000000000' as EventId, { title: 'x' }),
    ).toBeNull();
  });
});

describe('setStatus', () => {
  it("'completed' grava completedAt; voltar para outro status limpa", async () => {
    const created = await events.create(generic());
    clock.advance(HOUR);

    const completed = await events.setStatus(created.id, 'completed');
    expect(completed).toMatchObject({
      status: 'completed',
      completedAt: clock.now(),
      updatedAt: clock.now(),
    });

    clock.advance(MINUTE);
    expect(await events.setStatus(created.id, 'in_progress')).toMatchObject({
      status: 'in_progress',
      completedAt: null,
      updatedAt: clock.now(),
    });
  });

  it('mesmo status não grava nada (concluir de novo mantém o completedAt original)', async () => {
    const created = await events.create(generic());
    const completed = await events.setStatus(created.id, 'completed');
    clock.advance(HOUR);
    const before = updatesIssued().length;

    expect(await events.setStatus(created.id, 'completed')).toEqual(completed);
    expect(updatesIssued()).toHaveLength(before);
  });

  it('recusa status desconhecido (vindo de fora do TS)', async () => {
    const created = await events.create(generic());
    expect(
      await validationIssues(() => events.setStatus(created.id, 'cancelled' as EventStatus)),
    ).toEqual([{ field: 'status', rule: 'invalid' }]);
  });

  it('devolve null para evento excluído', async () => {
    const created = await events.create(generic());
    await events.softDelete(created.id);
    expect(await events.setStatus(created.id, 'completed')).toBeNull();
  });
});

describe('softDelete', () => {
  it('marca deleted_at, some das leituras e mantém a linha física', async () => {
    const created = await events.create(generic());
    clock.advance(MINUTE);

    expect(await events.softDelete(created.id)).toBe(true);
    expect(await events.softDelete(created.id)).toBe(false);
    expect(await events.getById(created.id)).toBeNull();
    expect(await events.listInWindow({ start: D0, end: D0 + DAY })).toEqual([]);

    const row = await handle.db.getFirst<{ deleted_at: number }>(
      'SELECT deleted_at FROM events WHERE id = ?',
      [created.id],
    );
    expect(row?.deleted_at).toBe(clock.now());
  });
});

describe('listInWindow', () => {
  const WINDOW = { start: D0, end: D0 + DAY };

  it('traz exatamente os eventos que se sobrepõem a [início, fim), por início e depois id', async () => {
    await at('termina no início da janela', -HOUR, 0);
    const crossesMidnight = await at('atravessa a meia-noite', -HOUR, HOUR);
    const inside = await at('dentro', 10 * HOUR, 11 * HOUR);
    await at('começa no fim da janela', DAY, DAY + HOUR);
    const longest = await at('7 dias, o mais antigo possível', HOUR - MAX_EVENT_SPAN_MS, HOUR);
    const covers = await at('cobre a janela inteira', -HOUR, DAY + HOUR);
    await at('inteiro antes', -3 * DAY, -2 * DAY);
    const sameStart = await at('mesmo início de "dentro", criado depois', 10 * HOUR, 12 * HOUR);

    const result = await events.listInWindow(WINDOW);

    expect(result.map((event) => event.title)).toEqual([
      longest.title,
      crossesMidnight.title, // mesmo início de "covers": desempata pelo id (criado antes)
      covers.title,
      inside.title,
      sameStart.title,
    ]);
  });

  it('filtra por módulo', async () => {
    await at('geral', HOUR, 2 * HOUR);
    const study = await events.create({
      moduleType: 'study',
      kind: 'study_block',
      title: 'Estudo',
      startAt: D0 + HOUR,
      endAt: D0 + 2 * HOUR,
    });
    expect(await events.listInWindow(WINDOW, { moduleType: 'study' })).toEqual([study]);
  });

  it.each([
    ['fim igual ao início', { start: D0, end: D0 }],
    ['fim antes do início', { start: D0, end: D0 - 1 }],
    ['valor não inteiro', { start: Number.NaN, end: D0 }],
  ])('recusa janela inválida: %s', async (_label, window) => {
    await expect(events.listInWindow(window)).rejects.toThrow(RangeError);
  });

  it('linha corrompida no banco → DataIntegrityError (não some em silêncio)', async () => {
    await handle.db.run(
      `INSERT INTO events (id, module_type, kind, title, start_at, end_at, created_at, updated_at)
       VALUES ('corrompido', 'finance', 'generic', 'x', ?, ?, ?, ?)`,
      [D0 + HOUR, D0 + 2 * HOUR, D0, D0],
    );
    await expect(events.listInWindow(WINDOW)).rejects.toMatchObject({
      code: 'data_integrity',
      rowId: 'corrompido',
    });
  });

  describe('plano de consulta (a consulta real do repositório)', () => {
    async function planOfLastWindowQuery(): Promise<string> {
      const query = recorder.queries.filter((q) => q.method === 'getAll').at(-1);
      if (query === undefined) throw new Error('nenhuma consulta registrada');
      const plan = await handle.db.getAll<{ detail: string }>(
        `EXPLAIN QUERY PLAN ${query.sql}`,
        query.params,
      );
      return plan.map((row) => row.detail).join(' | ');
    }

    it('sem filtro: usa idx_events_start e não varre a tabela', async () => {
      await events.listInWindow(WINDOW);
      const plan = await planOfLastWindowQuery();
      expect(plan).toMatch(/USING (COVERING )?INDEX idx_events_start\b/);
      expect(plan).not.toMatch(/SCAN events(?! USING)/);
    });

    it('com filtro de módulo: usa idx_events_module_start e não varre a tabela', async () => {
      await events.listInWindow(WINDOW, { moduleType: 'health' });
      const plan = await planOfLastWindowQuery();
      expect(plan).toMatch(/USING (COVERING )?INDEX idx_events_module_start\b/);
      expect(plan).not.toMatch(/SCAN events(?! USING)/);
    });
  });
});
