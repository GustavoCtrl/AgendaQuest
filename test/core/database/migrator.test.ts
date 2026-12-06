import type { SqlDatabase } from '@/core/database/driver';
import type { Migration } from '@/core/database/migrations/migration';
import type { MigrationErrorCode } from '@/core/database/migrator';
import { checksumOf, MigrationError, runMigrations } from '@/core/database/migrator';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openTestDatabase } from '../../support/nodeSqlite';

const FIXED_NOW = 1_765_000_000_000;
const now = () => FIXED_NOW;

function migration(version: number, sql: string, extra: Partial<Migration> = {}): Migration {
  return { version, name: `m${version}`, sql, ...extra };
}

const CREATE_A = migration(1, 'CREATE TABLE a (id INTEGER PRIMARY KEY);');
const CREATE_B = migration(2, 'CREATE TABLE b (id INTEGER PRIMARY KEY);');

async function captureMigrationError(
  promise: Promise<unknown>,
  code: MigrationErrorCode,
  version?: number,
): Promise<MigrationError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MigrationError);
  const migrationError = error as MigrationError;
  expect(migrationError.code).toBe(code);
  if (version !== undefined) expect(migrationError.version).toBe(version);
  return migrationError;
}

async function tableNames(db: SqlDatabase): Promise<string[]> {
  const rows = await db.getAll<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  );
  return rows.map((row) => row.name);
}

async function appliedVersions(db: SqlDatabase): Promise<number[]> {
  const rows = await db.getAll<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version',
  );
  return rows.map((row) => row.version);
}

async function foreignKeysEnabled(db: SqlDatabase): Promise<boolean> {
  const row = await db.getFirst<{ foreign_keys: number }>('PRAGMA foreign_keys;');
  return row?.foreign_keys === 1;
}

