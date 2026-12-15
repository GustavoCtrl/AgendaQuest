import { addDays } from '@/core/agenda/calendar';
import type { SqlDatabase, SqlExecutor, SqlParams } from '@/core/database/driver';
import type { HotQuery } from '@/devtools/perf/hotQueries';
import { measureHotQueries, prepareHotQueries, QUERY_TARGET_MS } from '@/devtools/perf/hotQueries';
import { perfSummaryText, runPerfTest, timingText } from '@/devtools/perf/perfTest';
import type { SyntheticDataSummary } from '@/devtools/perf/syntheticData';
import { generateSyntheticData, syntheticDeps } from '@/devtools/perf/syntheticData';
import { SESSION_PAGE_SIZE } from '@/modules/health/exerciseHistoryRepository';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase } from '../../support/nodeSqlite';

/**
 * Passo 10c: 2 anos de dados sintéticos e as consultas das telas. O tempo real que importa é o do
 * aparelho (Configurações → Teste de desempenho); aqui se garante que cada consulta usa índice e
 * que nada ficou absurdamente lento.
 */
const NOW = new Date(2026, 11, 8, 12).getTime();
const DAYS = 730 + 8 * 7;

/** Leem a tabela inteira de propósito: tabelas pequenas por natureza (catálogos, medidas mensais). */
const FULL_READ_BY_DESIGN = new Set([
  'Treino: lista de exercícios',
  'Cargas: exercícios com variação (3 meses)',
  'Estudo: lista de disciplinas',
  'Medidas: histórico (5 por medida)',
  'Personagem: peso e cintura recentes',
  // Não lê tudo: anda no índice de data, do mais novo para trás, e para no LIMIT.
  'Personagem: últimos ganhos',
]);

interface Recorded {
  readonly query: string;
  readonly sql: string;
  readonly params: SqlParams | undefined;
}

let handle: TestDatabase;
let summary: SyntheticDataSummary;
let hot: HotQuery[];
const recorded: Recorded[] = [];
let current = '';

/** Grava cada leitura (SELECT) feita dentro de uma consulta medida, com o nome dela. */
function recording(inner: SqlExecutor): SqlExecutor {
  const keep = (sql: string, params: SqlParams | undefined) => {
    if (current !== '') recorded.push({ query: current, sql, params });
  };
  return {
    exec: (sql) => inner.exec(sql),
    run: (sql, params) => inner.run(sql, params),
    getAll: (sql, params) => {
      keep(sql, params);
      return inner.getAll(sql, params);
    },
    getFirst: (sql, params) => {
      keep(sql, params);
      return inner.getFirst(sql, params);
    },
  };
}

beforeAll(async () => {
  handle = await openMigratedTestDatabase();
  summary = await generateSyntheticData(handle.db, { now: NOW });
  const db: SqlDatabase = {
    ...recording(handle.db),
    transaction: (work) => handle.db.transaction((tx) => work(recording(tx))),
  };
  hot = await prepareHotQueries(syntheticDeps(db, NOW, 2));
  for (const query of hot) {
    current = query.name;
    await query.run();
  }
  current = '';
}, 60_000);

afterAll(() => handle.close());

