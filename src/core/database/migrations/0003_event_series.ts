import type { Migration } from './migration';

/**
 * Schema v3 (Passo 9). IMUTÁVEL após publicado.
 *
 * Eventos recorrentes como séries materializadas: `event_series` guarda a regra, e cada repetição é
 * uma linha normal de `events` (com situação, séries de treino e sessão de estudo próprias). As
 * repetições são criadas até um horizonte (materialized_until) que avança com o tempo e com a
 * navegação na agenda.
 *
 * - frequency: daily | weekly | biweekly | monthly. Mensal usa o dia do mês do primeiro início
 *   (29–31 caem no último dia dos meses mais curtos).
 * - weekdays: bits dos dias da semana (bit 0 = domingo) para weekly/biweekly; 0 nos outros.
 * - Fim: until_day (início do último dia local incluído) OU occurrence_count; nenhum = sem fim.
 *
 * Em `events`:
 * - series_id + occurrence_start identificam a repetição (occurrence_start = início original,
 *   mesmo que o evento seja movido depois). O índice único inclui linhas excluídas: uma repetição
 *   apagada não é recriada quando o horizonte avança.
 * - series_exception = 1: repetição alterada sozinha ("Só este"); mudanças na série não a tocam.
 *
 * ADD COLUMN acrescenta as colunas no fim de `events`; linhas existentes ficam fora de séries.
 */
export const migration0003EventSeries: Migration = {
  version: 3,
  name: 'event_series',
  sql: `
CREATE TABLE event_series (
  id                 TEXT    PRIMARY KEY NOT NULL,
  module_type        TEXT    NOT NULL,
  kind               TEXT    NOT NULL,
  title              TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  notes              TEXT,
  first_start_at     INTEGER NOT NULL,
  duration_ms        INTEGER NOT NULL CHECK (duration_ms > 0 AND duration_ms <= 604800000),
  frequency          TEXT    NOT NULL CHECK (frequency IN ('daily', 'weekly', 'biweekly', 'monthly')),
  weekdays           INTEGER NOT NULL DEFAULT 0 CHECK (weekdays BETWEEN 0 AND 127),
  until_day          INTEGER,
  occurrence_count   INTEGER CHECK (occurrence_count IS NULL OR occurrence_count > 0),
  materialized_until INTEGER NOT NULL,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  deleted_at         INTEGER,
  CHECK (until_day IS NULL OR occurrence_count IS NULL),
  CHECK ((frequency IN ('weekly', 'biweekly')) = (weekdays > 0))
);
-- Séries que ainda precisam de repetições até um horizonte.
CREATE INDEX idx_event_series_horizon
  ON event_series (materialized_until) WHERE deleted_at IS NULL;

ALTER TABLE events ADD COLUMN series_id TEXT REFERENCES event_series (id);
ALTER TABLE events ADD COLUMN occurrence_start INTEGER
  CHECK ((occurrence_start IS NULL) = (series_id IS NULL));
ALTER TABLE events ADD COLUMN series_exception INTEGER NOT NULL DEFAULT 0
  CHECK (series_exception IN (0, 1));

CREATE UNIQUE INDEX idx_events_series_occurrence
  ON events (series_id, occurrence_start) WHERE series_id IS NOT NULL;
`,
};
