import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase, openTestDatabase } from '../../support/nodeSqlite';

const NOW = 1_765_000_000_000;
const HOUR = 3_600_000;

let handle: TestDatabase;
afterEach(() => handle.close());

function insertSeries(
  db: TestDatabase['db'],
  id: string,
  frequency: string,
  monthDay: number | null,
) {
  return db.run(
    `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
       frequency, weekdays, materialized_until, created_at, updated_at, month_day)
     VALUES (?, 'general', 'generic', 'Aluguel', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, NOW, HOUR, frequency, frequency === 'weekly' ? 2 : 0, NOW, NOW, NOW, monthDay],
  );
}

it('v3 → v4 mantém as séries existentes com month_day NULL', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 3));
  await handle.db.run(
    `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
       frequency, weekdays, materialized_until, created_at, updated_at)
     VALUES ('s1', 'general', 'generic', 'Aula', ?, ?, 'monthly', 0, ?, ?, ?)`,
    [NOW, HOUR, NOW, NOW, NOW],
  );

  await runMigrations(handle.db, MIGRATIONS.slice(0, 4));

  expect(await handle.db.getFirst('SELECT id, month_day FROM event_series')).toEqual({
    id: 's1',
    month_day: null,
  });
});

it('month_day só em séries mensais, de 1 a 31', async () => {
  handle = await openMigratedTestDatabase();
  await insertSeries(handle.db, 'ok', 'monthly', 31);
  await insertSeries(handle.db, 'none', 'weekly', null);
  await expect(insertSeries(handle.db, 'weekly', 'weekly', 3)).rejects.toThrow(/CHECK/);
  await expect(insertSeries(handle.db, 'zero', 'monthly', 0)).rejects.toThrow(/CHECK/);
  await expect(insertSeries(handle.db, 'big', 'monthly', 32)).rejects.toThrow(/CHECK/);
});