describe('dados sintéticos de 2 anos', () => {
  it('têm o volume combinado: ~6 eventos por dia, treino e estudo 4x por semana, medidas mensais', async () => {
    const reviews = await handle.db.getFirst<{ n: number }>(
      `SELECT count(*) AS n FROM events WHERE kind = 'review'`,
    );
    const withoutReviews = summary.events - (reviews?.n ?? 0);
    expect(withoutReviews / DAYS).toBeGreaterThan(5.5);
    expect(withoutReviews / DAYS).toBeLessThan(7);

    const perKind = await handle.db.getAll<{ kind: string; n: number }>(
      `SELECT kind, count(*) AS n FROM events WHERE start_at < ? GROUP BY kind`,
      [NOW],
    );
    const count = (kind: string) => perKind.find((row) => row.kind === kind)?.n ?? 0;
    const weeks = 730 / 7;
    expect(count('workout') / weeks).toBeCloseTo(4, 0);
    expect(count('study_block') / weeks).toBeCloseTo(4, 0);
    expect(count('body_check')).toBeGreaterThanOrEqual(23);
    expect(count('body_check')).toBeLessThanOrEqual(25);

    // Treinos concluídos têm 6 exercícios x 3 séries; estudos concluídos, sessão e texto.
    expect(summary.workoutSets).toBeGreaterThan(5000);
    expect(summary.studySessions).toBe(
      count('study_block') + (await futureStudyBlocks()) + (reviews?.n ?? 0),
    );
    expect(summary.measurements).toBeGreaterThan(100);
  });

  it('têm 2 cards por bloco de estudo concluído, revisões quase diárias e uma pendente por tópico', async () => {
    const completedBlocks = await handle.db.getFirst<{ n: number }>(
      `SELECT count(*) AS n FROM events WHERE kind = 'study_block' AND status = 'completed'`,
    );
    expect(summary.flashcards).toBe(2 * (completedBlocks?.n ?? 0));
    expect(summary.reviewLogs).toBeGreaterThan(3 * summary.flashcards);

    const reviews = await handle.db.getAll<{ status: string; n: number }>(
      `SELECT e.status, count(*) AS n FROM events e WHERE e.kind = 'review' GROUP BY e.status`,
    );
    const count = (status: string) => reviews.find((row) => row.status === status)?.n ?? 0;
    expect(count('completed') / 730).toBeGreaterThan(1);
    expect(count('completed') / 730).toBeLessThanOrEqual(2);
    expect(count('scheduled')).toBe(2);
    const mastered = await handle.db.getFirst<{ n: number }>(
      `SELECT count(*) AS n FROM flashcards WHERE state = 'mastered'`,
    );
    expect(mastered?.n).toBeGreaterThan(0);
  });

  it('seguem 8 semanas à frente, como o app mantém', async () => {
    const last = await handle.db.getFirst<{ last: number }>(
      'SELECT max(start_at) AS last FROM events',
    );
    expect(last?.last).toBeGreaterThan(addDays(NOW, 7 * 7));
  });

  it('são os mesmos para a mesma semente', async () => {
    const other = await openMigratedTestDatabase();
    try {
      const again = await generateSyntheticData(other.db, { now: NOW });
      expect({ ...again, durationMs: 0 }).toEqual({ ...summary, durationMs: 0 });
    } finally {
      other.close();
    }
  }, 60_000);
});

async function futureStudyBlocks(): Promise<number> {
  const row = await handle.db.getFirst<{ n: number }>(
    `SELECT count(*) AS n FROM events WHERE kind = 'study_block' AND start_at >= ?`,
    [NOW],
  );
  return row?.n ?? 0;
}

