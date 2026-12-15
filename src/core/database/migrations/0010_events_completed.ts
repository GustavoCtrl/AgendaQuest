import type { Migration } from './migration';

/**
 * Schema v10 (Passo 14d). IMUTÁVEL após publicado.
 *
 * Estado do personagem: em que dias houve algo concluído na última semana e, se nenhum, quando foi
 * a última vez. Pela data de CONCLUSÃO, não pela data marcada; sem este índice seria preciso ler
 * todos os eventos. A condição precisa ser escrita igual na consulta (readCompletions em
 * characterRepository).
 */
export const migration0010EventsCompleted: Migration = {
  version: 10,
  name: 'events_completed',
  sql: `
CREATE INDEX idx_events_completed
  ON events (completed_at) WHERE deleted_at IS NULL AND status = 'completed';
`,
};
