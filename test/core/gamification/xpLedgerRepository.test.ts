import type { XpGrant, XpLedgerRepository } from '@/core/gamification/xpLedgerRepository';
import { createXpLedgerRepository } from '@/core/gamification/xpLedgerRepository';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

let harness: RepositoryHarness;
let ledger: XpLedgerRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  ledger = createXpLedgerRepository(harness.deps);
});
afterEach(() => harness.close());

function grant(overrides: Partial<XpGrant> = {}): XpGrant {
  return {
    attribute: 'discipline',
    amount: 5,
    sourceType: 'event_completed',
    sourceId: 'event-1',
    isDemo: false,
    earnedAt: 1000,
    ...overrides,
  };
}

it('grant grava cada conquista uma vez e soma ao total do personagem', async () => {
  const strength = grant({ attribute: 'strength', amount: 20, sourceType: 'workout_completed' });
  const first = await ledger.grant([grant(), strength]);
  expect(first.map((entry) => entry.amount)).toEqual([5, 20]);

  // A mesma conquista de novo (ex.: XP retroativo repetido) não entra nem soma.
  expect(await ledger.grant([grant({ amount: 99 }), strength])).toEqual([]);

  expect(await ledger.totals()).toEqual({ strength: 20, intellect: 0, discipline: 5 });
  expect(await ledger.ledgerTotals()).toEqual(await ledger.totals());
});

it('revokeSource tira só o XP daquela origem e desconta do total', async () => {
  await ledger.grant([
    grant(),
    grant({ attribute: 'strength', amount: 20, sourceType: 'workout_completed' }),
    grant({ sourceId: 'event-2', amount: 2 }),
  ]);
  const removed = await ledger.revokeSource('event-1');
  expect(removed.map((entry) => [entry.attribute, entry.amount])).toEqual([
    ['discipline', 5],
    ['strength', 20],
  ]);
  expect(await ledger.totals()).toEqual({ strength: 0, intellect: 0, discipline: 2 });
  expect(await ledger.ledgerTotals()).toEqual(await ledger.totals());
  expect(await ledger.revokeSource('event-1')).toEqual([]);
});

it('revokeSource usa o índice de origem (v7)', async () => {
  const plan = await harness.handle.db.getAll<{ detail: string }>(
    'EXPLAIN QUERY PLAN SELECT * FROM xp_ledger WHERE source_id = ?',
    ['event-1'],
  );
  expect(plan.map((row) => row.detail)).toEqual([
    'SEARCH xp_ledger USING INDEX idx_xp_ledger_source (source_id=?)',
  ]);
});

it('recent: com o título do evento de origem (null se não for um evento)', async () => {
  await harness.handle.db.run(
    `INSERT INTO events (id, module_type, kind, title, start_at, end_at, created_at, updated_at)
     VALUES ('event-1', 'general', 'generic', 'Mercado', 0, 1000, 0, 0)`,
  );
  await ledger.grant([grant(), grant({ sourceId: 'not-an-event', earnedAt: 500 })]);
  expect((await ledger.recent(5)).map((gain) => [gain.sourceId, gain.sourceTitle])).toEqual([
    ['event-1', 'Mercado'],
    ['not-an-event', null],
  ]);
});

it('recent lê os mais novos pelo índice de data (v8), sem ordenar o livro-razão inteiro', async () => {
  const plan = await harness.handle.db.getAll<{ detail: string }>(
    `EXPLAIN QUERY PLAN SELECT * FROM xp_ledger l LEFT JOIN events e ON e.id = l.source_id
     ORDER BY l.earned_at DESC, l.id DESC LIMIT 40`,
  );
  expect(plan[0]?.detail).toBe('SCAN l USING INDEX idx_xp_ledger_earned');
});

it('recent: do mais novo para o mais antigo', async () => {
  await ledger.grant([
    grant({ sourceId: 'a', earnedAt: 1000 }),
    grant({ sourceId: 'b', earnedAt: 3000 }),
    grant({ sourceId: 'c', earnedAt: 2000 }),
  ]);
  expect((await ledger.recent(2)).map((entry) => entry.sourceId)).toEqual(['b', 'c']);
});

it('grant recusa XP que não é inteiro positivo', async () => {
  await expect(ledger.grant([grant({ amount: 0 })])).rejects.toThrow(RangeError);
  await expect(ledger.grant([grant({ amount: 2.5 })])).rejects.toThrow(RangeError);
});
