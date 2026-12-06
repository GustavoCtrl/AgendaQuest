import type { SqlExecutor, SqlParams } from '@/core/database/driver';

export interface RecordedQuery {
  readonly method: 'exec' | 'run' | 'getAll' | 'getFirst';
  readonly sql: string;
  readonly params: SqlParams | undefined;
}

export interface RecordingExecutor extends SqlExecutor {
  readonly queries: RecordedQuery[];
}

/**
 * Repassa tudo para `inner` e guarda cada comando. Permite testar o SQL que o repositório
 * realmente executa (ex.: EXPLAIN QUERY PLAN da consulta real, ou "não houve UPDATE").
 */
export function recordingExecutor(inner: SqlExecutor): RecordingExecutor {
  const queries: RecordedQuery[] = [];
  return {
    queries,
    exec(sql) {
      queries.push({ method: 'exec', sql, params: undefined });
      return inner.exec(sql);
    },
    run(sql, params) {
      queries.push({ method: 'run', sql, params });
      return inner.run(sql, params);
    },
    getAll<Row>(sql: string, params?: SqlParams) {
      queries.push({ method: 'getAll', sql, params });
      return inner.getAll<Row>(sql, params);
    },
    getFirst<Row>(sql: string, params?: SqlParams) {
      queries.push({ method: 'getFirst', sql, params });
      return inner.getFirst<Row>(sql, params);
    },
  };
}
