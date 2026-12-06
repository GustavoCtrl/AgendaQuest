import type { SqlValue } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { toSqlBoolean } from '@/core/database/repository';
import type { UniqueNameTarget } from '@/core/database/uniqueName';
import {
  findLiveIdByNameKey,
  normalizeDisplayName,
  validateName,
  writeWithUniqueName,
} from '@/core/database/uniqueName';
import { DataIntegrityError, ValidationError } from '@/core/errors';
import { toNameKey } from '@/core/text/nameKey';

import type { StudySubject, StudySubjectId } from './types';

export interface StudySubjectRow {
  readonly id: string;
  readonly name: string;
  readonly name_key: string;
  readonly is_demo: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'study_subjects';
const TARGET: UniqueNameTarget = { table: TABLE, entity: 'study_subject' };
const COLUMNS = 'id, name, name_key, is_demo, created_at, updated_at, deleted_at';

export function rowToStudySubject(row: StudySubjectRow): StudySubject {
  if (row.is_demo !== 0 && row.is_demo !== 1) {
    throw new DataIntegrityError(TABLE, row.id, `is_demo must be 0 or 1, got ${row.is_demo}`);
  }
  return {
    id: row.id as StudySubjectId,
    name: row.name,
    isDemo: row.is_demo === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export interface NewStudySubjectInput {
  readonly name: string;
  readonly isDemo?: boolean;
}

export interface StudySubjectRepository {
  /** Lança ValidationError (name/required) ou DuplicateNameError. */
  create(input: NewStudySubjectInput): Promise<StudySubject>;
  getById(id: StudySubjectId): Promise<StudySubject | null>;
  /** Disciplina viva com o mesmo nome normalizado ("calculo" acha "Cálculo"). */
  findByName(name: string): Promise<StudySubject | null>;
  /** Vivas, em ordem alfabética sem acento/maiúscula (ordem do name_key). */
  list(): Promise<StudySubject[]>;
  /** null = não existe ou foi excluída. Lança ValidationError ou DuplicateNameError. */
  rename(id: StudySubjectId, name: string): Promise<StudySubject | null>;
  /** Exclusão lógica; libera o nome para reuso. false = não existia ou já excluída. */
  softDelete(id: StudySubjectId): Promise<boolean>;
}

export function createStudySubjectRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): StudySubjectRepository {
  async function getById(id: StudySubjectId): Promise<StudySubject | null> {
    const row = await db.getFirst<StudySubjectRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToStudySubject(row);
  }

  return {
    getById,

    async create(input) {
      const issues = validateName('name', input.name);
      if (issues.length > 0) throw new ValidationError(issues);

      const name = normalizeDisplayName(input.name);
      const nameKey = toNameKey(name);
      const now = clock.now();
      const subject: StudySubject = {
        id: ids.newId<StudySubjectId>(),
        name,
        isDemo: input.isDemo ?? false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const values: SqlValue[] = [
        subject.id,
        subject.name,
        nameKey,
        toSqlBoolean(subject.isDemo),
        now,
        now,
        null,
      ];
      await writeWithUniqueName(db, TARGET, nameKey, null, () =>
        db.run(`INSERT INTO ${TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`, values),
      );
      return subject;
    },

    async findByName(name) {
      const nameKey = toNameKey(name);
      if (nameKey.length === 0) return null;
      const id = await findLiveIdByNameKey(db, TABLE, nameKey);
      return id === null ? null : getById(id as StudySubjectId);
    },

    async list() {
      const rows = await db.getAll<StudySubjectRow>(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE deleted_at IS NULL ORDER BY name_key`,
      );
      return rows.map(rowToStudySubject);
    },

    async rename(id, newName) {
      const issues = validateName('name', newName);
      if (issues.length > 0) throw new ValidationError(issues);

      const current = await getById(id);
      if (current === null) return null;
      const name = normalizeDisplayName(newName);
      if (name === current.name) return current;

      const nameKey = toNameKey(name);
      const result = await writeWithUniqueName(db, TARGET, nameKey, id, () =>
        db.run(
          `UPDATE ${TABLE} SET name = ?, name_key = ?, updated_at = ?
           WHERE id = ? AND deleted_at IS NULL`,
          [name, nameKey, clock.now(), id],
        ),
      );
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
