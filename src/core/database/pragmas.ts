/**
 * Aplicados em CADA conexão, nesta ordem, logo após `PRAGMA key` (SQLCipher) e antes de runMigrations.
 */
export const CONNECTION_PRAGMAS: readonly string[] = [
  // Só tem efeito antes da primeira tabela existir: num banco novo, precisa preceder a migration 0001.
  'PRAGMA auto_vacuum = INCREMENTAL;',
  'PRAGMA journal_mode = WAL;',
  // FULL em WAL: todo COMMIT sobrevive a queda de energia. Custo baixo no volume de escrita do app.
  'PRAGMA synchronous = FULL;',
  // Vale por conexão e é ignorado dentro de transação. runMigrations confere se está ativo.
  'PRAGMA foreign_keys = ON;',
  'PRAGMA busy_timeout = 5000;',
];

/** Manutenção silenciosa (spec 6.2): em segundo plano, fora de transação, com o app ocioso. */
export const MAINTENANCE_PRAGMAS: readonly string[] = [
  'PRAGMA wal_checkpoint(TRUNCATE);',
  // Libera no máximo 256 páginas por execução para não segurar o lock por muito tempo.
  'PRAGMA incremental_vacuum(256);',
  // Atualiza as estatísticas do planejador de consultas quando necessário.
  'PRAGMA optimize;',
];
