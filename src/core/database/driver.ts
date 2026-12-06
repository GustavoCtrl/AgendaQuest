/**
 * Contrato mínimo de acesso ao SQLite, independente de driver.
 * Implementações: adaptador expo-sqlite/SQLCipher (app) e adaptador Node (testes).
 * Migrations e repositórios dependem só desta interface.
 */

/** Booleanos viram 0/1 e objetos viram JSON nos repositórios, antes do bind. */
export type SqlValue = string | number | null | Uint8Array;

/** Posicionais (`?`) ou nomeados (`$nome`, com o prefixo na chave). */
export type SqlParams = readonly SqlValue[] | Readonly<Record<string, SqlValue>>;

export interface RunResult {
  readonly changes: number;
  readonly lastInsertRowId: number;
}

export interface SqlExecutor {
  /** Executa um script com um ou mais comandos, sem parâmetros. */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParams): Promise<RunResult>;
  getAll<Row>(sql: string, params?: SqlParams): Promise<Row[]>;
  getFirst<Row>(sql: string, params?: SqlParams): Promise<Row | null>;
}

export interface SqlDatabase extends SqlExecutor {
  /**
   * Executa `work` entre BEGIN IMMEDIATE e COMMIT; ROLLBACK se `work` lançar erro. Sem aninhamento.
   * Deve usar a MESMA conexão já configurada (PRAGMA key e foreign_keys valem por conexão)
   * e serializar transações concorrentes com uma fila.
   */
  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}
