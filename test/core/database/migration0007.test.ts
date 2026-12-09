import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openTestDatabase } from '../../support/nodeSqlite';

let handle: TestDatabase;
afterEach(() => handle.close());

it('v6 → v7 cria o índice de origem do XP e mantém o livro-razão', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 6));
  await handle.db.run(
    `INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at)
     VALUES ('x1', 'discipline', 5, 'event_completed', 'e1', 0)`,
  );

  await runMigrations(handle.db, MIGRATIONS.slice(0, 7));

  const indexes = await handle.db.getAll<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'xp_ledger' ORDER BY name`,
  );
  expect(indexes.map((index) => index.name)).toContain('idx_xp_ledger_source');
  expect(await handle.db.getFirst('SELECT id, source_id FROM xp_ledger')).toEqual({
    id: 'x1',
    source_id: 'e1',
  });
});
