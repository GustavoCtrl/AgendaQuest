import type { Migration } from './migration';

/**
 * Schema v2 (Passo 8). IMUTÁVEL após publicado.
 *
 * Cronômetro do bloco de estudo: guarda o instante em que começou a contar, não um contador
 * rodando, para sobreviver a tela bloqueada e app fechado. Tempo = duration_sec acumulado +
 * (agora − timer_started_at) enquanto estiver rodando.
 *
 * duration_is_planned: o bloco foi concluído sem cronômetro e duration_sec recebeu a duração
 * planejada do evento (a tela mostra "(planejado)").
 *
 * ADD COLUMN não reconstrói a tabela: o CHECK novo vale para a coluna nova, e as linhas
 * existentes recebem o padrão (NULL e 0).
 */
export const migration0002StudySessionTimer: Migration = {
  version: 2,
  name: 'study_session_timer',
  sql: `
ALTER TABLE study_sessions ADD COLUMN timer_started_at INTEGER;
ALTER TABLE study_sessions ADD COLUMN duration_is_planned INTEGER NOT NULL DEFAULT 0
  CHECK (duration_is_planned IN (0, 1));
`,
};
