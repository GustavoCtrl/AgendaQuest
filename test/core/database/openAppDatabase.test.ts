import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '@/core/database/migrations';
import type { AppDatabase, DatabaseOpenDeps } from '@/core/database/openAppDatabase';
import {
  DATABASE_KEY_SECRET_NAME,
  DatabaseOpenError,
  canStartFresh,
  createDatabaseSession,
  openAppDatabase,
} from '@/core/database/openAppDatabase';
import { MigrationError } from '@/core/database/migrator';
import { sqlCipherKeyPragma } from '@/core/security/databaseKey';
import type { DatabaseKey } from '@/core/security/databaseKey';

import {
  FAKE_CIPHER_VERSION,
  FAKE_DATABASE_FILE,
  FakeCipherPlatform,
  MemorySecretStore,
  tablesInFile,
} from '../../support/fakeDevice';

const FIXED_NOW = Date.UTC(2026, 11, 6, 10, 30, 0, 0);

interface Harness {
  readonly platform: FakeCipherPlatform;
  readonly secrets: MemorySecretStore;
  readonly randomBytes: jest.Mock<Promise<Uint8Array>, [number]>;
  readonly deps: DatabaseOpenDeps;
}

let directory: string;
const openDatabases: AppDatabase[] = [];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'agendaquest-open-'));
});

afterEach(async () => {
  for (const database of openDatabases.splice(0)) await database.close();
  rmSync(directory, { recursive: true, force: true });
});

/** Bytes pseudoaleatórios distintos por chamada (o teste não precisa de entropia real). */
function sequentialRandomBytes(): jest.Mock<Promise<Uint8Array>, [number]> {
  let call = 0;
  return jest.fn(async (length: number) => {
    call += 1;
    return Uint8Array.from({ length }, (_, index) => (index * 7 + call * 31 + 1) % 256);
  });
}

function createHarness(
  options: { cipherAvailable?: boolean; migrations?: DatabaseOpenDeps['migrations'] } = {},
): Harness {
  const platform = new FakeCipherPlatform(directory, { cipherAvailable: options.cipherAvailable });
  const secrets = new MemorySecretStore();
  const randomBytes = sequentialRandomBytes();
  return {
    platform,
    secrets,
    randomBytes,
    deps: {
      platform,
      secrets,
      randomBytes,
      migrations: options.migrations ?? MIGRATIONS,
      verifyChecksums: true,
      now: () => FIXED_NOW,
    },
  };
}

async function open(deps: DatabaseOpenDeps): Promise<AppDatabase> {
  const database = await openAppDatabase(deps);
  openDatabases.push(database);
  return database;
}

async function openAndClose(deps: DatabaseOpenDeps): Promise<void> {
  const database = await openAppDatabase(deps);
  await database.close();
}

async function expectOpenError(
  promise: Promise<unknown>,
  code: DatabaseOpenError['code'],
): Promise<DatabaseOpenError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(DatabaseOpenError);
  const openError = error as DatabaseOpenError;
  expect(openError.code).toBe(code);
  return openError;
}

function storedKey(secrets: MemorySecretStore): string | undefined {
  return secrets.values.get(DATABASE_KEY_SECRET_NAME);
}

describe('openAppDatabase: primeira abertura', () => {
  it('gera a chave, guarda no SecureStore, cria o banco cifrado e aplica as migrations', async () => {
    const { platform, secrets, randomBytes, deps } = createHarness();

    const database = await open(deps);

    expect(randomBytes).toHaveBeenCalledTimes(1);
    expect(randomBytes).toHaveBeenCalledWith(32);
    const key = storedKey(secrets);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(platform.fileKey()).toBe(key);
    expect(database.cipherVersion).toBe(FAKE_CIPHER_VERSION);
    expect(database.migration).toEqual({
      fromVersion: 0,
      toVersion: LATEST_SCHEMA_VERSION,
      applied: MIGRATIONS.map(({ version, name }) => ({ version, name })),
    });
    await expect(database.db.getFirst('SELECT count(*) AS n FROM events')).resolves.toEqual({
      n: 0,
    });
  });

  it('o PRAGMA key é o primeiro comando da conexão, seguido da checagem do SQLCipher', async () => {
    const { platform, secrets, deps } = createHarness();

    await open(deps);

    const statements = platform.connections[0] ?? [];
    expect(statements[0]).toBe(sqlCipherKeyPragma(storedKey(secrets) as DatabaseKey));
    expect(statements[1]).toBe('PRAGMA cipher_version;');
    expect(statements.filter((sql) => sql.startsWith('PRAGMA key'))).toHaveLength(1);
  });

  it('aplica os pragmas de conexão (a conexão do aparelho começa com foreign_keys desligado)', async () => {
    const { deps } = createHarness();

    const { db } = await open(deps);

    await expect(db.getFirst('PRAGMA foreign_keys')).resolves.toEqual({ foreign_keys: 1 });
    await expect(db.getFirst('PRAGMA journal_mode')).resolves.toEqual({ journal_mode: 'wal' });
    await expect(db.getFirst('PRAGMA synchronous')).resolves.toEqual({ synchronous: 2 });
    await expect(db.getFirst('PRAGMA busy_timeout')).resolves.toEqual({ timeout: 5000 });
  });

  it('o banco aberto aceita transações na mesma conexão (FK vale dentro delas)', async () => {
    const { db } = await open(createHarness().deps);

    const failure = db.transaction(async (tx) => {
      await tx.run(
        "INSERT INTO study_topics (id, subject_id, title, created_at, updated_at) VALUES ('t1', 'inexistente', 'x', 1, 1)",
      );
    });

    await expect(failure).rejects.toThrow(/FOREIGN KEY/);
    await expect(db.getFirst('SELECT count(*) AS n FROM study_topics')).resolves.toEqual({ n: 0 });
  });
});

