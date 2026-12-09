import type { Migration } from './migration';

/**
 * Schema v7 (Passo 11). IMUTÁVEL após publicado.
 *
 * Reabrir ou excluir um evento concluído remove todo o XP que ele deu (decisão do Passo 11): as
 * entradas do evento têm source_id = id do evento, e este índice acha todas de uma vez.
 */
export const migration0007XpLedgerSource: Migration = {
  version: 7,
  name: 'xp_ledger_source',
  sql: `
CREATE INDEX idx_xp_ledger_source ON xp_ledger (source_id);
`,
};
