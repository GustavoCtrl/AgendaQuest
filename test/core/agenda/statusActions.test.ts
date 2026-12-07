import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, EventStatus } from '@/core/agenda/types';
import { EVENT_STATUSES } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';
import type { StatusAction } from '@/core/agenda/statusActions';
import { STATUS_ACTION_TARGET, statusActions } from '@/core/agenda/statusActions';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

describe('statusActions', () => {
  it.each<[EventStatus, readonly StatusAction[]]>([
    ['scheduled', ['complete', 'skip']],
    ['in_progress', ['complete', 'skip']],
    ['completed', ['reopen']],
    ['skipped', ['reopen']],
  ])('%s → %j', (status, expected) => {
    expect(statusActions(status)).toEqual(expected);
  });

  it('nunca oferece "Iniciar" nem uma ação que não muda a situação', () => {
    for (const status of EVENT_STATUSES) {
      for (const action of statusActions(status)) {
        expect(STATUS_ACTION_TARGET[action]).not.toBe('in_progress');
        expect(STATUS_ACTION_TARGET[action]).not.toBe(status);
      }
    }
  });

  it('cada ação grava a situação esperada', () => {
    expect(STATUS_ACTION_TARGET).toEqual({
      complete: 'completed',
      skip: 'skipped',
      reopen: 'scheduled',
    });
  });
});

describe('ações de situação gravadas pelo repositório', () => {
  let harness: RepositoryHarness;
  let events: EventRepository;
  let event: AgendaEvent;

  beforeEach(async () => {
    harness = await createRepositoryHarness();
    events = createEventRepository(harness.deps);
    const start = harness.clock.now();
    event = await events.create({
      moduleType: 'general',
      kind: 'generic',
      title: 'Pagar conta',
      notes: null,
      startAt: start,
      endAt: (start + 3_600_000) as EpochMs,
    });
  });

  afterEach(() => harness.close());

  async function apply(action: StatusAction): Promise<AgendaEvent> {
    const updated = await events.setStatus(event.id, STATUS_ACTION_TARGET[action]);
    if (updated === null) throw new Error('evento sumiu');
    expect(await events.getById(event.id)).toEqual(updated);
    return updated;
  }

  it('Concluir → Reabrir → Pular → Reabrir', async () => {
    harness.clock.advance(60_000);
    const completed = await apply('complete');
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).toBe(harness.clock.now());
    expect(statusActions(completed.status)).toEqual(['reopen']);

    const reopened = await apply('reopen');
    expect(reopened.status).toBe('scheduled');
    expect(reopened.completedAt).toBeNull();
    expect(statusActions(reopened.status)).toEqual(['complete', 'skip']);

    const skipped = await apply('skip');
    expect(skipped.status).toBe('skipped');
    expect(skipped.completedAt).toBeNull();

    expect((await apply('reopen')).status).toBe('scheduled');
  });

  it('evento excluído: a ação devolve null (o Modo Foco mostra "não existe mais")', async () => {
    await events.softDelete(event.id);
    expect(await events.setStatus(event.id, STATUS_ACTION_TARGET.complete)).toBeNull();
  });
});