describe('openAppDatabase: aberturas seguintes', () => {
  it('reaproveita a chave guardada, sem gerar outra e sem reaplicar migrations', async () => {
    const { secrets, randomBytes, deps } = createHarness();
    await openAndClose(deps);
    const key = storedKey(secrets);

    const database = await open(deps);

    expect(randomBytes).toHaveBeenCalledTimes(1);
    expect(storedKey(secrets)).toBe(key);
    expect(database.migration).toEqual({
      fromVersion: LATEST_SCHEMA_VERSION,
      toVersion: LATEST_SCHEMA_VERSION,
      applied: [],
    });
  });

  it('KEY_MISSING: banco existe sem chave; não gera chave nova nem toca no arquivo', async () => {
    const { platform, secrets, randomBytes, deps } = createHarness();
    await openAndClose(deps);
    const originalKey = platform.fileKey();
    secrets.values.clear();

    const error = await expectOpenError(openAppDatabase(deps), 'KEY_MISSING');

    expect(canStartFresh(error)).toBe(true);
    expect(randomBytes).toHaveBeenCalledTimes(1);
    expect(secrets.values.size).toBe(0);
    expect(platform.connections).toHaveLength(1);
    expect(platform.fileKey()).toBe(originalKey);
    expect(tablesInFile(platform.databasePath)).toContain('events');
  });

  it('DATABASE_UNREADABLE: a chave guardada não abre o arquivo; a conexão é fechada', async () => {
    const { platform, secrets, deps } = createHarness();
    await openAndClose(deps);
    secrets.values.set(DATABASE_KEY_SECRET_NAME, 'ee'.repeat(32));

    const error = await expectOpenError(openAppDatabase(deps), 'DATABASE_UNREADABLE');

    expect(canStartFresh(error)).toBe(true);
    expect(String(error.cause)).toMatch(/file is not a database/);
    expect(platform.closedConnections).toBe(2);
    expect(tablesInFile(platform.databasePath)).toContain('events');
  });
});