describe('runMigrations', () => {
  let handle: TestDatabase;
  let db: SqlDatabase;

  beforeEach(() => {
    handle = openTestDatabase();
    db = handle.db;
  });

  afterEach(() => handle.close());

  it('aplica todas as migrations, em ordem, num banco novo e registra cada uma', async () => {
    const report = await runMigrations(db, [CREATE_A, CREATE_B], { now });

    expect(report).toEqual({
      fromVersion: 0,
      toVersion: 2,
      applied: [
        { version: 1, name: 'm1' },
        { version: 2, name: 'm2' },
      ],
    });
    expect(await tableNames(db)).toEqual(['a', 'b', 'schema_migrations']);
    expect(
      await db.getAll('SELECT version, name, checksum, applied_at FROM schema_migrations'),
    ).toEqual([
      { version: 1, name: 'm1', checksum: checksumOf(CREATE_A.sql), applied_at: FIXED_NOW },
      { version: 2, name: 'm2', checksum: checksumOf(CREATE_B.sql), applied_at: FIXED_NOW },
    ]);
  });

  it('é idempotente: rodar de novo não aplica nada', async () => {
    await runMigrations(db, [CREATE_A, CREATE_B]);
    const report = await runMigrations(db, [CREATE_A, CREATE_B]);

    expect(report).toEqual({ fromVersion: 2, toVersion: 2, applied: [] });
  });

  it('aplica apenas as migrations novas de uma atualização do app', async () => {
    await runMigrations(db, [CREATE_A]);
    const report = await runMigrations(db, [CREATE_A, CREATE_B]);

    expect(report.fromVersion).toBe(1);
    expect(report.applied).toEqual([{ version: 2, name: 'm2' }]);
  });

  it('recusa lista com lacuna de versão antes de tocar no banco', async () => {
    await captureMigrationError(
      runMigrations(db, [CREATE_A, migration(3, 'SELECT 1;')]),
      'INVALID_MIGRATION_LIST',
      3,
    );
    expect(await tableNames(db)).toEqual([]);
  });

  it('recusa migration com SQL vazio', async () => {
    await captureMigrationError(
      runMigrations(db, [migration(1, '   ')]),
      'INVALID_MIGRATION_LIST',
      1,
    );
  });

  it('exige foreign_keys ativo na conexão', async () => {
    // No SQLite (e no expo-sqlite) o padrão é OFF; o node:sqlite liga por padrão, então desligamos aqui.
    await db.exec('PRAGMA foreign_keys = OFF;');

    await captureMigrationError(runMigrations(db, [CREATE_A]), 'FOREIGN_KEYS_DISABLED');
    expect(await tableNames(db)).toEqual([]);
  });

  it('recusa banco com schema mais novo que o app (ex.: backup de versão futura)', async () => {
    await runMigrations(db, [CREATE_A, CREATE_B]);

    await captureMigrationError(runMigrations(db, [CREATE_A]), 'DATABASE_NEWER_THAN_APP', 2);
  });

  it('detecta migration publicada que foi editada', async () => {
    await runMigrations(db, [CREATE_A]);
    const edited = migration(1, 'CREATE TABLE a (id INTEGER PRIMARY KEY, extra TEXT);');

    await captureMigrationError(runMigrations(db, [edited]), 'CHECKSUM_MISMATCH', 1);
    await expect(runMigrations(db, [edited], { verifyChecksums: false })).resolves.toMatchObject({
      applied: [],
    });
  });

  it('detecta migration publicada que foi renomeada', async () => {
    await runMigrations(db, [CREATE_A]);

    await captureMigrationError(
      runMigrations(db, [{ ...CREATE_A, name: 'renamed' }]),
      'CHECKSUM_MISMATCH',
      1,
    );
  });

  it('detecta lacuna no histórico gravado', async () => {
    await runMigrations(db, [CREATE_A]);
    await db.run(
      'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (3, ?, ?, ?)',
      ['m3', 'x', FIXED_NOW],
    );

    await captureMigrationError(
      runMigrations(db, [CREATE_A, CREATE_B, migration(3, 'SELECT 1;')]),
      'CORRUPT_MIGRATION_HISTORY',
      3,
    );
  });

  it('reverte por inteiro a migration que falha e preserva as anteriores', async () => {
    const broken = migration(
      2,
      'CREATE TABLE b (id INTEGER PRIMARY KEY);\nINSERT INTO missing_table VALUES (1);',
    );

    const error = await captureMigrationError(
      runMigrations(db, [CREATE_A, broken]),
      'MIGRATION_FAILED',
      2,
    );

    // O erro do driver vem de fora do sandbox do Jest; por isso checamos a mensagem, não instanceof.
    expect(String(error.cause)).toMatch(/no such table: missing_table/);
    expect(await tableNames(db)).toEqual(['a', 'schema_migrations']);
    expect(await appliedVersions(db)).toEqual([1]);

    // Corrigida no próximo build, a migration é aplicada normalmente.
    await expect(runMigrations(db, [CREATE_A, CREATE_B])).resolves.toMatchObject({
      applied: [{ version: 2, name: 'm2' }],
    });
  });

  describe('migrations que reconstroem tabelas (rebuildsTables)', () => {
    const PARENT_AND_CHILD = migration(
      1,
      `CREATE TABLE parent (id INTEGER PRIMARY KEY);
       CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parent (id));
       INSERT INTO parent (id) VALUES (1);
       INSERT INTO child (id, parent_id) VALUES (10, 1);`,
    );
    // Procedimento oficial do SQLite para alterar uma tabela referenciada por FK.
    const REBUILD_PARENT_SQL = `
      CREATE TABLE parent_new (id INTEGER PRIMARY KEY, label TEXT NOT NULL DEFAULT '');
      INSERT INTO parent_new (id) SELECT id FROM parent;
      DROP TABLE parent;
      ALTER TABLE parent_new RENAME TO parent;`;

    beforeEach(async () => {
      await runMigrations(db, [PARENT_AND_CHILD]);
    });

    it('reconstrói uma tabela referenciada e reativa foreign_keys', async () => {
      const rebuild = migration(2, REBUILD_PARENT_SQL, { rebuildsTables: true });

      await runMigrations(db, [PARENT_AND_CHILD, rebuild]);

      expect(await db.getAll('SELECT id, label FROM parent')).toEqual([{ id: 1, label: '' }]);
      expect(await db.getAll('SELECT id, parent_id FROM child')).toEqual([
        { id: 10, parent_id: 1 },
      ]);
      expect(await foreignKeysEnabled(db)).toBe(true);
    });

    it('sem a flag, a mesma reconstrução falha (por isso a flag existe)', async () => {
      const rebuild = migration(2, REBUILD_PARENT_SQL);

      const error = await captureMigrationError(
        runMigrations(db, [PARENT_AND_CHILD, rebuild]),
        'MIGRATION_FAILED',
        2,
      );
      expect(String(error.cause)).toMatch(/FOREIGN KEY constraint failed/);
      expect(await appliedVersions(db)).toEqual([1]);
    });

    it('aborta e reverte se a reconstrução deixar FKs órfãs', async () => {
      const orphaning = migration(
        2,
        `${REBUILD_PARENT_SQL}\nINSERT INTO child (id, parent_id) VALUES (11, 999);`,
        { rebuildsTables: true },
      );

      await captureMigrationError(
        runMigrations(db, [PARENT_AND_CHILD, orphaning]),
        'FOREIGN_KEY_VIOLATION',
        2,
      );
      expect(await db.getAll('SELECT id FROM child ORDER BY id')).toEqual([{ id: 10 }]);
      expect(await appliedVersions(db)).toEqual([1]);
      expect(await foreignKeysEnabled(db)).toBe(true);
    });
  });
});

describe('checksumOf', () => {
  it('implementa FNV-1a 32 bits (vetores de referência)', () => {
    expect(checksumOf('')).toBe('fnv1a32:811c9dc5');
    expect(checksumOf('a')).toBe('fnv1a32:e40c292c');
    expect(checksumOf('foobar')).toBe('fnv1a32:bf9cf968');
  });

  it('muda com qualquer alteração no SQL', () => {
    expect(checksumOf('CREATE TABLE a (id);')).not.toBe(checksumOf('CREATE TABLE a (id) ;'));
  });
});
