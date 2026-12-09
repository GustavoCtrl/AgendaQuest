import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SqlExecutor } from '@/core/database/driver';
import {
  createMaintenanceRunner,
  isMaintenanceDue,
  MAINTENANCE_INTERVAL_MS,
  runMaintenance,
} from '@/core/database/maintenance';
import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';
import { isAppError } from '@/core/errors';
import { createSettingsRepository } from '@/core/settings/settingsRepository';
import type { MaintenanceReport } from '@/core/settings/types';

import type { ManualClock } from '../../support/manualClock';
import { createManualClock } from '../../support/manualClock';
import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase, openTestDatabase } from '../../support/nodeSqlite';

let directory: string;
/** Aberto por cada teste que usa banco; fechado no afterEach. */
let handle: TestDatabase | undefined;
let clock: ManualClock;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'agendaquest-maintenance-'));
  clock = createManualClock();
});
afterEach(() => {
  handle?.close();
  handle = undefined;
  rmSync(directory, { recursive: true, force: true });
});

/** Banco em ARQUIVO (WAL e auto_vacuum de verdade) com muitas páginas que ficaram livres. */
async function fileDatabaseWithFreePages(): Promise<TestDatabase> {
  const opened = openTestDatabase({ path: join(directory, 'app.db') });
  await runMigrations(opened.db, MIGRATIONS);
  const padding = 'x'.repeat(4000);
  await opened.db.transaction(async (tx) => {
    for (let i = 0; i < 400; i += 1) {
      await tx.run(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, 0)`, [
        `test.${i}`,
        JSON.stringify(padding),
      ]);
    }
  });
  // Só para o teste: o app nunca apaga linhas de verdade.
  await opened.db.run(`DELETE FROM app_settings WHERE key LIKE 'test.%'`);
  return opened;
}

async function pragma(db: SqlExecutor, name: string): Promise<number> {
  const row = await db.getFirst<Record<string, number>>(`PRAGMA ${name};`);
  return Object.values(row!)[0]!;
}

describe('runMaintenance', () => {
  it('devolve páginas livres (até 256 por vez), encolhe o arquivo e esvazia o WAL', async () => {
    handle = await fileDatabaseWithFreePages();
    const freeBefore = await pragma(handle.db, 'freelist_count');
    expect(freeBefore).toBeGreaterThan(256);

    const report = await runMaintenance(handle.db, clock);
    expect(report).toEqual({
      at: clock.now(),
      durationMs: 0,
      freedPages: 256,
      freePagesLeft: freeBefore - 256,
      sizeBytes: (await pragma(handle.db, 'page_count')) * (await pragma(handle.db, 'page_size')),
    });

    // As próximas execuções terminam o serviço.
    const second = await runMaintenance(handle.db, clock);
    expect(second.freedPages).toBe(freeBefore - 256);
    expect(second.freePagesLeft).toBe(0);
    expect(second.sizeBytes).toBeLessThan(report.sizeBytes);
  });

  it('não mexe nos dados', async () => {
    handle = await fileDatabaseWithFreePages();
    await handle.db.run(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('agenda.weekStartsOn', '1', 0)`,
    );
    await runMaintenance(handle.db, clock);
    const settings = createSettingsRepository({ db: handle.db, clock });
    expect(await settings.get('agenda.weekStartsOn')).toBe(1);
  });

  it('aceita o PRAGMA page_size do SQLCipher (outra coluna, número em texto)', async () => {
    handle = await openMigratedTestDatabase();
    const real = handle.db;
    const sqlcipherLike: SqlExecutor = {
      exec: (sql) => real.exec(sql),
      run: (sql, params) => real.run(sql, params),
      getAll: (sql, params) => real.getAll(sql, params),
      getFirst: <Row>(sql: string, params?: Parameters<SqlExecutor['getFirst']>[1]) =>
        sql === 'PRAGMA page_size;'
          ? Promise.resolve({ cipher_page_size: '4096' } as Row)
          : real.getFirst<Row>(sql, params),
    };
    const report = await runMaintenance(sqlcipherLike, clock);
    expect(report.sizeBytes).toBe((await pragma(real, 'page_count')) * 4096);
  });
});

it('isMaintenanceDue: nunca rodou, passou 6 h ou relógio voltou → sim', () => {
  const last = { at: 1_000_000_000, durationMs: 1, freedPages: 0, freePagesLeft: 0, sizeBytes: 1 };
  expect(isMaintenanceDue(null, 0)).toBe(true);
  expect(isMaintenanceDue(last, last.at + MAINTENANCE_INTERVAL_MS - 1)).toBe(false);
  expect(isMaintenanceDue(last, last.at + MAINTENANCE_INTERVAL_MS)).toBe(true);
  expect(isMaintenanceDue(last, last.at - 1)).toBe(true);
});

describe('createMaintenanceRunner', () => {
  async function setup() {
    handle = await openMigratedTestDatabase();
    const settings = createSettingsRepository({ db: handle.db, clock });
    const runner = createMaintenanceRunner({ db: handle.db, clock, settings });
    return { settings, runner };
  }

  it('roda, grava o resultado e só roda de novo depois de 6 h', async () => {
    const { settings, runner } = await setup();
    const first = await runner.run();
    expect(first).not.toBeNull();
    expect(await settings.get('maintenance.lastRun')).toEqual(first);

    clock.advance(MAINTENANCE_INTERVAL_MS - 1);
    expect(await runner.run()).toBeNull();
    clock.advance(1);
    expect((await runner.run())?.at).toBe(clock.now());
  });

  it('force roda mesmo antes de 6 h', async () => {
    const { runner } = await setup();
    await runner.run();
    clock.advance(60_000);
    expect((await runner.run({ force: true }))?.at).toBe(clock.now());
  });

  it('duas chamadas juntas fazem uma execução só', async () => {
    const { runner } = await setup();
    const [a, b] = await Promise.all([runner.run(), runner.run()]);
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(await runner.run()).toBeNull();
  });
});

it('maintenance.lastRun recusa um resultado malformado', async () => {
  handle = await openMigratedTestDatabase();
  const settings = createSettingsRepository({ db: handle.db, clock });
  const bad = { at: 1, durationMs: -1 } as unknown as MaintenanceReport;
  const error = await settings.set('maintenance.lastRun', bad).catch((e: unknown) => e);
  expect(isAppError(error, 'validation')).toBe(true);
});
