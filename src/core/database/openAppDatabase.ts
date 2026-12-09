import type { DatabaseKey } from '../security/databaseKey';
import {
  DATABASE_KEY_BYTES,
  databaseKeyFromBytes,
  isDatabaseKey,
  sqlCipherKeyPragma,
} from '../security/databaseKey';
import type { SecretStore } from '../security/secretStore';
import type { SqlDatabase, SqlExecutor } from './driver';
import type { Migration } from './migrations/migration';
import type { MigrationReport } from './migrator';
import { MigrationError, runMigrations } from './migrator';
import { CONNECTION_PRAGMAS } from './pragmas';
import { createSqlDatabase } from './serializedDatabase';

/** Nome do segredo no Keystore/Keychain. O sufixo de versão permite mudar o formato no futuro. */
export const DATABASE_KEY_SECRET_NAME = 'agendaquest.database-key.v1';

export interface DatabaseConnection {
  /** Primitivas cruas da conexão; a fila é aplicada por createSqlDatabase. */
  readonly executor: SqlExecutor;
  close(): Promise<void>;
}

/** O que depende do aparelho. No app: expo-sqlite + expo-file-system. Nos testes: node:sqlite. */
export interface DatabasePlatform {
  databaseExists(): Promise<boolean>;
  /** Abre ou cria o arquivo sem executar nenhum comando: o primeiro precisa ser o PRAGMA key. */
  openConnection(): Promise<DatabaseConnection>;
  /** Renomeia o arquivo (e -wal/-shm) para `<nome>.<suffix>`. Nunca apaga. Retorna o novo nome. */
  quarantineDatabase(suffix: string): Promise<string>;
}

export interface DatabaseOpenDeps {
  readonly platform: DatabasePlatform;
  readonly secrets: SecretStore;
  /** Gerador criptográfico. Nunca um que caia para Math.random. */
  readonly randomBytes: (length: number) => Promise<Uint8Array>;
  readonly migrations: readonly Migration[];
  readonly verifyChecksums: boolean;
  readonly now?: () => number;
}

export type DatabaseOpenErrorCode =
  /** Keystore/Keychain inacessível, ou a chave nova não persistiu. */
  | 'SECRET_STORE_FAILED'
  /** Existe um banco, mas não há chave (ex.: aparelho restaurado de backup do sistema). */
  | 'KEY_MISSING'
  /** Build sem SQLCipher: o PRAGMA key seria ignorado e os dados ficariam em texto puro. */
  | 'ENCRYPTION_UNAVAILABLE'
  /** A chave deste aparelho não abre o arquivo. */
  | 'DATABASE_UNREADABLE'
  | 'MIGRATION_FAILED'
  | 'UNEXPECTED';

export class DatabaseOpenError extends Error {
  readonly code: DatabaseOpenErrorCode;

  constructor(code: DatabaseOpenErrorCode, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'DatabaseOpenError';
    this.code = code;
  }
}

export function asDatabaseOpenError(error: unknown): DatabaseOpenError {
  if (error instanceof DatabaseOpenError) return error;
  if (error instanceof MigrationError) {
    return new DatabaseOpenError('MIGRATION_FAILED', error.message, error);
  }
  const message = error instanceof Error ? error.message : String(error);
  return new DatabaseOpenError('UNEXPECTED', message, error);
}

/** Casos em que o usuário pode começar um banco novo; o arquivo atual vai para quarentena, não é apagado. */
export function canStartFresh(error: DatabaseOpenError): boolean {
  return error.code === 'KEY_MISSING' || error.code === 'DATABASE_UNREADABLE';
}

export interface AppDatabase {
  readonly db: SqlDatabase;
  readonly migration: MigrationReport;
  /** Versão do SQLCipher reportada pela conexão: prova de que a criptografia está ativa. */
  readonly cipherVersion: string;
  close(): Promise<void>;
}

/**
 * Abre o banco do app:
 * chave (SecureStore) → conexão → PRAGMA key → confere SQLCipher e chave → pragmas → migrations.
 * Qualquer falha vira DatabaseOpenError e a conexão é fechada.
 */
export async function openAppDatabase(deps: DatabaseOpenDeps): Promise<AppDatabase> {
  try {
    const key = await resolveDatabaseKey(deps);
    const connection = await deps.platform.openConnection();
    try {
      const cipherVersion = await unlock(connection.executor, key);
      for (const pragma of CONNECTION_PRAGMAS) await connection.executor.exec(pragma);
      const db = createSqlDatabase(connection.executor);
      const migration = await runMigrations(db, deps.migrations, {
        verifyChecksums: deps.verifyChecksums,
        now: deps.now,
      });
      return { db, migration, cipherVersion, close: () => connection.close() };
    } catch (error) {
      await connection.close().catch(() => undefined);
      throw error;
    }
  } catch (error) {
    throw asDatabaseOpenError(error);
  }
}

