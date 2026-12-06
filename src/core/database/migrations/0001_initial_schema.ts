import type { Migration } from './migration';

/**
 * Schema v1. IMUTÁVEL após publicado.
 *
 * Convenções:
 * - id: TEXT com UUIDv7 gerado no app (ordenado por tempo → inserções sequenciais no índice da PK;
 *   sem colisão ao restaurar backups).
 * - *_at: INTEGER, epoch em ms (UTC). Dias civis (check-in, períodos) em TEXT 'YYYY-MM-DD' local.
 * - Booleanos: INTEGER 0/1 com CHECK.
 * - Conjuntos extensíveis (module_type, kind, metric, source_type) SEM CHECK, validados no TS:
 *   módulos novos não exigem reconstruir tabelas. Conjuntos fechados (status, nota, atributo) COM CHECK.
 * - Exclusão lógica via deleted_at; índices parciais "WHERE deleted_at IS NULL" indexam só linhas vivas.
 * - FKs sem CASCADE (exceto conteúdo 1:1): apagar fisicamente um pai com filhos FALHA em vez de
 *   levar o histórico junto.
 */
export const migration0001InitialSchema: Migration = {
  version: 1,
  name: 'initial_schema',
  sql: `
-- =====================================================================
-- Núcleo: agenda
-- =====================================================================
CREATE TABLE events (
  id           TEXT    PRIMARY KEY NOT NULL,
  module_type  TEXT    NOT NULL,
  kind         TEXT    NOT NULL,
  title        TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  notes        TEXT,
  start_at     INTEGER NOT NULL,
  end_at       INTEGER NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'scheduled'
               CHECK (status IN ('scheduled', 'in_progress', 'completed', 'skipped')),
  completed_at INTEGER,
  is_demo      INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  -- Duração em (0, 7 dias]. O teto fixo deixa a consulta por janela usar só o índice de start_at.
  -- Espelhado em MAX_EVENT_SPAN_MS (src/core/agenda/types.ts).
  CHECK (end_at > start_at AND end_at - start_at <= 604800000),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

-- Tela 1: eventos da janela visível.
CREATE INDEX idx_events_start
  ON events (start_at) WHERE deleted_at IS NULL;
-- Filtro e estatísticas por módulo (spec 6.2).
CREATE INDEX idx_events_module_start
  ON events (module_type, start_at) WHERE deleted_at IS NULL;

-- =====================================================================
-- Módulo Estudo
-- =====================================================================
-- Disciplina: agrupa tópicos para a Prática Mista (intercalação).
CREATE TABLE study_subjects (
  id         TEXT    PRIMARY KEY NOT NULL,
  name       TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  name_key   TEXT    NOT NULL, -- nome normalizado (minúsculas, sem acentos) para unicidade
  is_demo    INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE UNIQUE INDEX ux_study_subjects_name_key
  ON study_subjects (name_key) WHERE deleted_at IS NULL;

CREATE TABLE study_topics (
  id          TEXT    PRIMARY KEY NOT NULL,
  subject_id  TEXT    NOT NULL REFERENCES study_subjects (id),
  title       TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  status      TEXT    NOT NULL DEFAULT 'active'
              CHECK (status IN ('active', 'mastered', 'archived')),
  mastered_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER
);
CREATE INDEX idx_study_topics_subject
  ON study_topics (subject_id, status) WHERE deleted_at IS NULL;

-- Extensão 1:1 de um evento do módulo study (estudo, revisão ou prática intercalada).
-- Criada junto com o evento; studied_at fica NULL até a sessão ser concluída.
CREATE TABLE study_sessions (
  id           TEXT    PRIMARY KEY NOT NULL,
  event_id     TEXT    NOT NULL UNIQUE REFERENCES events (id),
  topic_id     TEXT    REFERENCES study_topics (id),
  subject_id   TEXT    REFERENCES study_subjects (id),
  duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
  self_rating  INTEGER CHECK (self_rating BETWEEN 1 AND 4),
  studied_at   INTEGER,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  -- Estudo/revisão → tópico; prática intercalada → disciplina. Exatamente um dos dois.
  CHECK ((topic_id IS NULL) <> (subject_id IS NULL))
);
CREATE INDEX idx_study_sessions_topic
  ON study_sessions (topic_id, studied_at) WHERE topic_id IS NOT NULL;
CREATE INDEX idx_study_sessions_subject
  ON study_sessions (subject_id, studied_at) WHERE subject_id IS NOT NULL;

-- Conteúdo extenso separado dos metadados (spec 6.2): lido só ao abrir a sessão.
CREATE TABLE study_session_contents (
  session_id          TEXT    PRIMARY KEY NOT NULL
                      REFERENCES study_sessions (id) ON DELETE CASCADE,
  blank_summary       TEXT    NOT NULL DEFAULT '',
  feynman_explanation TEXT    NOT NULL DEFAULT '',
  anchor_looks_like   TEXT, -- "Com o que isso se parece?"
  anchor_why_exists   TEXT, -- "Por que isso existe?"
  anchor_where_breaks TEXT, -- "Onde essa regra/conceito quebra?"
  updated_at          INTEGER NOT NULL
);

CREATE TABLE flashcards (
  id                TEXT    PRIMARY KEY NOT NULL,
  topic_id          TEXT    NOT NULL REFERENCES study_topics (id),
  source_session_id TEXT    REFERENCES study_sessions (id),
  origin            TEXT    NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'ai')),
  front             TEXT    NOT NULL CHECK (length(trim(front)) > 0),
  back              TEXT    NOT NULL,
  state             TEXT    NOT NULL DEFAULT 'new'
                    CHECK (state IN ('new', 'learning', 'review', 'relearning', 'mastered', 'archived')),
  ease_factor       REAL    NOT NULL DEFAULT 2.5 CHECK (ease_factor >= 1.3),
  interval_days     INTEGER NOT NULL DEFAULT 0 CHECK (interval_days >= 0),
  repetitions       INTEGER NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
  lapses            INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
  next_review_at    INTEGER,
  last_reviewed_at  INTEGER,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  deleted_at        INTEGER
);
-- Fila de revisões pendentes (spec 6.2).
CREATE INDEX idx_flashcards_due
  ON flashcards (state, next_review_at) WHERE deleted_at IS NULL;
-- Cartões de um tópico e sorteio da prática intercalada.
CREATE INDEX idx_flashcards_topic
  ON flashcards (topic_id, state) WHERE deleted_at IS NULL;

-- Histórico imutável (append-only) de cada revisão de cartão.
CREATE TABLE review_logs (
  id                 TEXT    PRIMARY KEY NOT NULL,
  flashcard_id       TEXT    NOT NULL REFERENCES flashcards (id),
  session_id         TEXT    REFERENCES study_sessions (id),
  rating             INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4), -- 1 Errei, 2 Difícil, 3 Bom, 4 Fácil
  reviewed_at        INTEGER NOT NULL,
  due_at             INTEGER, -- quando estava agendado: mede revisão "dentro do prazo"
  prev_interval_days INTEGER NOT NULL,
  new_interval_days  INTEGER NOT NULL,
  prev_ease_factor   REAL    NOT NULL,
  new_ease_factor    REAL    NOT NULL,
  response_ms        INTEGER CHECK (response_ms >= 0)
);
CREATE INDEX idx_review_logs_card
  ON review_logs (flashcard_id, reviewed_at);
CREATE INDEX idx_review_logs_session
  ON review_logs (session_id) WHERE session_id IS NOT NULL;

CREATE TRIGGER trg_review_logs_no_update
BEFORE UPDATE ON review_logs
BEGIN
  SELECT RAISE(ABORT, 'review_logs is append-only');
END;

-- =====================================================================
-- Módulo Saúde
-- =====================================================================
CREATE TABLE workout_exercises (
  id           TEXT    PRIMARY KEY NOT NULL,
  name         TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  name_key     TEXT    NOT NULL, -- nome normalizado para unicidade ("Elevação" = "elevacao")
  muscle_group TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER
);
CREATE UNIQUE INDEX ux_workout_exercises_name_key
  ON workout_exercises (name_key) WHERE deleted_at IS NULL;

CREATE TABLE workout_sets (
  id           TEXT    PRIMARY KEY NOT NULL,
  event_id     TEXT    NOT NULL REFERENCES events (id),
  exercise_id  TEXT    NOT NULL REFERENCES workout_exercises (id),
  set_index    INTEGER NOT NULL CHECK (set_index >= 1),
  weight_kg    REAL    NOT NULL CHECK (weight_kg >= 0), -- 0 = só peso corporal
  reps         INTEGER NOT NULL CHECK (reps >= 1),
  rir          INTEGER CHECK (rir BETWEEN 0 AND 10),
  note         TEXT,
  performed_at INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER
);
-- "Última sessão: 3x10 — 30 kg" e progressão de carga por exercício (spec 6.2).
CREATE INDEX idx_workout_sets_exercise_time
  ON workout_sets (exercise_id, performed_at DESC) WHERE deleted_at IS NULL;
-- Séries de um treino no Modo Foco; ordem única por exercício.
CREATE UNIQUE INDEX ux_workout_sets_event_order
  ON workout_sets (event_id, exercise_id, set_index) WHERE deleted_at IS NULL;

-- Check-in diário: uma linha por dia civil (upsert por log_date).
CREATE TABLE health_daily_logs (
  log_date         TEXT    PRIMARY KEY NOT NULL
                   CHECK (log_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  sleep_hours      REAL    CHECK (sleep_hours BETWEEN 0 AND 24),
  sleep_quality    INTEGER CHECK (sleep_quality BETWEEN 1 AND 5),
  protein_g        INTEGER CHECK (protein_g >= 0),
  protein_goal_met INTEGER CHECK (protein_goal_met IN (0, 1)),
  diet_note        TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

-- Uma linha por medida: novas medidas não exigem migration.
CREATE TABLE body_measurements (
  id          TEXT    PRIMARY KEY NOT NULL,
  event_id    TEXT    REFERENCES events (id),
  metric      TEXT    NOT NULL, -- 'weight_kg', 'waist_cm'... (validado no TS)
  value       REAL    NOT NULL CHECK (value > 0),
  measured_at INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER
);
-- Gráfico de tendência por medida.
CREATE INDEX idx_body_measurements_metric_time
  ON body_measurements (metric, measured_at) WHERE deleted_at IS NULL;
-- Uma medida de cada tipo por evento de acompanhamento.
CREATE UNIQUE INDEX ux_body_measurements_event_metric
  ON body_measurements (event_id, metric) WHERE event_id IS NOT NULL AND deleted_at IS NULL;

-- =====================================================================
-- Gamificação
-- =====================================================================
-- Linha única (id = 1). Nível e estágio do avatar são derivados do XP no código.
CREATE TABLE character_stats (
  id            INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  strength_xp   INTEGER NOT NULL DEFAULT 0 CHECK (strength_xp >= 0),
  intellect_xp  INTEGER NOT NULL DEFAULT 0 CHECK (intellect_xp >= 0),
  discipline_xp INTEGER NOT NULL DEFAULT 0 CHECK (discipline_xp >= 0),
  avatar_config TEXT, -- JSON (AvatarConfig); NULL até o avatar ser criado
  updated_at    INTEGER NOT NULL
);
INSERT INTO character_stats (id, updated_at)
VALUES (1, CAST(strftime('%s', 'now') AS INTEGER) * 1000);

-- Fonte da verdade do XP; character_stats é cache incremental reconstruível a partir daqui.
-- UNIQUE torna a concessão idempotente (concluir o mesmo evento duas vezes não duplica XP).
CREATE TABLE xp_ledger (
  id          TEXT    PRIMARY KEY NOT NULL,
  attribute   TEXT    NOT NULL CHECK (attribute IN ('strength', 'intellect', 'discipline')),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  source_type TEXT    NOT NULL,
  source_id   TEXT    NOT NULL,
  is_demo     INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  earned_at   INTEGER NOT NULL,
  UNIQUE (source_type, source_id, attribute)
);

-- Pré-agregações (spec 6.2). Cache derivado: sempre recomputável a partir das tabelas-fonte.
-- dimension = '' quando a métrica é global (ex.: volume total vs. volume por exercício).
CREATE TABLE metric_rollups (
  metric_key   TEXT    NOT NULL,
  dimension    TEXT    NOT NULL DEFAULT '',
  period_type  TEXT    NOT NULL CHECK (period_type IN ('day', 'week', 'month')),
  period_start TEXT    NOT NULL,
  value_sum    REAL    NOT NULL DEFAULT 0,
  value_count  INTEGER NOT NULL DEFAULT 0 CHECK (value_count >= 0),
  value_min    REAL,
  value_max    REAL,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (metric_key, dimension, period_type, period_start)
) WITHOUT ROWID;

-- =====================================================================
-- Preferências (não sensíveis; segredos ficam no SecureStore)
-- =====================================================================
CREATE TABLE app_settings (
  key        TEXT    PRIMARY KEY NOT NULL,
  value      TEXT    NOT NULL, -- JSON
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
`,
};
