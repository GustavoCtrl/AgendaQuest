import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { RunResult, SqlExecutor, SqlParams } from '@/core/database/driver';
import type { DatabaseConnection, DatabasePlatform } from '@/core/database/openAppDatabase';
import type { SecretStore } from '@/core/security/secretStore';

import { nodeSqliteExecutor } from './nodeSqlite';

export const FAKE_DATABASE_FILE = 'agendaquest.db';
export const FAKE_CIPHER_VERSION = '4.6.1 community (fake)';

const KEY_PRAGMA = /^PRAGMA key = "x'([0-9a-f]{64})'";$/;
const CIPHER_VERSION_SQL = 'PRAGMA cipher_version;';

/**
 * Simula o SQLCipher sobre o node:sqlite (que não cifra):
 * - a chave que criou o arquivo fica registrada em `<arquivo>.cipher-key`, que acompanha a quarentena;
 * - qualquer acesso com outra chave falha com "file is not a database", como no SQLCipher real;
 * - com `cipherAvailable: false`, o PRAGMA key é ignorado e cipher_version não devolve linha (SQLite comum).
 * Registra os comandos de cada conexão, para provar que o PRAGMA key é sempre o primeiro.
 */
export class FakeCipherPlatform implements DatabasePlatform {
  /** Comandos de cada conexão aberta, em ordem. */
  readonly connections: string[][] = [];
  closedConnections = 0;

  constructor(
    readonly directory: string,
    private readonly options: { readonly cipherAvailable?: boolean } = {},
  ) {}

  get databasePath(): string {
    return join(this.directory, FAKE_DATABASE_FILE);
  }

  private get keyPath(): string {
    return `${this.databasePath}.cipher-key`;
  }

  async databaseExists(): Promise<boolean> {
    return existsSync(this.databasePath);
  }

  async openConnection(): Promise<DatabaseConnection> {
    const cipherAvailable = this.options.cipherAvailable ?? true;
    // Como no SQLite do aparelho: foreign_keys começa desligado (o node:sqlite liga por padrão).
    const raw = new DatabaseSync(this.databasePath, { enableForeignKeyConstraints: false });
    const inner = nodeSqliteExecutor(raw);
    const log: string[] = [];
    this.connections.push(log);
    let connectionKey: string | null = null;

    /** true = comando tratado aqui, sem chegar ao SQLite. */
    const intercept = (sql: string): boolean => {
      log.push(sql);
      const keyMatch = KEY_PRAGMA.exec(sql);
      if (keyMatch) {
        if (cipherAvailable) connectionKey = keyMatch[1] ?? null;
        return true;
      }
      if (sql === CIPHER_VERSION_SQL) return true;
      if (cipherAvailable) this.assertKeyOpensFile(connectionKey);
      return false;
    };

    const executor: SqlExecutor = {
      async exec(sql: string): Promise<void> {
        if (!intercept(sql)) await inner.exec(sql);
      },
      async run(sql: string, params?: SqlParams): Promise<RunResult> {
        if (intercept(sql)) return { changes: 0, lastInsertRowId: 0 };
        return inner.run(sql, params);
      },
      async getAll<Row>(sql: string, params?: SqlParams): Promise<Row[]> {
        if (intercept(sql)) return [];
        return inner.getAll<Row>(sql, params);
      },
      async getFirst<Row>(sql: string, params?: SqlParams): Promise<Row | null> {
        if (intercept(sql)) {
          return sql === CIPHER_VERSION_SQL && cipherAvailable
            ? ({ cipher_version: FAKE_CIPHER_VERSION } as Row)
            : null;
        }
        return inner.getFirst<Row>(sql, params);
      },
    };

    return {
      executor,
      close: async () => {
        raw.close();
        this.closedConnections += 1;
      },
    };
  }

  async quarantineDatabase(suffix: string): Promise<string> {
    const quarantinedName = `${FAKE_DATABASE_FILE}.${suffix}`;
    for (const fileSuffix of ['', '-wal', '-shm', '.cipher-key']) {
      const from = `${this.databasePath}${fileSuffix}`;
      if (existsSync(from))
        renameSync(from, join(this.directory, `${quarantinedName}${fileSuffix}`));
    }
    return quarantinedName;
  }

  /** Chave que criou o arquivo atual (null se o arquivo ainda não foi acessado). */
  fileKey(): string | null {
    return existsSync(this.keyPath) ? readFileSync(this.keyPath, 'utf8') : null;
  }

  private assertKeyOpensFile(connectionKey: string | null): void {
    const effectiveKey = connectionKey ?? 'plaintext';
    const fileKey = this.fileKey();
    if (fileKey === null) {
      writeFileSync(this.keyPath, effectiveKey);
      return;
    }
    if (fileKey !== effectiveKey) throw new Error('file is not a database');
  }
}

/** Keystore/Keychain em memória, com falhas injetáveis. */
export class MemorySecretStore implements SecretStore {
  readonly values = new Map<string, string>();
  failReads = false;
  failWrites = false;
  /** Simula um Keystore que aceita a escrita mas não persiste. */
  dropWrites = false;

  async get(name: string): Promise<string | null> {
    if (this.failReads) throw new Error('keystore unavailable');
    return this.values.get(name) ?? null;
  }

  async set(name: string, value: string): Promise<void> {
    if (this.failWrites) throw new Error('keystore unavailable');
    if (!this.dropWrites) this.values.set(name, value);
  }
}

/** Tabelas de um arquivo lido diretamente, sem passar pela simulação de cifra. */
export function tablesInFile(path: string): string[] {
  const raw = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = raw
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as { name: string }[];
    return rows.map((row) => row.name);
  } finally {
    raw.close();
  }
}