/**
 * Banco descartável e criptografado (teste de desempenho do Passo 10c): a mesma abertura do banco
 * do app (PRAGMA key, conferência do SQLCipher, pragmas, migrations) com uma chave que quem chama
 * gera e não guarda. Não fecha a conexão se falhar: isso fica com quem a abriu.
 */
export async function openEphemeralDatabase(
  connection: DatabaseConnection,
  key: DatabaseKey,
  migrations: readonly Migration[],
): Promise<SqlDatabase> {
  await unlock(connection.executor, key);
  for (const pragma of CONNECTION_PRAGMAS) await connection.executor.exec(pragma);
  const db = createSqlDatabase(connection.executor);
  await runMigrations(db, migrations);
  return db;
}

async function resolveDatabaseKey(deps: DatabaseOpenDeps): Promise<DatabaseKey> {
  const stored = await readStoredKey(deps.secrets);
  if (stored !== null) return stored;

  if (await deps.platform.databaseExists()) {
    // Gerar outra chave aqui tornaria o banco existente ilegível para sempre.
    throw new DatabaseOpenError(
      'KEY_MISSING',
      'A database file exists but its key is not in secure storage on this device.',
    );
  }

  const key = databaseKeyFromBytes(await deps.randomBytes(DATABASE_KEY_BYTES));
  try {
    await deps.secrets.set(DATABASE_KEY_SECRET_NAME, key);
  } catch (error) {
    throw new DatabaseOpenError(
      'SECRET_STORE_FAILED',
      'Could not save the new database key to secure storage.',
      error,
    );
  }
  // O banco só é criado depois de comprovado que a chave persistiu; senão os dados nasceriam irrecuperáveis.
  if ((await readStoredKey(deps.secrets)) !== key) {
    throw new DatabaseOpenError(
      'SECRET_STORE_FAILED',
      'The new database key could not be read back from secure storage.',
    );
  }
  return key;
}

async function readStoredKey(secrets: SecretStore): Promise<DatabaseKey | null> {
  let value: string | null;
  try {
    value = await secrets.get(DATABASE_KEY_SECRET_NAME);
  } catch (error) {
    throw new DatabaseOpenError(
      'SECRET_STORE_FAILED',
      'Could not read the database key from secure storage.',
      error,
    );
  }
  if (value === null) return null;
  if (!isDatabaseKey(value)) {
    throw new DatabaseOpenError('SECRET_STORE_FAILED', 'The stored database key is malformed.');
  }
  return value;
}

async function unlock(executor: SqlExecutor, key: DatabaseKey): Promise<string> {
  await executor.exec(sqlCipherKeyPragma(key));

  const row = await executor.getFirst<{ readonly cipher_version?: unknown }>(
    'PRAGMA cipher_version;',
  );
  const cipherVersion = typeof row?.cipher_version === 'string' ? row.cipher_version : '';
  if (cipherVersion === '') {
    throw new DatabaseOpenError(
      'ENCRYPTION_UNAVAILABLE',
      'SQLCipher is not compiled into this build; refusing to store data unencrypted.',
    );
  }

  try {
    // Primeira leitura de página: falha aqui se a chave não abre o arquivo.
    await executor.getFirst('SELECT count(*) AS n FROM sqlite_master;');
  } catch (error) {
    throw new DatabaseOpenError(
      'DATABASE_UNREADABLE',
      'The database file cannot be decrypted with the key stored on this device.',
      error,
    );
  }
  return cipherVersion;
}

export interface DatabaseSession {
  /**
   * Abre uma única vez por execução do app; chamadas concorrentes recebem a mesma abertura.
   * Isso também impede duas aberturas simultâneas de gerarem duas chaves no primeiro uso.
   * Após uma falha, a próxima chamada tenta de novo.
   */
  get(): Promise<AppDatabase>;
  /**
   * Após KEY_MISSING ou DATABASE_UNREADABLE: move o arquivo atual para quarentena (sem apagar),
   * para que a próxima abertura crie um banco novo. Retorna o nome do arquivo em quarentena.
   */
  startFresh(): Promise<string>;
}

export function createDatabaseSession(deps: DatabaseOpenDeps): DatabaseSession {
  let opening: Promise<AppDatabase> | null = null;
  const now = deps.now ?? Date.now;

  return {
    get() {
      opening ??= openAppDatabase(deps).catch((error: unknown) => {
        opening = null;
        throw error;
      });
      return opening;
    },
    async startFresh() {
      if (opening !== null) {
        throw new Error(
          'startFresh() is only allowed after a failed open, never on an open database.',
        );
      }
      const stamp = new Date(now()).toISOString().replace(/[:.]/g, '-');
      return deps.platform.quarantineDatabase(`unreadable-${stamp}`);
    },
  };
}
