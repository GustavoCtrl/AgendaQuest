import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import { createEventSeriesService, NO_SERIES_HOOKS } from '@/core/agenda/eventSeries';
import type { EventStatusService } from '@/core/agenda/eventStatusService';
import { createEventStatusService } from '@/core/agenda/eventStatusService';
import type { AgendaEvent } from '@/core/agenda/types';
import type { ModuleXpRewards } from '@/core/gamification/eventXp';
import { NO_MODULE_XP } from '@/core/gamification/eventXp';
import { backfillEventXp } from '@/core/gamification/eventXpBackfill';
import type { XpLedgerRepository } from '@/core/gamification/xpLedgerRepository';
import { createXpLedgerRepository } from '@/core/gamification/xpLedgerRepository';
import type { EpochMs } from '@/core/types/primitives';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

const HOUR = 3_600_000;

let harness: RepositoryHarness;
let events: EventRepository;
let ledger: XpLedgerRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  events = createEventRepository(harness.deps);
  ledger = createXpLedgerRepository(harness.deps);
});
afterEach(() => harness.close());

/** Serviço sobre o banco direto (precisa de transação). */
function statusService(rewards: ModuleXpRewards = NO_MODULE_XP): EventStatusService {
  return createEventStatusService({ ...harness.deps, db: harness.handle.db }, rewards);
}

function generalEvent(startAt = harness.clock.now()) {
  return events.create({
    moduleType: 'general',
    kind: 'generic',
    title: 'Mercado',
    startAt: startAt as EpochMs,
    endAt: (startAt + HOUR) as EpochMs,
  });
}

/** Módulo de mentira: +20 de Força em todo evento concluído. */
const strengthRewards: ModuleXpRewards = async () => [
  { attribute: 'strength', amount: 20, sourceType: 'workout_completed' },
];

describe('EventStatusService', () => {
  it('Concluir no mesmo dia dá Disciplina +5 e o XP do módulo, junto com a situação', async () => {
    const event = await generalEvent();
    const change = await statusService(strengthRewards).setStatus(event.id, 'completed');

    expect(change.event?.status).toBe('completed');
    expect(change.xp.granted.map((entry) => [entry.attribute, entry.amount])).toEqual([
      ['discipline', 5],
      ['strength', 20],
    ]);
    expect(change.xp.granted.every((entry) => entry.sourceId === event.id)).toBe(true);
    expect(await ledger.totals()).toEqual({ strength: 20, intellect: 0, discipline: 5 });
  });

  it('Concluir num dia seguinte dá Disciplina +2', async () => {
    const event = await generalEvent();
    harness.clock.advance(24 * HOUR);
    const change = await statusService().setStatus(event.id, 'completed');
    expect(change.xp.granted.map((entry) => entry.amount)).toEqual([2]);
  });

  it('Reabrir tira só o XP deste evento; concluir de novo devolve o mesmo', async () => {
    const service = statusService(strengthRewards);
    const kept = await generalEvent();
    const event = await generalEvent();
    await service.setStatus(kept.id, 'completed');
    await service.setStatus(event.id, 'completed');

    const reopened = await service.setStatus(event.id, 'scheduled');
    expect(reopened.xp.revoked.map((entry) => entry.amount)).toEqual([5, 20]);
    expect(await ledger.totals()).toEqual({ strength: 20, intellect: 0, discipline: 5 });

    const again = await service.setStatus(event.id, 'completed');
    expect(again.xp.granted).toHaveLength(2);
    expect(await ledger.totals()).toEqual({ strength: 40, intellect: 0, discipline: 10 });
  });

  it('Pular não dá nem tira XP', async () => {
    const event = await generalEvent();
    const change = await statusService(strengthRewards).setStatus(event.id, 'skipped');
    expect(change.xp).toEqual({ granted: [], revoked: [] });
    expect(await ledger.totals()).toEqual({ strength: 0, intellect: 0, discipline: 0 });
  });

  it('se o XP falhar, a situação também não muda (mesma transação)', async () => {
    const event = await generalEvent();
    const failing: ModuleXpRewards = async () => {
      throw new Error('falha de propósito');
    };
    await expect(statusService(failing).setStatus(event.id, 'completed')).rejects.toThrow(
      'falha de propósito',
    );
    expect((await events.getById(event.id))?.status).toBe('scheduled');
    expect(await ledger.ledgerTotals()).toEqual({ strength: 0, intellect: 0, discipline: 0 });
  });

  it('o módulo lê o evento já concluído, dentro da transação', async () => {
    const seen: AgendaEvent[] = [];
    const spy: ModuleXpRewards = async (_deps, event) => {
      seen.push(event);
      return [];
    };
    const event = await generalEvent();
    await statusService(spy).setStatus(event.id, 'completed');
    expect(seen.map((item) => [item.id, item.status])).toEqual([[event.id, 'completed']]);
  });

  it('evento inexistente: nada muda', async () => {
    const event = await generalEvent();
    await events.softDelete(event.id);
    expect(await statusService().setStatus(event.id, 'completed')).toEqual({
      event: null,
      xp: { granted: [], revoked: [] },
    });
  });
});

it('Excluir um evento concluído tira o XP dele', async () => {
  const event = await generalEvent();
  await statusService().setStatus(event.id, 'completed');
  const series = createEventSeriesService(
    { ...harness.deps, db: harness.handle.db },
    NO_SERIES_HOOKS,
  );
  expect(await series.deleteOccurrence(event.id, 'this')).toBe(true);
  expect(await ledger.totals()).toEqual({ strength: 0, intellect: 0, discipline: 0 });
  expect(await ledger.ledgerTotals()).toEqual(await ledger.totals());
});

describe('XP retroativo', () => {
  it('dá o XP dos eventos já concluídos, uma vez só; ignora pulados e excluídos', async () => {
    const done = await generalEvent();
    const late = await generalEvent();
    const skipped = await generalEvent();
    const deleted = await generalEvent();
    // Concluídos antes do Passo 11: direto no repositório, sem XP.
    await events.setStatus(done.id, 'completed');
    await events.setStatus(skipped.id, 'skipped');
    await events.setStatus(deleted.id, 'completed');
    await events.softDelete(deleted.id);
    harness.clock.advance(48 * HOUR);
    await events.setStatus(late.id, 'completed');

    const deps = { ...harness.deps, db: harness.handle.db };
    expect(await backfillEventXp(deps, strengthRewards)).toBe(4);
    expect(await ledger.totals()).toEqual({ strength: 40, intellect: 0, discipline: 7 });

    expect(await backfillEventXp(deps, strengthRewards)).toBe(0);
    expect(await ledger.ledgerTotals()).toEqual(await ledger.totals());
  });

  it('com mais de um lote de eventos, dá o XP de todos', async () => {
    for (let index = 0; index < 60; index += 1) {
      const event = await generalEvent();
      await events.setStatus(event.id, 'completed');
    }
    const deps = { ...harness.deps, db: harness.handle.db };
    expect(await backfillEventXp(deps, NO_MODULE_XP)).toBe(60);
    expect((await ledger.totals()).discipline).toBe(300);
  });
});
