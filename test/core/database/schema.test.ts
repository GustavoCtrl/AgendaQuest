import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MAX_EVENT_SPAN_MS } from '@/core/agenda/types';
import type { SqlDatabase, SqlParams } from '@/core/database/driver';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase, openTestDatabase } from '../../support/nodeSqlite';

const NOW = 1_765_000_000_000;
const HOUR = 3_600_000;

const EXPECTED_TABLES = [
  'app_settings',
  'body_measurements',
  'character_stats',
  'event_series',
  'events',
  'flashcards',
  'health_daily_logs',
  'metric_rollups',
  'review_logs',
  'schema_migrations',
  'study_series',
  'study_session_contents',
  'study_sessions',
  'study_subjects',
  'study_topics',
  'workout_exercises',
  'workout_sets',
  'xp_ledger',
];

async function insertEvent(
  db: SqlDatabase,
  id: string,
  overrides: Partial<{
    moduleType: string;
    kind: string;
    startAt: number;
    endAt: number;
    status: string;
    completedAt: number | null;
  }> = {},
): Promise<void> {
  await db.run(
    `INSERT INTO events (id, module_type, kind, title, start_at, end_at, status, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, 'evento', ?, ?, ?, ?, ?, ?)`,
    [
      id,
      overrides.moduleType ?? 'general',
      overrides.kind ?? 'generic',
      overrides.startAt ?? NOW,
      overrides.endAt ?? NOW + HOUR,
      overrides.status ?? 'scheduled',
      overrides.completedAt ?? null,
      NOW,
      NOW,
    ],
  );
}

/**
 * Grafo mínimo de dados válidos usado pelos testes de constraint:
 * evento geral (e1), estudo (es → ss1 → f1 → r1), treino (ew → ws1), medida (b1) e XP (x1).
 */
async function seedValidGraph(db: SqlDatabase): Promise<void> {
  await insertEvent(db, 'e1');
  await insertEvent(db, 'es', { moduleType: 'study', kind: 'study_block' });
  await insertEvent(db, 'ew', { moduleType: 'health', kind: 'workout' });
  await db.exec(`
    INSERT INTO study_subjects (id, name, name_key, created_at, updated_at)
      VALUES ('s1', 'Matemática', 'matematica', ${NOW}, ${NOW});
    INSERT INTO study_topics (id, subject_id, title, created_at, updated_at)
      VALUES ('t1', 's1', 'Limites', ${NOW}, ${NOW});
    INSERT INTO study_sessions (id, event_id, topic_id, created_at, updated_at)
      VALUES ('ss1', 'es', 't1', ${NOW}, ${NOW});
    INSERT INTO study_session_contents (session_id, blank_summary, updated_at)
      VALUES ('ss1', 'resumo', ${NOW});
    INSERT INTO flashcards (id, topic_id, source_session_id, front, back, created_at, updated_at)
      VALUES ('f1', 't1', 'ss1', 'Pergunta', 'Resposta', ${NOW}, ${NOW});
    INSERT INTO review_logs (id, flashcard_id, session_id, rating, reviewed_at,
                             prev_interval_days, new_interval_days, prev_ease_factor, new_ease_factor)
      VALUES ('r1', 'f1', 'ss1', 3, ${NOW}, 0, 1, 2.5, 2.5);
    INSERT INTO workout_exercises (id, name, name_key, created_at, updated_at)
      VALUES ('w1', 'Supino', 'supino', ${NOW}, ${NOW});
    INSERT INTO workout_sets (id, event_id, exercise_id, set_index, weight_kg, reps, performed_at, created_at, updated_at)
      VALUES ('ws1', 'ew', 'w1', 1, 30, 10, ${NOW}, ${NOW}, ${NOW});
    INSERT INTO body_measurements (id, event_id, metric, value, measured_at, created_at, updated_at)
      VALUES ('b1', 'e1', 'waist_cm', 82, ${NOW}, ${NOW}, ${NOW});
    INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at)
      VALUES ('x1', 'discipline', 10, 'event_completed', 'e1', ${NOW});
  `);
}