describe('openAppDatabase: proteções', () => {
  it('ENCRYPTION_UNAVAILABLE: sem SQLCipher no build, nada é gravado no arquivo', async () => {
    const { platform, deps } = createHarness({ cipherAvailable: false });

    const error = await expectOpenError(openAppDatabase(deps), 'ENCRYPTION_UNAVAILABLE');

    expect(canStartFresh(error)).toBe(false);
    expect(platform.connections[0]).toHaveLength(2);
    expect(platform.closedConnections).toBe(1);
    expect(tablesInFile(platform.databasePath)).toEqual([]);
  });

  it('SECRET_STORE_FAILED: Keystore aceita a escrita mas não persiste; o banco não é criado', async () => {
    const { platform, secrets, deps } = createHarness();
    secrets.dropWrites = true;

    const error = await expectOpenError(openAppDatabase(deps), 'SECRET_STORE_FAILED');

    expect(error.message).toMatch(/read back/);
    expect(platform.connections).toHaveLength(0);
    expect(existsSync(platform.databasePath)).toBe(false);
  });

  it('SECRET_STORE_FAILED: falha ao gravar a chave nova; o banco não é criado', async () => {
    const { platform, secrets, deps } = createHarness();
    secrets.failWrites = true;

    const error = await expectOpenError(openAppDatabase(deps), 'SECRET_STORE_FAILED');

    expect(String(error.cause)).toMatch(/keystore unavailable/);
    expect(platform.connections).toHaveLength(0);
    expect(existsSync(platform.databasePath)).toBe(false);
  });

  it('SECRET_STORE_FAILED: falha ao ler a chave não é confundida com "sem chave"', async () => {
    const { secrets, randomBytes, deps } = createHarness();
    secrets.failReads = true;

    await expectOpenError(openAppDatabase(deps), 'SECRET_STORE_FAILED');

    expect(randomBytes).not.toHaveBeenCalled();
  });

  it('SECRET_STORE_FAILED: chave guardada malformada é preservada, não sobrescrita', async () => {
    const { secrets, randomBytes, deps } = createHarness();
    secrets.values.set(DATABASE_KEY_SECRET_NAME, 'not-a-key');

    await expectOpenError(openAppDatabase(deps), 'SECRET_STORE_FAILED');

    expect(storedKey(secrets)).toBe('not-a-key');
    expect(randomBytes).not.toHaveBeenCalled();
  });

  it('gerador que devolve só zeros não vira chave', async () => {
    const { platform, secrets, deps } = createHarness();

    await expectOpenError(
      openAppDatabase({ ...deps, randomBytes: async (length) => new Uint8Array(length) }),
      'UNEXPECTED',
    );

    expect(secrets.values.size).toBe(0);
    expect(platform.connections).toHaveLength(0);
  });

  it('MIGRATION_FAILED: migration quebrada desfaz a transação e fecha a conexão', async () => {
    const broken = { version: 2, name: 'broken', sql: 'CREATE TABLE broken (;' };
    const { platform, deps } = createHarness({ migrations: [...MIGRATIONS, broken] });

    const error = await expectOpenError(openAppDatabase(deps), 'MIGRATION_FAILED');

    expect(error.cause).toBeInstanceOf(MigrationError);
    expect(platform.closedConnections).toBe(1);
    expect(tablesInFile(platform.databasePath)).not.toContain('broken');
  });
});

describe('createDatabaseSession', () => {
  it('aberturas concorrentes compartilham uma única abertura e uma única chave', async () => {
    const { platform, randomBytes, deps } = createHarness();
    const session = createDatabaseSession(deps);

    const [a, b] = await Promise.all([session.get(), session.get()]);
    openDatabases.push(a);

    expect(a).toBe(b);
    expect(randomBytes).toHaveBeenCalledTimes(1);
    expect(platform.connections).toHaveLength(1);
  });

  it('depois de uma falha, a próxima chamada tenta de novo', async () => {
    const { secrets, deps } = createHarness();
    const session = createDatabaseSession(deps);
    secrets.failReads = true;
    await expectOpenError(session.get(), 'SECRET_STORE_FAILED');

    secrets.failReads = false;
    const database = await session.get();
    openDatabases.push(database);

    expect(database.migration.toVersion).toBe(LATEST_SCHEMA_VERSION);
  });

  it('startFresh após KEY_MISSING: arquivo vai para quarentena e um banco novo é criado', async () => {
    const { platform, secrets, randomBytes, deps } = createHarness();
    await openAndClose(deps);
    const oldKey = storedKey(secrets);
    secrets.values.clear();
    const session = createDatabaseSession(deps);
    await expectOpenError(session.get(), 'KEY_MISSING');

    const quarantined = await session.startFresh();
    const database = await session.get();
    openDatabases.push(database);

    expect(quarantined).toBe(`${FAKE_DATABASE_FILE}.unreadable-2026-12-06T10-30-00-000Z`);
    const quarantinedPath = join(directory, quarantined);
    expect(tablesInFile(quarantinedPath)).toContain('events');
    expect(existsSync(`${quarantinedPath}.cipher-key`)).toBe(true);
    expect(randomBytes).toHaveBeenCalledTimes(2);
    expect(storedKey(secrets)).not.toBe(oldKey);
    expect(database.migration.fromVersion).toBe(0);
  });

  it('startFresh após DATABASE_UNREADABLE: o banco novo usa a chave que já está guardada', async () => {
    const { platform, secrets, randomBytes, deps } = createHarness();
    await openAndClose(deps);
    secrets.values.set(DATABASE_KEY_SECRET_NAME, 'ee'.repeat(32));
    const session = createDatabaseSession(deps);
    await expectOpenError(session.get(), 'DATABASE_UNREADABLE');

    await session.startFresh();
    const database = await session.get();
    openDatabases.push(database);

    expect(randomBytes).toHaveBeenCalledTimes(1);
    expect(platform.fileKey()).toBe('ee'.repeat(32));
    expect(database.migration.fromVersion).toBe(0);
  });

  it('startFresh é recusado com o banco aberto', async () => {
    const { platform, deps } = createHarness();
    const session = createDatabaseSession(deps);
    openDatabases.push(await session.get());

    await expect(session.startFresh()).rejects.toThrow(/only allowed after a failed open/);
    expect(existsSync(platform.databasePath)).toBe(true);
  });
});
