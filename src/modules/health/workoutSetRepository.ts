import type { OccurrenceDataProbe } from '@/core/agenda/eventSeries';
import { runDataProbe } from '@/core/agenda/eventSeries';
import type { EventId } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import { ValidationError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import type { SetValues } from './setValues';
import { validateSetValues } from './setValues';
import type { WorkoutExerciseId, WorkoutSet, WorkoutSetId } from './types';

export interface WorkoutSetRow {
  readonly id: string;
  readonly event_id: string;
  readonly exercise_id: string;
  readonly set_index: number;
  readonly weight_kg: number;
  readonly reps: number;
  readonly rir: number | null;
  readonly note: string | null;
  readonly performed_at: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'workout_sets';
export const WORKOUT_SET_COLUMN_NAMES = [
  'id',
  'event_id',
  'exercise_id',
  'set_index',
  'weight_kg',
  'reps',
  'rir',
  'note',
  'performed_at',
  'created_at',
  'updated_at',
  'deleted_at',
] as const;
const COLUMNS = WORKOUT_SET_COLUMN_NAMES.join(', ');

/**
 * Treinos com séries registradas (não excluídas): ficam intactos quando a série de eventos muda.
 * `eventIdList` = a lista de parâmetros do IN (ex.: "?1, ?2"), para juntar com outros módulos.
 */
export function workoutEventsWithDataSql(eventIdList: string): string {
  return `SELECT event_id FROM ${TABLE}
    WHERE deleted_at IS NULL AND event_id IN (${eventIdList})`;
}

export const workoutEventsWithData: OccurrenceDataProbe = (executor, eventIds) =>
  runDataProbe(executor, eventIds, workoutEventsWithDataSql);

export function rowToWorkoutSet(row: WorkoutSetRow): WorkoutSet {
  return {
    id: row.id as WorkoutSetId,
    eventId: row.event_id as EventId,
    exerciseId: row.exercise_id as WorkoutExerciseId,
    setIndex: row.set_index,
    weightKg: row.weight_kg,
    reps: row.reps,
    rir: row.rir,
    note: row.note,
    performedAt: row.performed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export interface NewWorkoutSetInput extends SetValues {
  readonly eventId: EventId;
  readonly exerciseId: WorkoutExerciseId;
}

/** Séries de um exercício no treino anterior (spec 4.1: "Última sessão: 3×10 — 30 kg"). */
export interface LastSession {
  readonly eventId: EventId;
  readonly eventStartAt: EpochMs;
  /** Na ordem em que foram feitas (set_index). Nunca vazio. */
  readonly sets: readonly WorkoutSet[];
}

export interface WorkoutSetRepository {
  /**
   * Registra a próxima série do exercício neste treino (ordem = maior viva + 1; horário = agora).
   * Lança ValidationError se os valores forem inválidos (weightKg, reps, rir), se o evento não for
   * um treino vivo (eventId) ou se o exercício não existir mais (exerciseId).
   */
  add(input: NewWorkoutSetInput): Promise<WorkoutSet>;
  /** Séries vivas do treino, na ordem em que foram registradas. */
  listForEvent(eventId: EventId): Promise<WorkoutSet[]>;
  /** Exclusão lógica. false = não existia ou já excluída. */
  softDelete(id: WorkoutSetId): Promise<boolean>;
  /**
   * Séries do exercício no treino ANTERIOR ao evento `before` (pelo início; empate pelo id).
   * Ignora o próprio treino, treinos excluídos e séries excluídas. null = nunca feito antes.
   */
  lastSession(
    exerciseId: WorkoutExerciseId,
    before: { readonly id: EventId; readonly startAt: EpochMs },
  ): Promise<LastSession | null>;
}

export function createWorkoutSetRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): WorkoutSetRepository {
  async function getById(id: WorkoutSetId): Promise<WorkoutSet | null> {
    const row = await db.getFirst<WorkoutSetRow>(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ?`, [
      id,
    ]);
    return row === null ? null : rowToWorkoutSet(row);
  }

  async function assertTargets(eventId: EventId, exerciseId: WorkoutExerciseId): Promise<void> {
    const event = await db.getFirst<{ module_type: string; kind: string }>(
      'SELECT module_type, kind FROM events WHERE id = ? AND deleted_at IS NULL',
      [eventId],
    );
    if (event === null || event.module_type !== 'health' || event.kind !== 'workout') {
      throw new ValidationError([{ field: 'eventId', rule: 'invalid' }]);
    }
    const exercise = await db.getFirst<{ id: string }>(
      'SELECT id FROM workout_exercises WHERE id = ? AND deleted_at IS NULL',
      [exerciseId],
    );
    if (exercise === null) throw new ValidationError([{ field: 'exerciseId', rule: 'invalid' }]);
  }

  return {
    async add(input) {
      const rir = input.rir ?? null;
      const issues = validateSetValues({ weightKg: input.weightKg, reps: input.reps, rir });
      if (issues.length > 0) throw new ValidationError(issues);
      await assertTargets(input.eventId, input.exerciseId);

      const id = ids.newId<WorkoutSetId>();
      const now = clock.now();
      // Ordem calculada no próprio INSERT: um único comando, sem janela entre ler e gravar.
      await db.run(
        `INSERT INTO ${TABLE} (${COLUMNS})
         SELECT ?, ?, ?, COALESCE(MAX(set_index), 0) + 1, ?, ?, ?, NULL, ?, ?, ?, NULL
         FROM ${TABLE}
         WHERE event_id = ? AND exercise_id = ? AND deleted_at IS NULL`,
        [
          id,
          input.eventId,
          input.exerciseId,
          input.weightKg,
          input.reps,
          rir,
          now,
          now,
          now,
          input.eventId,
          input.exerciseId,
        ],
      );
      const created = await getById(id);
      if (created === null) throw new Error('workout set not found after insert');
      return created;
    },

    async listForEvent(eventId) {
      const rows = await db.getAll<WorkoutSetRow>(
        `SELECT ${COLUMNS} FROM ${TABLE}
         WHERE event_id = ? AND deleted_at IS NULL
         ORDER BY performed_at, id`,
        [eventId],
      );
      return rows.map(rowToWorkoutSet);
    },

    async softDelete(id) {
      const now = clock.now();
      const result = await db.run(
        `UPDATE ${TABLE} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        [now, now, id],
      );
      return result.changes > 0;
    },

    async lastSession(exerciseId, before) {
      // Desce pelos treinos a partir de `before` (índice de módulo + início) e para no primeiro
      // que tem séries do exercício: o custo não cresce com o histórico.
      const previous = await db.getFirst<{ event_id: string; start_at: number }>(
        `SELECT e.id AS event_id, e.start_at FROM events e
         WHERE e.deleted_at IS NULL AND e.module_type = 'health' AND e.kind = 'workout'
           AND e.id <> ?
           AND e.start_at <= ? AND (e.start_at < ? OR e.id < ?)
           AND EXISTS (
             SELECT 1 FROM ${TABLE} s
             WHERE s.event_id = e.id AND s.exercise_id = ? AND s.deleted_at IS NULL
           )
         ORDER BY e.start_at DESC, e.id DESC
         LIMIT 1`,
        [before.id, before.startAt, before.startAt, before.id, exerciseId],
      );
      if (previous === null) return null;

      const rows = await db.getAll<WorkoutSetRow>(
        `SELECT ${COLUMNS} FROM ${TABLE}
         WHERE event_id = ? AND exercise_id = ? AND deleted_at IS NULL
         ORDER BY set_index`,
        [previous.event_id, exerciseId],
      );
      return {
        eventId: previous.event_id as EventId,
        eventStartAt: previous.start_at,
        sets: rows.map(rowToWorkoutSet),
      };
    },
  };
}
