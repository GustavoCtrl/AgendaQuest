import { runDiagnostics } from '@/core/database/diagnostics';

import type { TestDatabase } from '../../support/nodeSqlite';
import { openMigratedTestDatabase } from '../../support/nodeSqlite';

let handle: TestDatabase;

beforeEach(async () => {
  handle = await openMigratedTestDatabase();
});
afterEach(() => handle.close());

describe('runDiagnostics (no Node, sem SQLCipher)', () => {
  it('schema, normalização e mensagem de duplicidade passam; criptografia aparece como indisponível', async () => {
    const checks = await runDiagnostics(handle.db);
    expect(checks.map((check) => [check.label, check.ok])).toEqual([
      ['Criptografia (SQLCipher)', false], // node:sqlite não tem SQLCipher; no aparelho deve passar
      ['Schema do banco', true],
      ['Auto vacuum', true],
      ['XP do personagem', true],
      ['Normalização de nomes', true],
      ['Nome duplicado (mensagem do driver)', true],
    ]);
  });

  it('não deixa nada gravado (a transação de teste é desfeita)', async () => {
    await runDiagnostics(handle.db);
    const row = await handle.db.getFirst<{ n: number }>('SELECT count(*) AS n FROM study_subjects');
    expect(row?.n).toBe(0);
  });

  it('o banco continua utilizável depois (sem transação presa)', async () => {
    await runDiagnostics(handle.db);
    await expect(handle.db.transaction(async (tx) => tx.run('SELECT 1'))).resolves.toBeDefined();
  });
});
