import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase, openTestDatabase } from '../../support/nodeSqlite';

const NOW = 1_765_000_000_000;
const HOUR = 3_600_000;

let handle: TestDatabase;
afterEach(() => handle.close());

async function insertSeries(db: TestDatabase['db'], id = 'ser1'): Promise<void> {
  await db.run(
    `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
       frequency, weekdays, materialized_until, created_at, updated_at)
     VALUES (?, 'general', 'generic', 'Aula', ?, ?, 'weekly', 2, ?, ?, ?)`,
    [id, NOW, HOUR, NOW, NOW, NOW],
  );
}

async function insertEvent(
  db: TestDatabase['db'],
  id: string,
  seriesId: string | null,
  occurrenceStart: number | null,
): Promise<void> {
  await db.run(
    `INSERT INTO events (id, module_type, kind, title, start_at, end_at, created_at, updated_at,
       series_id, occurrence_start)
     VALUES (?, 'general', 'generic', 'Aula', ?, ?, ?, ?, ?, ?)`,
    [id, NOW, NOW + HOUR, NOW, NOW, seriesId, occurrenceStart],
  );
}

it('v2 → v3 mantém os eventos existentes fora de séries', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 2));
  await handle.db.run(
    `INSERT INTO events (id, module_type, kind, title, start_at, end_at, created_at, updated_at)
     VALUES ('e1', 'general', 'generic', 'Antigo', ?, ?, ?, ?)`,
    [NOW, NOW + HOUR, NOW, NOW],
  );

  await runMigrations(handle.db, MIGRATIONS.slice(0, 3));

  expect(
    await handle.db.getFirst(
      'SELECT id, series_id, occurrence_start, series_exception FROM events',
    ),
  ).toEqual({ id: 'e1', series_id: null, occurrence_start: null, series_exception: 0 });
  expect(await handle.db.getAll('PRAGMA foreign_key_check')).toEqual([]);
});

describe('restrições', () => {
  beforeEach(async () => {
    handle = await openMigratedTestDatabase();
    await insertSeries(handle.db);
  });

  it('repetição precisa de série e início original juntos', async () => {
    await expect(insertEvent(handle.db, 'e1', 'ser1', null)).rejects.toThrow(/CHECK/);
    await expect(insertEvent(handle.db, 'e2', null, NOW)).rejects.toThrow(/CHECK/);
    await insertEvent(handle.db, 'e3', 'ser1', NOW);
  });

  it('a mesma repetição não existe duas vezes, mesmo excluída', async () => {
    await insertEvent(handle.db, 'e1', 'ser1', NOW);
    await handle.db.run('UPDATE events SET deleted_at = ? WHERE id = ?', [NOW, 'e1']);
    await expect(insertEvent(handle.db, 'e2', 'ser1', NOW)).rejects.toThrow(/UNIQUE/);
  });

  it('série aponta para uma série existente', async () => {
    await expect(insertEvent(handle.db, 'e1', 'nao-existe', NOW)).rejects.toThrow(/FOREIGN KEY/);
  });

  it('semanal precisa de dias; outras frequências, não', async () => {
    await expect(
      handle.db.run(
        `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
           frequency, weekdays, materialized_until, created_at, updated_at)
         VALUES ('s2', 'general', 'generic', 'X', ?, ?, 'weekly', 0, ?, ?, ?)`,
        [NOW, HOUR, NOW, NOW, NOW],
      ),
    ).rejects.toThrow(/CHECK/);
    await expect(
      handle.db.run(
        `INSERT INTO event_series (id, module_type, kind, title, first_start_at, duration_ms,
           frequency, weekdays, until_day, occurrence_count, materialized_until, created_at,
           updated_at)
         VALUES ('s3', 'general', 'generic', 'X', ?, ?, 'daily', 0, ?, 3, ?, ?, ?)`,
        [NOW, HOUR, NOW, NOW, NOW, NOW],
      ),
    ).rejects.toThrow(/CHECK/);
  });
});
