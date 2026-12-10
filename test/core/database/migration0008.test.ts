import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openTestDatabase } from '../../support/nodeSqlite';

let handle: TestDatabase;
afterEach(() => handle.close());

it('v7 → v8 cria o índice de data do XP e mantém o livro-razão', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 7));
  await handle.db.run(
    `INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at)
     VALUES ('x1', 'discipline', 5, 'event_completed', 'e1', 42)`,
  );

  await runMigrations(handle.db, MIGRATIONS.slice(0, 8));

  const indexes = await handle.db.getAll<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'xp_ledger'`,
  );
  expect(indexes.map((index) => index.name)).toContain('idx_xp_ledger_earned');
  expect(await handle.db.getFirst('SELECT id, earned_at FROM xp_ledger')).toEqual({
    id: 'x1',
    earned_at: 42,
  });
});
