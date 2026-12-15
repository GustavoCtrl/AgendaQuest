import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openTestDatabase } from '../../support/nodeSqlite';

let handle: TestDatabase;
afterEach(() => handle.close());

it('v9 → v10 cria o índice de conclusão e mantém os eventos', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 9));
  await handle.db.run(
    `INSERT INTO events (id, module_type, kind, title, start_at, end_at, status, completed_at,
       created_at, updated_at)
     VALUES ('e1', 'general', 'generic', 'Consulta', 10, 20, 'completed', 30, 0, 0)`,
  );

  await runMigrations(handle.db, MIGRATIONS.slice(0, 10));

  const indexes = await handle.db.getAll<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'events'`,
  );
  expect(indexes.map((index) => index.name)).toContain('idx_events_completed');
  expect(await handle.db.getFirst('SELECT id, completed_at FROM events')).toEqual({
    id: 'e1',
    completed_at: 30,
  });
});