describe('consultas das telas sobre 2 anos de dados', () => {
  it('todas foram exercitadas', () => {
    const exercised = new Set(recorded.map((entry) => entry.query));
    expect([...exercised].sort()).toEqual(hot.map((query) => query.name).sort());
  });

  it('usam índice (sem varrer tabela, sem índice automático)', async () => {
    const problems: string[] = [];
    for (const entry of recorded) {
      const plan = await handle.db.getAll<{ detail: string }>(
        `EXPLAIN QUERY PLAN ${entry.sql}`,
        entry.params,
      );
      // "SCAN (subquery-1)", ou "SCAN p" de uma CO-ROUTINE/MATERIALIZE p, leem o resultado
      // intermediário de uma subconsulta (já limitado por ela), não uma tabela.
      const coroutines = new Set(
        plan.map(({ detail }) => /^(?:CO-ROUTINE|MATERIALIZE) (\S+)$/.exec(detail)?.[1]),
      );
      for (const { detail } of plan) {
        const scanned = /^SCAN ([^(\s]\S*)$/.exec(detail)?.[1];
        const fullTableScan = scanned !== undefined && !coroutines.has(scanned);
        const fullIndexScan = /^SCAN \S+ USING (COVERING )?INDEX/.test(detail);
        if (
          fullTableScan ||
          detail.includes('AUTOMATIC') ||
          (fullIndexScan && !FULL_READ_BY_DESIGN.has(entry.query))
        ) {
          problems.push(`${entry.query}: ${detail}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  const reads = (query: string) => recorded.filter((entry) => entry.query === query);

  it('última sessão e histórico de medidas não crescem com o histórico', async () => {
    // Última sessão: desce pelo índice de eventos e para no primeiro treino com o exercício.
    const [previous] = reads('Treino: última sessão do exercício');
    if (previous === undefined) throw new Error('última sessão não foi exercitada');
    const plan = await handle.db.getAll<{ detail: string }>(
      `EXPLAIN QUERY PLAN ${previous.sql}`,
      previous.params,
    );
    expect(plan[0]?.detail).toMatch(/^SEARCH e USING INDEX idx_events_module_start/);

    // Histórico: o banco devolve no máximo 5 por medida, não as 147 medidas dos 2 anos.
    const [history] = reads('Medidas: histórico (5 por medida)');
    if (history === undefined) throw new Error('histórico não foi exercitado');
    const rows = await handle.db.getAll(history.sql, history.params);
    expect(rows.length).toBeLessThanOrEqual(5 * 7);
    expect(summary.measurements).toBeGreaterThan(5 * 7);
  });

  it('estado do personagem: só a última semana, pelos índices de conclusão e de XP', async () => {
    const entries = reads('Personagem: estado (7 dias)');
    expect(entries).toHaveLength(2); // os dados têm ritmo: lê também o XP da semana
    const plans = await Promise.all(
      entries.map(async (entry) =>
        (
          await handle.db.getAll<{ detail: string }>(
            `EXPLAIN QUERY PLAN ${entry.sql}`,
            entry.params,
          )
        ).map((row) => row.detail),
      ),
    );
    const searches = plans.map((plan) => plan.filter((detail) => detail.startsWith('SEARCH ')));
    expect(searches).toEqual([
      [
        'SEARCH events USING INDEX idx_events_completed (completed_at>? AND completed_at<?)',
        'SEARCH events USING INDEX idx_events_completed (completed_at<?)',
      ],
      ['SEARCH xp_ledger USING INDEX idx_xp_ledger_earned (earned_at>? AND earned_at<?)'],
    ]);

    const [completions] = entries;
    if (completions === undefined) throw new Error('as conclusões não foram lidas');
    const rows = await handle.db.getAll(completions.sql, completions.params);
    expect(rows.length).toBeGreaterThan(7);
    expect(rows.length).toBeLessThan(7 * 10);
    const ledger = await handle.db.getFirst<{ n: number }>('SELECT count(*) AS n FROM xp_ledger');
    expect(ledger?.n).toBeGreaterThan(4000);
  });

  it('histórico de cargas: guiado pelos treinos, uma página por vez', async () => {
    const plansOf = (query: string) =>
      Promise.all(
        reads(query).map(async (entry) =>
          (
            await handle.db.getAll<{ detail: string }>(
              `EXPLAIN QUERY PLAN ${entry.sql}`,
              entry.params,
            )
          ).map((row) => row.detail),
        ),
      );
    const SETS_BY_EVENT =
      /^SEARCH \S+ USING INDEX ux_workout_sets_event_order \(event_id=\? AND exercise_id=\?\)/;

    // Páginas: um comando só; descem pelos treinos a partir do cursor e param na 21ª sessão com o
    // exercício; o banco devolve uma linha por sessão, já resumida.
    for (const query of [
      'Cargas: sessões do exercício (página)',
      'Cargas: sessões de 1 ano atrás (página)',
    ]) {
      const plans = await plansOf(query);
      expect(plans).toHaveLength(1);
      const [plan] = plans;
      expect(plan?.[1]).toMatch(/^SEARCH e USING INDEX idx_events_module_start/);
      expect(plan?.filter((detail) => SETS_BY_EVENT.test(detail)).length).toBeGreaterThan(0);
      const [page] = reads(query);
      if (page === undefined) throw new Error(`${query} não foi exercitada`);
      const rows = await handle.db.getAll(page.sql, page.params);
      expect(rows).toHaveLength(SESSION_PAGE_SIZE + 1);
    }

    // Gráfico: só os treinos da janela de 1 ano, não os 2 anos.
    const [chart] = await plansOf('Cargas: gráfico de 1 ano');
    expect(chart?.[0]).toMatch(
      /^SEARCH p USING INDEX idx_events_module_start \(module_type=\? AND start_at>\? AND start_at<\?\)/,
    );
    expect(chart?.[1]).toMatch(SETS_BY_EVENT);

    // Lista: um comando; por exercício, desce pelos treinos da janela até achar a última e a
    // primeira sessão, e lê só as séries delas (nunca todas as séries do período).
    const overviewPlans = await plansOf('Cargas: exercícios com variação (3 meses)');
    expect(overviewPlans).toHaveLength(1);
    const [overview = []] = overviewPlans;
    expect(overview).toContain(
      'SEARCH e USING INDEX idx_events_module_start (module_type=? AND start_at>? AND start_at<?)',
    );
    expect(overview).toContain(
      'SEARCH s USING INDEX idx_workout_sets_exercise_time (exercise_id=?)',
    );
    const setReads = overview.filter((detail) =>
      /^SEARCH [a-z] USING INDEX ux_workout_sets/.test(detail),
    );
    expect(setReads.length).toBeGreaterThan(0);
    for (const detail of setReads) expect(detail).toMatch(SETS_BY_EVENT);

    // Séries: os três módulos (treino, medidas, estudo) num comando só.
    expect(reads('Séries: repetições com registros (semana)')).toHaveLength(1);

    // Recorde: lê as séries só deste exercício (sem índice por carga, de propósito: ~530 em 2 anos).
    const [record] = await plansOf('Cargas: recorde do exercício');
    expect(record?.[0]).toBe('SEARCH s USING INDEX idx_workout_sets_exercise_time (exercise_id=?)');
  });

  it(`cada uma fica bem abaixo de ${QUERY_TARGET_MS} ms`, async () => {
    const timings = await measureHotQueries(hot, 5);
    for (const timing of timings) {
      expect({ name: timing.name, slow: timing.medianMs >= QUERY_TARGET_MS }).toEqual({
        name: timing.name,
        slow: false,
      });
    }
  });
});

it('runPerfTest fecha o banco descartável mesmo quando falha', async () => {
  const closed: string[] = [];
  const scratch = await openMigratedTestDatabase();
  const failing = runPerfTest(
    async () => ({
      db: scratch.db,
      close: async () => {
        closed.push('closed');
        scratch.close();
      },
    }),
    NOW,
    (stage) => {
      if (stage === 'measuring') throw new Error('falha de propósito');
    },
  );
  await expect(failing).rejects.toThrow('falha de propósito');
  expect(closed).toEqual(['closed']);
}, 60_000);

it('runPerfTest mede todas as consultas e fecha o banco descartável no fim', async () => {
  const stages: string[] = [];
  let closed = false;
  const scratch = await openMigratedTestDatabase();
  const report = await runPerfTest(
    async () => ({
      db: scratch.db,
      close: async () => {
        closed = true;
        scratch.close();
      },
    }),
    NOW,
    (stage) => stages.push(stage),
  );
  expect(stages).toEqual(['opening', 'generating', 'measuring']);
  expect(report.timings.map((timing) => timing.name)).toEqual(hot.map((query) => query.name));
  expect(report.sizeBytes).toBeGreaterThan(0);
  expect(closed).toBe(true);
}, 60_000);

it('textos do resultado', () => {
  expect(
    perfSummaryText({
      data: {
        events: 4848,
        workoutSets: 6390,
        studySessions: 450,
        measurements: 147,
        flashcards: 724,
        reviewLogs: 6049,
        durationMs: 3240,
      },
      sizeBytes: 2.1 * 1024 * 1024,
      timings: [],
    }),
  ).toBe(
    '4.848 eventos · 6.390 séries de treino · 450 sessões de estudo · 147 medidas · ' +
      '724 flashcards · 6.049 respostas · gerado em 3,2 s · banco com 2,1 MB',
  );
  expect(timingText({ name: 'x', medianMs: 3.14, maxMs: 4 })).toBe('3,1 ms (máx. 4,0 ms)');
});
