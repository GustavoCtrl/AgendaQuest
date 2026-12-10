import type { Migration } from './migration';

/**
 * Schema v8 (Passo 11b). IMUTÁVEL após publicado.
 *
 * "Últimos ganhos" na tela Evolução: os mais recentes do livro-razão pelo índice, sem ordenar o
 * histórico inteiro (o livro-razão cresce ~2 entradas por evento concluído).
 */
export const migration0008XpLedgerEarned: Migration = {
  version: 8,
  name: 'xp_ledger_earned',
  sql: `
CREATE INDEX idx_xp_ledger_earned ON xp_ledger (earned_at);
`,
};
