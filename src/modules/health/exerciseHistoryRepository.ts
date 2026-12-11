import type { EventId, TimeWindow } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { EpochMs } from '@/core/types/primitives';

import type { WorkoutExerciseRow } from './exerciseRepository';
import { rowToWorkoutExercise } from './exerciseRepository';
import type {
  Measured,
  OverloadUnit,
  PeriodChange,
  SessionEntry,
  SessionSummary,
} from './overload';
import { changeBetween, sessionEntries } from './overload';
import type { WorkoutExercise, WorkoutExerciseId } from './types';

/** Onde a página anterior parou: a sessão mais antiga que ela mostrou. */
export interface SessionCursor {
  readonly startAt: EpochMs;
  readonly eventId: EventId;
}

export interface SessionPage {
  /** Da mais recente para a mais antiga. */
  readonly sessions: readonly SessionEntry[];
  /** null = não há sessões mais antigas. */
  readonly next: SessionCursor | null;
}

export interface PersonalRecord extends Measured {
  readonly unit: OverloadUnit;
  readonly eventId: EventId;
  /** Início do treino em que foi feito pela primeira vez. */
  readonly startAt: EpochMs;
}

export interface ExerciseOverview {
  readonly exercise: WorkoutExercise;
  /** Início do treino da série mais recente registrada; null = nunca treinado. */
  readonly lastStartAt: EpochMs | null;
  /** Variação no período pedido; null = menos de 2 sessões nele. */
  readonly change: PeriodChange | null;
}

export const SESSION_PAGE_SIZE = 20;

/** Histórico de cargas por exercício (Passo 12). Só leitura. */
export interface ExerciseHistoryRepository {
  /** Sessões do exercício, da mais recente para a mais antiga, `limit` por vez. */
  sessionsPage(
    exerciseId: WorkoutExerciseId,
    options?: { readonly limit?: number; readonly after?: SessionCursor | null },
  ): Promise<SessionPage>;
  /** Sessões do exercício que começam na janela, da mais antiga para a mais recente. */
  sessionsInWindow(exerciseId: WorkoutExerciseId, window: TimeWindow): Promise<SessionSummary[]>;
  /** Série mais pesada de todas (empate: mais repetições; depois, a primeira vez). */
  personalRecord(exerciseId: WorkoutExerciseId): Promise<PersonalRecord | null>;
  /** Exercícios do catálogo: treinados mais recentemente primeiro; nunca treinados no fim. */
  overview(window: TimeWindow): Promise<ExerciseOverview[]>;
}

/** Uma sessão já resumida pelo banco (mesma conta de `summarizeSession`). */
interface SummaryRow {
  readonly event_id: string;
  readonly start_at: number;
  readonly set_count: number;
  readonly top_weight: number;
  readonly top_reps: number;
  readonly volume_kg: number;
  readonly total_reps: number;
}

function rowToSummary(row: SummaryRow): SessionSummary {
  return {
    eventId: row.event_id as EventId,
    startAt: row.start_at,
    setCount: row.set_count,
    top: { weightKg: row.top_weight, reps: row.top_reps },
    volumeKg: row.volume_kg,
    totalReps: row.total_reps,
  };
}

/**
 * Colunas do resumo para `FROM <sessões> AS p CROSS JOIN workout_sets s ... GROUP BY p.id`.
 * A melhor série (mais pesada; empate: mais repetições) vem de uma subconsulta pelo índice.
 * O parâmetro ?1 é sempre o exercício.
 */
const SUMMARY_COLUMNS = `p.id AS event_id, p.start_at,
  count(*) AS set_count,
  max(s.weight_kg) AS top_weight,
  (SELECT t.reps FROM workout_sets t
   WHERE t.event_id = p.id AND t.exercise_id = ?1 AND t.deleted_at IS NULL
   ORDER BY t.weight_kg DESC, t.reps DESC LIMIT 1) AS top_reps,
  sum(s.weight_kg * s.reps) AS volume_kg,
  sum(s.reps) AS total_reps`;
const SETS_OF_SESSION = `CROSS JOIN workout_sets s
  ON s.event_id = p.id AND s.exercise_id = ?1 AND s.deleted_at IS NULL`;

