import type { SqlValue } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { UniqueNameTarget } from '@/core/database/uniqueName';
import {
  findLiveIdByNameKey,
  normalizeDisplayName,
  validateName,
  writeWithUniqueName,
} from '@/core/database/uniqueName';
import { ValidationError } from '@/core/errors';
import { toNameKey } from '@/core/text/nameKey';

import type { WorkoutExercise, WorkoutExerciseId } from './types';

export interface WorkoutExerciseRow {
  readonly id: string;
  readonly name: string;
  readonly name_key: string;
  readonly muscle_group: string | null;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'workout_exercises';
const TARGET: UniqueNameTarget = { table: TABLE, entity: 'workout_exercise' };
const COLUMNS = 'id, name, name_key, muscle_group, created_at, updated_at, deleted_at';

export function rowToWorkoutExercise(row: WorkoutExerciseRow): WorkoutExercise {
  return {
    id: row.id as WorkoutExerciseId,
    name: row.name,
    muscleGroup: row.muscle_group,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

/** Grupo muscular é texto livre (spec não fixa a lista); vazio vira null. */
function normalizeMuscleGroup(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = normalizeDisplayName(value);
  return cleaned.length === 0 ? null : cleaned;
}

export interface NewWorkoutExerciseInput {
  readonly name: string;
  readonly muscleGroup?: string | null;
}

/** `undefined` = manter; `muscleGroup: null` = apagar. */
export interface WorkoutExercisePatch {
  readonly name?: string;
  readonly muscleGroup?: string | null;
}

export interface WorkoutExerciseRepository {
  /** Lança ValidationError (name/required) ou DuplicateNameError. */
  create(input: NewWorkoutExerciseInput): Promise<WorkoutExercise>;
  getById(id: WorkoutExerciseId): Promise<WorkoutExercise | null>;
  /** Exercício vivo com o mesmo nome normalizado ("elevacao" acha "Elevação"). */
  findByName(name: string): Promise<WorkoutExercise | null>;
  /** Vivos, em ordem alfabética sem acento/maiúscula (ordem do name_key). */
  list(): Promise<WorkoutExercise[]>;
  /** null = não existe ou foi excluído. Lança ValidationError ou DuplicateNameError. */
  update(id: WorkoutExerciseId, patch: WorkoutExercisePatch): Promise<WorkoutExercise | null>;
  /** Exclusão lógica; libera o nome para reuso. false = não existia ou já excluído. */
  softDelete(id: WorkoutExerciseId): Promise<boolean>;
}

export function createWorkoutExerciseRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): WorkoutExerciseRepository {
  async function getById(id: WorkoutExerciseId): Promise<WorkoutExercise | null> {
    const row = await db.getFirst<WorkoutExerciseRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToWorkoutExercise(row);
  }

  return {
    getById,

    async create(input) {
      const issues = validateName('name', input.name);
      if (issues.length > 0) throw new ValidationError(issues);

      const name = normalizeDisplayName(input.name);
      const nameKey = toNameKey(name);
      const now = clock.now();
      const exercise: WorkoutExercise = {
        id: ids.newId<WorkoutExerciseId>(),
        name,
        muscleGroup: normalizeMuscleGroup(input.muscleGroup),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const values: SqlValue[] = [
        exercise.id,
        exercise.name,
        nameKey,
        exercise.muscleGroup,
        now,
        now,
        null,
      ];
      await writeWithUniqueName(db, TARGET, nameKey, null, () =>
        db.run(`INSERT INTO ${TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`, values),
      );
      return exercise;
    },

    async findByName(name) {
      const nameKey = toNameKey(name);
      if (nameKey.length === 0) return null;
      const id = await findLiveIdByNameKey(db, TABLE, nameKey);
      return id === null ? null : getById(id as WorkoutExerciseId);
    },

    async list() {
      const rows = await db.getAll<WorkoutExerciseRow>(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE deleted_at IS NULL ORDER BY name_key`,
      );
      return rows.map(rowToWorkoutExercise);
    },

    async update(id, patch) {
      if (patch.name !== undefined) {
        const issues = validateName('name', patch.name);
        if (issues.length > 0) throw new ValidationError(issues);
      }

      const current = await getById(id);
      if (current === null) return null;

      const name = patch.name === undefined ? current.name : normalizeDisplayName(patch.name);
      const muscleGroup =
        patch.muscleGroup === undefined
          ? current.muscleGroup
          : normalizeMuscleGroup(patch.muscleGroup);

      // Só grava o que mudou (mesma regra do repositório de eventos).
      const changes: [string, SqlValue][] = [];
      if (name !== current.name) changes.push(['name', name], ['name_key', toNameKey(name)]);
      if (muscleGroup !== current.muscleGroup) changes.push(['muscle_group', muscleGroup]);
      if (changes.length === 0) return current;

      const assignments = changes.map(([column]) => `${column} = ?`).join(', ');
      const write = () =>
        db.run(
          `UPDATE ${TABLE} SET ${assignments}, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
          [...changes.map(([, value]) => value), clock.now(), id],
        );
      const result =
        name === current.name
          ? await write()
          : await writeWithUniqueName(db, TARGET, toNameKey(name), id, write);
      return result.changes === 0 ? null : getById(id);
    },

    async softDelete(id) {
      const now = clock.now();
      const result = await db.run(
        `UPDATE ${TABLE} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        [now, now, id],
      );
      return result.changes > 0;
    },
  };
}
