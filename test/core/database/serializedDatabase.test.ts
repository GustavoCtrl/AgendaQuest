import type { SqlExecutor } from '@/core/database/driver';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openTestDatabase } from '../../support/nodeSqlite';

describe('createSqlDatabase (fila + transações)', () => {
  let handle: TestDatabase;

  beforeEach(async () => {
    handle = openTestDatabase();
    await handle.db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT NOT NULL);');
  });

  afterEach(() => handle.close());

  async function count(): Promise<number> {
    const row = await handle.db.getFirst<{ n: number }>('SELECT count(*) AS n FROM items');
    return row?.n ?? -1;
  }

  it('faz COMMIT quando o trabalho termina sem erro e devolve o resultado', async () => {
    const result = await handle.db.transaction(async (tx) => {
      await tx.run('INSERT INTO items (label) VALUES (?)', ['a']);
      await tx.run('INSERT INTO items (label) VALUES ($label)', { $label: 'b' });
      return 'done';
    });

    expect(result).toBe('done');
    expect(await count()).toBe(2);
  });

  it('faz ROLLBACK e relança o erro original quando o trabalho falha', async () => {
    const failure = new Error('boom');

    await expect(
      handle.db.transaction(async (tx) => {
        await tx.run('INSERT INTO items (label) VALUES (?)', ['a']);
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(await count()).toBe(0);
  });

  it('faz ROLLBACK quando um comando SQL falha no meio da transação', async () => {
    await expect(
      handle.db.transaction(async (tx) => {
        await tx.run('INSERT INTO items (label) VALUES (?)', ['a']);
        await tx.run('INSERT INTO items (label) VALUES (NULL)');
      }),
    ).rejects.toThrow(/NOT NULL constraint failed/);

    expect(await count()).toBe(0);
  });

  it('não deixa consultas de fora entrarem no meio de uma transação aberta', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const transaction = handle.db.transaction(async (tx) => {
      await tx.run('INSERT INTO items (label) VALUES (?)', ['first']);
      await gate;
      await tx.run('INSERT INTO items (label) VALUES (?)', ['second']);
    });
    // Disparada enquanto a transação está parada no meio: deve esperar o COMMIT.
    const concurrentCount = count();

    await new Promise((resolve) => setTimeout(resolve, 10));
    release();
    await transaction;

    expect(await concurrentCount).toBe(2);
  });

  it('recusa o executor da transação depois que ela terminou', async () => {
    let escaped: SqlExecutor | undefined;
    await handle.db.transaction(async (tx) => {
      escaped = tx;
    });
    if (escaped === undefined) throw new Error('transaction did not run');

    await expect(escaped.run('INSERT INTO items (label) VALUES (?)', ['late'])).rejects.toThrow(
      /after its transaction finished/,
    );
    expect(await count()).toBe(0);
  });

  it('continua atendendo a fila depois de uma operação que falhou', async () => {
    await expect(handle.db.run('INSERT INTO missing_table VALUES (1)')).rejects.toThrow(
      /no such table/,
    );

    await handle.db.run('INSERT INTO items (label) VALUES (?)', ['ok']);
    expect(await count()).toBe(1);
  });
});
