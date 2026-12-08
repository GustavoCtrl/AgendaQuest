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
  monthInterval: number | null,
) {
  return db.run(
    `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
       frequency, weekdays, materialized_until, created_at, updated_at, month_interval)
     VALUES (?, 'general', 'generic', 'Medidas', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, NOW, HOUR, frequency, frequency === 'weekly' ? 2 : 0, NOW, NOW, NOW, monthInterval],
  );
}

it('v5 → v6 mantém as séries existentes com month_interval NULL (todo mês)', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 5));
  await handle.db.run(
    `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
       frequency, weekdays, materialized_until, created_at, updated_at, month_day)
     VALUES ('s1', 'general', 'generic', 'Aluguel', ?, ?, 'monthly', 0, ?, ?, ?, 31)`,
    [NOW, HOUR, NOW, NOW, NOW],
  );

  await runMigrations(handle.db, MIGRATIONS.slice(0, 6));

  expect(
    await handle.db.getFirst('SELECT id, month_day, month_interval FROM event_series'),
  ).toEqual({ id: 's1', month_day: 31, month_interval: null });
});

it('month_interval só em séries mensais, de 2 a 12', async () => {
  handle = await openMigratedTestDatabase();
  await insertSeries(handle.db, 'quarterly', 'monthly', 3);
  await insertSeries(handle.db, 'yearly', 'monthly', 12);
  await insertSeries(handle.db, 'monthly', 'monthly', null);
  await insertSeries(handle.db, 'weekly', 'weekly', null);
  await expect(insertSeries(handle.db, 'w3', 'weekly', 3)).rejects.toThrow(/CHECK/);
  await expect(insertSeries(handle.db, 'one', 'monthly', 1)).rejects.toThrow(/CHECK/);
  await expect(insertSeries(handle.db, 'big', 'monthly', 13)).rejects.toThrow(/CHECK/);
});
