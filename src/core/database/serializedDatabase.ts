import type { RunResult, SqlDatabase, SqlExecutor, SqlParams } from './driver';

/**
 * Transforma as primitivas cruas de UMA conexão (fornecidas por cada driver) num SqlDatabase seguro:
 * - todas as operações passam por uma fila e chegam à conexão uma de cada vez;
 * - transaction() ocupa a fila do BEGIN até o COMMIT/ROLLBACK, então nenhuma consulta de fora
 *   cai no meio de uma transação aberta.
 *
 * Usado pelo adaptador Node (testes) e pelo adaptador expo-sqlite (app), que assim compartilham
 * a mesma lógica de concorrência, já coberta por testes.
 *
 * Dentro de `work`, use somente `tx`. Chamar `db` lá dentro espera a própria transação terminar (deadlock).
 */
export function createSqlDatabase(connection: SqlExecutor): SqlDatabase {
  let tail: Promise<unknown> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = tail.then(task);
    // Uma operação que falha não pode travar as próximas da fila.
    tail = result.catch(() => undefined);
    return result;
  }

  function transactionExecutor(isOpen: () => boolean): SqlExecutor {
    function guard<T>(operation: () => Promise<T>): Promise<T> {
      if (!isOpen()) {
        return Promise.reject(
          new Error('Transaction executor used after its transaction finished.'),
        );
      }
      return operation();
    }
    return {
      exec(sql: string): Promise<void> {
        return guard(() => connection.exec(sql));
      },
      run(sql: string, params?: SqlParams): Promise<RunResult> {
        return guard(() => connection.run(sql, params));
      },
      getAll<Row>(sql: string, params?: SqlParams): Promise<Row[]> {
        return guard(() => connection.getAll<Row>(sql, params));
      },
      getFirst<Row>(sql: string, params?: SqlParams): Promise<Row | null> {
        return guard(() => connection.getFirst<Row>(sql, params));
      },
    };
  }

  return {
    exec(sql) {
      return enqueue(() => connection.exec(sql));
    },
    run(sql, params) {
      return enqueue(() => connection.run(sql, params));
    },
    getAll<Row>(sql: string, params?: SqlParams) {
      return enqueue(() => connection.getAll<Row>(sql, params));
    },
    getFirst<Row>(sql: string, params?: SqlParams) {
      return enqueue(() => connection.getFirst<Row>(sql, params));
    },
    transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      return enqueue(async () => {
        await connection.exec('BEGIN IMMEDIATE;');
        let open = true;
        try {
          const result = await work(transactionExecutor(() => open));
          await connection.exec('COMMIT;');
          return result;
        } catch (error) {
          // Alguns erros fazem o próprio SQLite reverter; aí o ROLLBACK falha e pode ser ignorado.
          await connection.exec('ROLLBACK;').catch(() => undefined);
          throw error;
        } finally {
          open = false;
        }
      });
    },
  };
}
