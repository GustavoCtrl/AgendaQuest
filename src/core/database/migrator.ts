import type { SqlDatabase, SqlExecutor } from './driver';
import type { Migration } from './migrations/migration';

export type MigrationErrorCode =
  | 'INVALID_MIGRATION_LIST'
  | 'FOREIGN_KEYS_DISABLED'
  | 'CORRUPT_MIGRATION_HISTORY'
  | 'DATABASE_NEWER_THAN_APP'
  | 'CHECKSUM_MISMATCH'
  | 'FOREIGN_KEY_VIOLATION'
  | 'MIGRATION_FAILED';

export class MigrationError extends Error {
  readonly code: MigrationErrorCode;
  /** Versão da migration envolvida, quando houver. */
  readonly version: number | null;

  constructor(
    code: MigrationErrorCode,
    message: string,
    version: number | null = null,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    // Garante `instanceof` mesmo se a classe for transpilada para ES5.
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'MigrationError';
    this.code = code;
    this.version = version;
  }
}

export interface MigrateOptions {
  /**
   * Compara nome e checksum das migrations já aplicadas com as do bundle e falha se divergirem
   * (sinal de que alguém editou uma migration publicada). Recomendado: `__DEV__`.
   */
  readonly verifyChecksums?: boolean;
  /** Relógio injetável para testes. */
  readonly now?: () => number;
}

export interface MigrationReport {
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly applied: readonly Pick<Migration, 'version' | 'name'>[];
}

/** Tabela de controle. Fica fora das migrations numeradas porque registra todas elas. */
const SCHEMA_MIGRATIONS_DDL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY NOT NULL CHECK (version >= 1),
  name       TEXT    NOT NULL,
  checksum   TEXT    NOT NULL,
  applied_at INTEGER NOT NULL
);`;

interface AppliedMigrationRow {
  readonly version: number;
  readonly name: string;
  readonly checksum: string;
}

interface ForeignKeyViolationRow {
  readonly table: string;
  readonly rowid: number | null;
  readonly parent: string;
  readonly fkid: number;
}

/**
 * Aplica as migrations pendentes em ordem, cada uma em sua própria transação.
 *
 * Pré-requisito: conexão aberta com `PRAGMA key` (SQLCipher) e CONNECTION_PRAGMAS já aplicados.
 * Se uma migration falha, ela é revertida, as anteriores permanecem e o erro é lançado:
 * o app não deve continuar com um schema diferente do esperado pelo código.
 */
export async function runMigrations(
  db: SqlDatabase,
  migrations: readonly Migration[],
  options: MigrateOptions = {},
): Promise<MigrationReport> {
  const verifyChecksums = options.verifyChecksums ?? true;
  const now = options.now ?? Date.now;

  assertValidMigrationList(migrations);
  await assertForeignKeysEnabled(db);
  await db.exec(SCHEMA_MIGRATIONS_DDL);

  const applied = await db.getAll<AppliedMigrationRow>(
    'SELECT version, name, checksum FROM schema_migrations ORDER BY version',
  );

  applied.forEach((row, index) => {
    if (row.version !== index + 1) {
      throw new MigrationError(
        'CORRUPT_MIGRATION_HISTORY',
        `schema_migrations has a gap: found version ${row.version} at position ${index + 1}.`,
        row.version,
      );
    }
  });

  const fromVersion = applied.length;
  const toVersion = migrations.length;

  if (fromVersion > toVersion) {
    throw new MigrationError(
      'DATABASE_NEWER_THAN_APP',
      `Database schema is v${fromVersion}, but this app build only knows up to v${toVersion}.`,
      fromVersion,
    );
  }

  if (verifyChecksums) {
    applied.forEach((row, index) => {
      const bundled = migrations[index];
      if (bundled === undefined) return; // impossível: fromVersion <= toVersion
      if (row.name !== bundled.name || row.checksum !== checksumOf(bundled.sql)) {
        throw new MigrationError(
          'CHECKSUM_MISMATCH',
          `Applied migration v${row.version} (${row.name}) differs from the bundled one (${bundled.name}). ` +
            'Published migrations must never be edited; create a new one instead.',
          row.version,
        );
      }
    });
  }

  const pending = migrations.slice(fromVersion);
  for (const migration of pending) {
    await applyMigration(db, migration, now);
  }

  return {
    fromVersion,
    toVersion,
    applied: pending.map(({ version, name }) => ({ version, name })),
  };
}

async function applyMigration(
  db: SqlDatabase,
  migration: Migration,
  now: () => number,
): Promise<void> {
  const rebuildsTables = migration.rebuildsTables === true;

  // foreign_keys é ignorado dentro de transação: precisa ser desligado antes do BEGIN.
  if (rebuildsTables) await db.exec('PRAGMA foreign_keys = OFF;');
  try {
    await db.transaction(async (tx) => {
      await tx.exec(migration.sql);

      if (rebuildsTables) {
        const violations = await tx.getAll<ForeignKeyViolationRow>('PRAGMA foreign_key_check;');
        if (violations.length > 0) {
          const tables = [...new Set(violations.map((v) => v.table))].join(', ');
          throw new MigrationError(
            'FOREIGN_KEY_VIOLATION',
            `Migration v${migration.version} (${migration.name}) left ${violations.length} foreign key violation(s) in: ${tables}.`,
            migration.version,
          );
        }
      }

      await tx.run(
        'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)',
        [migration.version, migration.name, checksumOf(migration.sql), now()],
      );
    });
  } catch (error) {
    if (error instanceof MigrationError) throw error;
    throw new MigrationError(
      'MIGRATION_FAILED',
      `Migration v${migration.version} (${migration.name}) failed and was rolled back.`,
      migration.version,
      error,
    );
  } finally {
    if (rebuildsTables) await db.exec('PRAGMA foreign_keys = ON;');
  }
}

function assertValidMigrationList(migrations: readonly Migration[]): void {
  migrations.forEach((migration, index) => {
    const expected = index + 1;
    if (migration.version !== expected) {
      throw new MigrationError(
        'INVALID_MIGRATION_LIST',
        `Migration at position ${index} has version ${migration.version}; expected ${expected} (1..N, no gaps).`,
        migration.version,
      );
    }
    if (migration.name.trim() === '' || migration.sql.trim() === '') {
      throw new MigrationError(
        'INVALID_MIGRATION_LIST',
        `Migration v${expected} must have a non-empty name and sql.`,
        expected,
      );
    }
  });
}

async function assertForeignKeysEnabled(db: SqlExecutor): Promise<void> {
  const row = await db.getFirst<{ readonly foreign_keys: number }>('PRAGMA foreign_keys;');
  if (row?.foreign_keys !== 1) {
    throw new MigrationError(
      'FOREIGN_KEYS_DISABLED',
      'PRAGMA foreign_keys must be ON before migrating (apply CONNECTION_PRAGMAS first).',
    );
  }
}

/**
 * FNV-1a 32 bits: detecta edição acidental de migrations; não é hash criptográfico.
 * Estável entre Windows/macOS: o JS normaliza CRLF para LF dentro de template literals.
 */
export function checksumOf(sql: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < sql.length; i += 1) {
    hash ^= sql.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a32:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