// Treinos vivos, pelo índice de módulo + início. CROSS JOIN fixa a ordem: os eventos guiam e as
// séries vêm pelo índice (event_id, exercise_id), sem ler o histórico inteiro do exercício.
const WORKOUT_EVENTS = `e.deleted_at IS NULL AND e.module_type = 'health' AND e.kind = 'workout'`;

const WINDOW_WORKOUTS = `${WORKOUT_EVENTS} AND e.start_at >= ?1 AND e.start_at < ?2`;

/** O treino `e` tem séries vivas do exercício `exercise` (coluna qualificada, nunca só `id`). */
const HAS_EXERCISE = (exercise: string) => `EXISTS (
  SELECT 1 FROM workout_sets h
  WHERE h.event_id = e.id AND h.exercise_id = ${exercise} AND h.deleted_at IS NULL)`;

/** Uma coluna da melhor série (mais pesada; empate: mais repetições) do exercício no treino. */
const TOP_OF = (column: 'weight_kg' | 'reps', event: string) => `(
  SELECT t.${column} FROM workout_sets t
  WHERE t.event_id = ${event} AND t.exercise_id = ends.id AND t.deleted_at IS NULL
  ORDER BY t.weight_kg DESC, t.reps DESC LIMIT 1)`;

interface OverviewRow extends WorkoutExerciseRow {
  readonly last_start_at: number | null;
  readonly first_event: string | null;
  readonly last_event: string | null;
  readonly first_weight: number | null;
  readonly first_reps: number | null;
  readonly last_weight: number | null;
  readonly last_reps: number | null;
}

function overviewChange(row: OverviewRow): PeriodChange | null {
  // Mesma sessão no começo e no fim = só uma sessão no período: nada a comparar.
  if (row.first_event === null || row.first_event === row.last_event) return null;
  if (
    row.first_weight === null ||
    row.first_reps === null ||
    row.last_weight === null ||
    row.last_reps === null
  ) {
    return null;
  }
  const first = { weightKg: row.first_weight, reps: row.first_reps };
  const last = { weightKg: row.last_weight, reps: row.last_reps };
  return changeBetween(first, last);
}

