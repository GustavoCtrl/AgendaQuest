import { DatabaseSync } from 'node:sqlite';
import type { StatementSync } from 'node:sqlite';

import type {
  RunResult,
  SqlDatabase,
  SqlExecutor,
  SqlParams,
  SqlValue,
} from '@/core/database/driver';
import { MIGRATIONS } from '@/core/database/migrations';
import { runMigrations } from '@/core/database/migrator';
import { CONNECTION_PRAGMAS } from '@/core/database/pragmas';
import { createSqlDatabase } from '@/core/database/serializedDatabase';

/**
 * Adaptador de testes sobre o `node:sqlite` embutido no Node (sem compilação nativa).
 * Mesma configuração de conexão do app, mas sem SQLCipher: aqui se testa SQL e lógica, não criptografia.
 */
export interface TestDatabase {
  readonly db: SqlDatabase;
  close(): void;
}

export interface OpenTestDatabaseOptions {
  /** Caminho do arquivo; padrão ':memory:'. Use arquivo para testar WAL e auto_vacuum. */
  readonly path?: string;
}

/** Abre a conexão e aplica CONNECTION_PRAGMAS, como o app fará. */
export function openTestDatabase(options: OpenTestDatabaseOptions = {}): TestDatabase {
  const raw = new DatabaseSync(options.path ?? ':memory:');
  for (const pragma of CONNECTION_PRAGMAS) raw.exec(pragma);
  return {
    db: createSqlDatabase(nodeSqliteExecutor(raw)),
    close: () => raw.close(),
  };
}

/** Banco em memória já com todas as migrations do app aplicadas. */
export async function openMigratedTestDatabase(): Promise<TestDatabase> {
  const handle = openTestDatabase();
  await runMigrations(handle.db, MIGRATIONS);
  return handle;
}

function isPositional(params: SqlParams): params is readonly SqlValue[] {
  return Array.isArray(params);
}

function runStatement(statement: StatementSync, params: SqlParams | undefined) {
  if (params === undefined) return statement.run();
  return isPositional(params) ? statement.run(...params) : statement.run(params);
}

function allRows(statement: StatementSync, params: SqlParams | undefined) {
  if (params === undefined) return statement.all();
  return isPositional(params) ? statement.all(...params) : statement.all(params);
}

function firstRow(statement: StatementSync, params: SqlParams | undefined) {
  if (params === undefined) return statement.get();
  return isPositional(params) ? statement.get(...params) : statement.get(params);
}

/** Primitivas cruas de uma conexão. Fila e transações ficam em createSqlDatabase. */
export function nodeSqliteExecutor(raw: DatabaseSync): SqlExecutor {
  return {
    async exec(sql: string): Promise<void> {
      raw.exec(sql);
    },
    async run(sql: string, params?: SqlParams): Promise<RunResult> {
      const result = runStatement(raw.prepare(sql), params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async getAll<Row>(sql: string, params?: SqlParams): Promise<Row[]> {
      return allRows(raw.prepare(sql), params) as unknown as Row[];
    },
    async getFirst<Row>(sql: string, params?: SqlParams): Promise<Row | null> {
      return (firstRow(raw.prepare(sql), params) ?? null) as unknown as Row | null;
    },
  };
}