describe('schema v1', () => {
  let handle: TestDatabase;
  let db: SqlDatabase;

  beforeEach(async () => {
    handle = await openMigratedTestDatabase();
    db = handle.db;
  });

  afterEach(() => handle.close());

  it('cria exatamente as tabelas esperadas', async () => {
    const rows = await db.getAll<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    expect(rows.map((row) => row.name)).toEqual(EXPECTED_TABLES);
  });

  it('fica íntegro e na versão que o app espera', async () => {
    expect(await db.getFirst('PRAGMA integrity_check;')).toEqual({ integrity_check: 'ok' });
    expect(await db.getAll('PRAGMA foreign_key_check;')).toEqual([]);
    expect(await db.getFirst('SELECT max(version) AS version FROM schema_migrations')).toEqual({
      version: LATEST_SCHEMA_VERSION,
    });
  });

  it('nasce com a linha única do personagem zerada', async () => {
    const rows = await db.getAll(
      'SELECT id, strength_xp, intellect_xp, discipline_xp, avatar_config FROM character_stats',
    );
    expect(rows).toEqual([
      { id: 1, strength_xp: 0, intellect_xp: 0, discipline_xp: 0, avatar_config: null },
    ]);
  });

  it('o CHECK de duração coincide com MAX_EVENT_SPAN_MS', async () => {
    await insertEvent(db, 'max', { endAt: NOW + MAX_EVENT_SPAN_MS });

    await expect(insertEvent(db, 'over', { endAt: NOW + MAX_EVENT_SPAN_MS + 1 })).rejects.toThrow(
      /CHECK constraint failed/,
    );
  });

  describe('constraints', () => {
    beforeEach(async () => {
      await seedValidGraph(db);
    });

    const SET_COLUMNS =
      'INSERT INTO workout_sets (id, event_id, exercise_id, set_index, weight_kg, reps, performed_at, created_at, updated_at)';

    const REJECTED: readonly (readonly [string, string, SqlParams, RegExp])[] = [
      [
        'status desconhecido',
        `INSERT INTO events (id, module_type, kind, title, start_at, end_at, status, created_at, updated_at)
         VALUES ('x', 'general', 'generic', 't', 1, 2, 'done', 1, 1)`,
        [],
        /CHECK constraint failed: status IN/,
      ],
      [
        'evento concluído sem completed_at',
        "UPDATE events SET status = 'completed' WHERE id = 'e1'",
        [],
        /CHECK constraint failed/,
      ],
      [
        'evento agendado com completed_at',
        'UPDATE events SET completed_at = ? WHERE id = ?',
        [NOW, 'e1'],
        /CHECK constraint failed/,
      ],
      [
        'evento de duração zero',
        'UPDATE events SET end_at = start_at WHERE id = ?',
        ['e1'],
        /CHECK constraint failed/,
      ],
      [
        'título em branco',
        "UPDATE events SET title = '   ' WHERE id = ?",
        ['e1'],
        /CHECK constraint failed: length\(trim\(title\)\)/,
      ],
      [
        'disciplina com nome duplicado (normalizado)',
        "INSERT INTO study_subjects (id, name, name_key, created_at, updated_at) VALUES ('s2', 'matematica', 'matematica', 1, 1)",
        [],
        /UNIQUE constraint failed: study_subjects.name_key/,
      ],
      [
        'tópico de disciplina inexistente',
        "INSERT INTO study_topics (id, subject_id, title, created_at, updated_at) VALUES ('x', 'nope', 'a', 1, 1)",
        [],
        /FOREIGN KEY constraint failed/,
      ],
      [
        'sessão com tópico E disciplina',
        "INSERT INTO study_sessions (id, event_id, topic_id, subject_id, created_at, updated_at) VALUES ('x', 'e1', 't1', 's1', 1, 1)",
        [],
        /CHECK constraint failed/,
      ],
      [
        'sessão sem tópico nem disciplina',
        "INSERT INTO study_sessions (id, event_id, created_at, updated_at) VALUES ('x', 'e1', 1, 1)",
        [],
        /CHECK constraint failed/,
      ],
      [
        'duas sessões no mesmo evento',
        "INSERT INTO study_sessions (id, event_id, topic_id, created_at, updated_at) VALUES ('x', 'es', 't1', 1, 1)",
        [],
        /UNIQUE constraint failed: study_sessions.event_id/,
      ],
      [
        'ease_factor abaixo do piso do SM-2',
        "UPDATE flashcards SET ease_factor = 1.0 WHERE id = 'f1'",
        [],
        /CHECK constraint failed: ease_factor >= 1.3/,
      ],
      [
        'nota de revisão fora de 1..4',
        `INSERT INTO review_logs (id, flashcard_id, rating, reviewed_at, prev_interval_days, new_interval_days, prev_ease_factor, new_ease_factor)
         VALUES ('x', 'f1', 5, 1, 0, 1, 2.5, 2.5)`,
        [],
        /CHECK constraint failed: rating BETWEEN 1 AND 4/,
      ],
      [
        'UPDATE em review_logs (append-only)',
        "UPDATE review_logs SET rating = 4 WHERE id = 'r1'",
        [],
        /review_logs is append-only/,
      ],
      [
        'série em evento inexistente',
        `${SET_COLUMNS} VALUES ('x', 'nope', 'w1', 2, 30, 10, 1, 1, 1)`,
        [],
        /FOREIGN KEY constraint failed/,
      ],
      [
        'ordem de série repetida no mesmo exercício e treino',
        `${SET_COLUMNS} VALUES ('x', 'ew', 'w1', 1, 30, 10, 1, 1, 1)`,
        [],
        /UNIQUE constraint failed: workout_sets.event_id, workout_sets.exercise_id, workout_sets.set_index/,
      ],
      [
        'série com 0 repetições',
        `${SET_COLUMNS} VALUES ('x', 'ew', 'w1', 2, 30, 0, 1, 1, 1)`,
        [],
        /CHECK constraint failed: reps >= 1/,
      ],
      [
        'apagar fisicamente evento com séries (protege o histórico)',
        "DELETE FROM events WHERE id = 'ew'",
        [],
        /FOREIGN KEY constraint failed/,
      ],
      [
        'apagar fisicamente evento com sessão de estudo',
        "DELETE FROM events WHERE id = 'es'",
        [],
        /FOREIGN KEY constraint failed/,
      ],
      [
        'check-in com data fora do formato YYYY-MM-DD',
        "INSERT INTO health_daily_logs (log_date, created_at, updated_at) VALUES ('06/12/2026', 1, 1)",
        [],
        /CHECK constraint failed: log_date GLOB/,
      ],
      [
        'mais de 24h de sono',
        "INSERT INTO health_daily_logs (log_date, sleep_hours, created_at, updated_at) VALUES ('2026-12-06', 25, 1, 1)",
        [],
        /CHECK constraint failed: sleep_hours BETWEEN 0 AND 24/,
      ],
      [
        'mesma medida duas vezes no mesmo evento',
        "INSERT INTO body_measurements (id, event_id, metric, value, measured_at, created_at, updated_at) VALUES ('x', 'e1', 'waist_cm', 83, 1, 1, 1)",
        [],
        /UNIQUE constraint failed: body_measurements.event_id, body_measurements.metric/,
      ],
      [
        'segunda linha em character_stats',
        'INSERT INTO character_stats (id, updated_at) VALUES (2, 1)',
        [],
        /CHECK constraint failed: id = 1/,
      ],
      [
        'XP duplicado para a mesma origem (idempotência)',
        "INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at) VALUES ('x', 'discipline', 10, 'event_completed', 'e1', 1)",
        [],
        /UNIQUE constraint failed: xp_ledger.source_type, xp_ledger.source_id, xp_ledger.attribute/,
      ],
      [
        'XP negativo',
        "INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at) VALUES ('x', 'strength', -5, 'workout_completed', 'ew', 1)",
        [],
        /CHECK constraint failed: amount > 0/,
      ],
      [
        'atributo de XP desconhecido',
        "INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at) VALUES ('x', 'charisma', 5, 'event_completed', 'es', 1)",
        [],
        /CHECK constraint failed: attribute IN/,
      ],
    ];

    it.each(REJECTED)('rejeita: %s', async (_label, sql, params, error) => {
      await expect(db.run(sql, params)).rejects.toThrow(error);
    });

    it('aceita reutilizar o nome de uma disciplina excluída logicamente', async () => {
      await db.run("UPDATE study_subjects SET deleted_at = ? WHERE id = 's1'", [NOW]);

      await expect(
        db.run(
          "INSERT INTO study_subjects (id, name, name_key, created_at, updated_at) VALUES ('s2', 'Matemática', 'matematica', 1, 1)",
        ),
      ).resolves.toMatchObject({ changes: 1 });
    });

    it('exclusão física explícita (filho → pai) funciona e leva junto o conteúdo 1:1 da sessão', async () => {
      await db.transaction(async (tx) => {
        await tx.run("DELETE FROM review_logs WHERE session_id = 'ss1'");
        await tx.run("DELETE FROM flashcards WHERE source_session_id = 'ss1'");
        await tx.run("DELETE FROM study_sessions WHERE id = 'ss1'");
      });

      expect(await db.getFirst('SELECT count(*) AS n FROM study_session_contents')).toEqual({
        n: 0,
      });
      expect(await db.getAll('PRAGMA foreign_key_check;')).toEqual([]);
    });
  });

  describe('planos de consulta (nenhuma consulta-chave varre a tabela inteira)', () => {
    const WEEK_START = NOW;
    const WEEK_END = NOW + 7 * 24 * HOUR;

    const QUERIES: readonly (readonly [string, string, SqlParams, string])[] = [
      [
        'agenda: semana visível',
        `SELECT id, module_type, kind, title, start_at, end_at, status FROM events
         WHERE deleted_at IS NULL AND start_at >= ? AND start_at < ? AND end_at > ? ORDER BY start_at`,
        [WEEK_START - MAX_EVENT_SPAN_MS, WEEK_END, WEEK_START],
        'idx_events_start',
      ],
      [
        'agenda: semana filtrada por módulo',
        `SELECT id, title, start_at FROM events
         WHERE deleted_at IS NULL AND module_type = ? AND start_at >= ? AND start_at < ? AND end_at > ?
         ORDER BY start_at`,
        ['study', WEEK_START - MAX_EVENT_SPAN_MS, WEEK_END, WEEK_START],
        'idx_events_module_start',
      ],
      [
        'fila de revisões vencidas',
        `SELECT id, topic_id, next_review_at FROM flashcards
         WHERE deleted_at IS NULL AND state IN ('learning', 'review', 'relearning') AND next_review_at <= ?
         ORDER BY next_review_at LIMIT 50`,
        [NOW],
        'idx_flashcards_due',
      ],
      [
        'última sessão de um exercício',
        `SELECT event_id, performed_at FROM workout_sets
         WHERE deleted_at IS NULL AND exercise_id = ? AND event_id <> ?
         ORDER BY performed_at DESC LIMIT 1`,
        ['w1', 'ew'],
        'idx_workout_sets_exercise_time',
      ],
      [
        'séries de um treino',
        `SELECT exercise_id, set_index, weight_kg, reps FROM workout_sets
         WHERE deleted_at IS NULL AND event_id = ? ORDER BY exercise_id, set_index`,
        ['ew'],
        'ux_workout_sets_event_order',
      ],
      [
        'sessões de um tópico',
        'SELECT id, duration_sec, studied_at FROM study_sessions WHERE topic_id = ? ORDER BY studied_at DESC LIMIT 20',
        ['t1'],
        'idx_study_sessions_topic',
      ],
      [
        'histórico de revisões de um cartão',
        'SELECT rating, reviewed_at FROM review_logs WHERE flashcard_id = ? ORDER BY reviewed_at',
        ['f1'],
        'idx_review_logs_card',
      ],
      [
        'tendência de uma medida corporal',
        `SELECT measured_at, value FROM body_measurements
         WHERE deleted_at IS NULL AND metric = ? AND measured_at >= ? ORDER BY measured_at`,
        ['weight_kg', 0],
        'idx_body_measurements_metric_time',
      ],
    ];

    it.each(QUERIES)('%s usa %s', async (_label, sql, params, index) => {
      const plan = await db.getAll<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, params);
      const details = plan.map((row) => row.detail).join(' | ');

      expect(details).toMatch(new RegExp(`USING (COVERING )?INDEX ${index}\\b`));
    });

    it('rollup semanal usa a chave primária', async () => {
      const plan = await db.getAll<{ detail: string }>(
        `EXPLAIN QUERY PLAN SELECT period_start, value_sum, value_count FROM metric_rollups
         WHERE metric_key = ? AND dimension = ? AND period_type = 'week' AND period_start >= ?
         ORDER BY period_start`,
        ['workout.volume_kg', 'w1', '2026-01-01'],
      );

      expect(plan.map((row) => row.detail).join(' | ')).toMatch(/USING PRIMARY KEY/);
    });
  });
});

describe('schema v1 em arquivo (como no aparelho)', () => {
  it('fica com auto_vacuum INCREMENTAL, WAL e foreign_keys ativos', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'agendaquest-'));
    const handle = openTestDatabase({ path: join(dir, 'app.db') });
    try {
      await runMigrations(handle.db, MIGRATIONS);

      expect(await handle.db.getFirst('PRAGMA auto_vacuum;')).toEqual({ auto_vacuum: 2 });
      expect(await handle.db.getFirst('PRAGMA journal_mode;')).toEqual({ journal_mode: 'wal' });
      expect(await handle.db.getFirst('PRAGMA foreign_keys;')).toEqual({ foreign_keys: 1 });
    } finally {
      handle.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
