import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase, openTestDatabase } from '../../support/nodeSqlite';

const NOW = 1_765_000_000_000;

let handle: TestDatabase;
afterEach(() => handle.close());

/** Disciplina s1 → tópico t1 → sessão ss1 do evento de estudo es. */
async function seedStudySession(db: TestDatabase['db']): Promise<void> {
  await db.exec(`
    INSERT INTO events (id, module_type, kind, title, start_at, end_at, created_at, updated_at)
      VALUES ('es', 'study', 'study_block', 'Estudo', ${NOW}, ${NOW + 3_600_000}, ${NOW}, ${NOW});
    INSERT INTO study_subjects (id, name, name_key, created_at, updated_at)
      VALUES ('s1', 'Matemática', 'matematica', ${NOW}, ${NOW});
    INSERT INTO study_topics (id, subject_id, title, created_at, updated_at)
      VALUES ('t1', 's1', 'Limites', ${NOW}, ${NOW});
    INSERT INTO study_sessions (id, event_id, topic_id, duration_sec, created_at, updated_at)
      VALUES ('ss1', 'es', 't1', 1500, ${NOW}, ${NOW});
  `);
}

it('v1 → v2 preserva as sessões existentes e preenche as colunas novas com o padrão', async () => {
  handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS.slice(0, 1));
  await seedStudySession(handle.db);

  await runMigrations(handle.db, MIGRATIONS);

  expect(LATEST_SCHEMA_VERSION).toBeGreaterThanOrEqual(2);
  expect(
    await handle.db.getFirst(
      `SELECT id, topic_id, duration_sec, timer_started_at, duration_is_planned
       FROM study_sessions`,
    ),
  ).toEqual({
    id: 'ss1',
    topic_id: 't1',
    duration_sec: 1500,
    timer_started_at: null,
    duration_is_planned: 0,
  });
  expect(await handle.db.getAll('PRAGMA foreign_key_check')).toEqual([]);
});

describe('colunas do cronômetro', () => {
  beforeEach(async () => {
    handle = await openMigratedTestDatabase();
    await seedStudySession(handle.db);
  });

  it('guardam o início do cronômetro e a marca de duração planejada', async () => {
    await handle.db.run(
      'UPDATE study_sessions SET timer_started_at = ?, duration_is_planned = 1 WHERE id = ?',
      [NOW, 'ss1'],
    );
    expect(
      await handle.db.getFirst('SELECT timer_started_at, duration_is_planned FROM study_sessions'),
    ).toEqual({ timer_started_at: NOW, duration_is_planned: 1 });
  });

  it('duration_is_planned só aceita 0 ou 1', async () => {
    await expect(
      handle.db.run('UPDATE study_sessions SET duration_is_planned = 2 WHERE id = ?', ['ss1']),
    ).rejects.toThrow(/CHECK constraint failed/);
  });
});
