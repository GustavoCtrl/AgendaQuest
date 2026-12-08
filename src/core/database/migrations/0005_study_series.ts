import type { Migration } from './migration';

/**
 * Schema v5 (Passo 9c). IMUTÁVEL após publicado.
 *
 * Bloco de estudo recorrente: a série guarda o tópico, e cada repetição criada ganha a sua própria
 * sessão (study_sessions) com esse tópico, gravada pelo módulo Estudo na mesma transação. Tabela
 * do módulo (como study_sessions): o núcleo de séries não a conhece.
 */
export const migration0005StudySeries: Migration = {
  version: 5,
  name: 'study_series',
  sql: `
CREATE TABLE study_series (
  series_id  TEXT    PRIMARY KEY NOT NULL REFERENCES event_series (id),
  topic_id   TEXT    NOT NULL REFERENCES study_topics (id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`,
};