export function createExerciseHistoryRepository({
  db,
}: RepositoryDependencies): ExerciseHistoryRepository {
  return {
    async sessionsPage(exerciseId, { limit = SESSION_PAGE_SIZE, after = null } = {}) {
      // Uma sessão a mais: dá o selo da última da página e diz se há mais páginas. Um só comando:
      // no aparelho, cada ida ao banco e cada linha devolvida custam mais que o SQL.
      const cursor =
        after === null ? '' : 'AND (e.start_at < ?3 OR (e.start_at = ?3 AND e.id < ?4))';
      const rows = await db.getAll<SummaryRow>(
        `SELECT ${SUMMARY_COLUMNS}
         FROM (
           SELECT e.id, e.start_at FROM events e
           WHERE ${WORKOUT_EVENTS} ${cursor}
             AND EXISTS (
               SELECT 1 FROM workout_sets x
               WHERE x.event_id = e.id AND x.exercise_id = ?1 AND x.deleted_at IS NULL
             )
           ORDER BY e.start_at DESC, e.id DESC
           LIMIT ?2
         ) AS p
         ${SETS_OF_SESSION}
         GROUP BY p.id
         ORDER BY p.start_at DESC, p.id DESC`,
        after === null
          ? [exerciseId, limit + 1]
          : [exerciseId, limit + 1, after.startAt, after.eventId],
      );
      const sessions = rows.map(rowToSummary);
      const shown = sessions.slice(0, limit);
      const older = sessions[limit] ?? null;
      const last = shown.at(-1);
      return {
        sessions: sessionEntries(shown, older),
        next:
          older === null || last === undefined
            ? null
            : { startAt: last.startAt, eventId: last.eventId },
      };
    },

    async sessionsInWindow(exerciseId, window) {
      const rows = await db.getAll<SummaryRow>(
        `SELECT ${SUMMARY_COLUMNS}
         FROM events p ${SETS_OF_SESSION}
         WHERE p.deleted_at IS NULL AND p.module_type = 'health' AND p.kind = 'workout'
           AND p.start_at >= ?2 AND p.start_at < ?3
         GROUP BY p.id
         ORDER BY p.start_at, p.id`,
        [exerciseId, window.start, window.end],
      );
      return rows.map(rowToSummary);
    },

    async personalRecord(exerciseId) {
      // Lê as séries deste exercício (≈ 150 por ano de treino 1x/semana): não há índice por carga.
      const row = await db.getFirst<{
        event_id: string;
        start_at: number;
        weight_kg: number;
        reps: number;
      }>(
        `SELECT e.id AS event_id, e.start_at, s.weight_kg, s.reps
         FROM workout_sets s CROSS JOIN events e ON e.id = s.event_id
         WHERE s.exercise_id = ? AND s.deleted_at IS NULL AND e.deleted_at IS NULL
         ORDER BY s.weight_kg DESC, s.reps DESC, e.start_at, e.id
         LIMIT 1`,
        [exerciseId],
      );
      if (row === null) return null;
      return {
        weightKg: row.weight_kg,
        reps: row.reps,
        unit: row.weight_kg > 0 ? 'kg' : 'reps',
        eventId: row.event_id as EventId,
        startAt: row.start_at,
      };
    },

    async overview(window) {
      // Um comando, sem ler as séries do período: para cada exercício, desce pelos treinos da janela
      // (índice de módulo + início) até o primeiro com o exercício, de trás para frente (última
      // sessão) e, se achou, de frente para trás (primeira); depois só a melhor série de cada uma.
      // MATERIALIZED faz cada busca rodar uma vez por exercício.
      const exercises = await db.getAll<OverviewRow>(
        `WITH found AS MATERIALIZED (
           SELECT x.id, x.name, x.name_key, x.muscle_group, x.created_at, x.updated_at,
                  x.deleted_at,
                  (SELECT e.id FROM events e
                   WHERE ${WINDOW_WORKOUTS} AND ${HAS_EXERCISE('x.id')}
                   ORDER BY e.start_at DESC, e.id DESC LIMIT 1) AS last_event,
                  -- Fora da janela: o treino da série registrada por último, pelo índice
                  -- (exercise_id, performed_at DESC), parando na primeira de um treino vivo.
                  (SELECT e.start_at
                   FROM workout_sets s CROSS JOIN events e ON e.id = s.event_id
                   WHERE s.exercise_id = x.id AND s.deleted_at IS NULL AND e.deleted_at IS NULL
                   ORDER BY s.performed_at DESC LIMIT 1) AS last_logged_start
           FROM workout_exercises x
           WHERE x.deleted_at IS NULL
         ), ends AS MATERIALIZED (
           SELECT found.*,
                  CASE WHEN found.last_event IS NULL THEN NULL ELSE
                    (SELECT e.id FROM events e
                     WHERE ${WINDOW_WORKOUTS} AND ${HAS_EXERCISE('found.id')}
                     ORDER BY e.start_at, e.id LIMIT 1)
                  END AS first_event
           FROM found
         )
         SELECT ends.id, ends.name, ends.name_key, ends.muscle_group, ends.created_at, ends.updated_at,
                ends.deleted_at, ends.first_event, ends.last_event,
                COALESCE((SELECT v.start_at FROM events v WHERE v.id = ends.last_event),
                         ends.last_logged_start) AS last_start_at,
                ${TOP_OF('weight_kg', 'ends.first_event')} AS first_weight,
                ${TOP_OF('reps', 'ends.first_event')} AS first_reps,
                ${TOP_OF('weight_kg', 'ends.last_event')} AS last_weight,
                ${TOP_OF('reps', 'ends.last_event')} AS last_reps
         FROM ends
         ORDER BY ends.name_key`,
        [window.start, window.end],
      );

      const overview = exercises.map((row) => ({
        exercise: rowToWorkoutExercise(row),
        lastStartAt: row.last_start_at,
        change: overviewChange(row),
      }));
      // Ordem estável: no empate (e entre os nunca treinados), fica a ordem alfabética do SQL.
      return overview.sort((a, b) => {
        if (a.lastStartAt === b.lastStartAt) return 0;
        if (a.lastStartAt === null) return 1;
        if (b.lastStartAt === null) return -1;
        return b.lastStartAt - a.lastStartAt;
      });
    },
  };
}
