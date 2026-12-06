import type { IdGenerator } from '../ids/uuidv7';
import type { Clock } from '../time/clock';
import type { SqlExecutor } from './driver';

/**
 * O que todo repositório recebe. `db` é um SqlExecutor (e não SqlDatabase) para o mesmo repositório
 * funcionar direto no banco ou dentro de uma transação: `db.transaction((tx) => make({ ...deps, db: tx }))`.
 */
export interface RepositoryDependencies {
  readonly db: SqlExecutor;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

/** Booleano do domínio → INTEGER 0/1 do banco. */
export function toSqlBoolean(value: boolean): 0 | 1 {
  return value ? 1 : 0;
}
