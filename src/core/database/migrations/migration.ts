export interface Migration {
  /** Sequencial a partir de 1, sem lacunas. Nunca renumerar nem reaproveitar. */
  readonly version: number;
  /** snake_case curto, ex.: 'initial_schema'. */
  readonly name: string;
  /**
   * Script SQL estático, sem interpolação: o checksum precisa ser estável.
   * Imutável depois de publicado; mudanças de schema vão numa migration nova.
   * Sem BEGIN/COMMIT (o migrator abre a transação) e sem PRAGMAs de conexão.
   */
  readonly sql: string;
  /**
   * true quando a migration reconstrói tabelas (procedimento de 12 passos do SQLite, necessário
   * para mudar CHECK, FK ou tipo de coluna). O migrator desliga foreign_keys fora da transação
   * e roda PRAGMA foreign_key_check antes do COMMIT.
   */
  readonly rebuildsTables?: boolean;
}
