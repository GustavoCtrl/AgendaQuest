import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openTestDatabase } from '../../support/nodeSqlite';

let handle: TestDatabase;
afterEach(() => handle.close());

it('v4 → v5 cria study_series (série → tópico) sem mexer no resto', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 4));
  await runMigrations(handle.db, MIGRATIONS.slice(0, 5));

  const columns = await handle.db.getAll<{ name: string; notnull: number; pk: number }>(
    'PRAGMA table_info(study_series)',
  );
  expect(columns.map(({ name, notnull, pk }) => ({ name, notnull, pk }))).toEqual([
    { name: 'series_id', notnull: 1, pk: 1 },
    { name: 'topic_id', notnull: 1, pk: 0 },
    { name: 'created_at', notnull: 1, pk: 0 },
    { name: 'updated_at', notnull: 1, pk: 0 },
  ]);
  const keys = await handle.db.getAll<{ table: string; from: string }>(
    'PRAGMA foreign_key_list(study_series)',
  );
  expect(keys.map(({ table, from }) => `${from} → ${table}`).sort()).toEqual([
    'series_id → event_series',
    'topic_id → study_topics',
  ]);
});
