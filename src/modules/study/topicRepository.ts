import type { RepositoryDependencies } from '@/core/database/repository';
import { normalizeDisplayName, validateName } from '@/core/database/uniqueName';
import { DataIntegrityError, DuplicateNameError, ValidationError } from '@/core/errors';
import { toNameKey } from '@/core/text/nameKey';

import type { StudySubjectId, StudyTopic, StudyTopicId, TopicStatus } from './types';
import { TOPIC_STATUSES } from './types';

export interface StudyTopicRow {
  readonly id: string;
  readonly subject_id: string;
  readonly title: string;
  readonly status: string;
  readonly mastered_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'study_topics';
const COLUMNS = 'id, subject_id, title, status, mastered_at, created_at, updated_at, deleted_at';

function isTopicStatus(value: string): value is TopicStatus {
  return (TOPIC_STATUSES as readonly string[]).includes(value);
}

export function rowToStudyTopic(row: StudyTopicRow): StudyTopic {
  if (!isTopicStatus(row.status)) {
    throw new DataIntegrityError(TABLE, row.id, `unknown status "${row.status}"`);
  }
  return {
    id: row.id as StudyTopicId,
    subjectId: row.subject_id as StudySubjectId,
    title: row.title,
    status: row.status,
    masteredAt: row.mastered_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export interface NewStudyTopicInput {
  readonly subjectId: StudySubjectId;
  readonly title: string;
}

export interface StudyTopicRepository {
  /**
   * Novo tópico 'active' na disciplina. Lança ValidationError (title/required; subjectId/invalid se
   * a disciplina não existir mais) ou DuplicateNameError (mesmo título normalizado na disciplina).
   */
  create(input: NewStudyTopicInput): Promise<StudyTopic>;
  /** Só tópicos não excluídos. */
  getById(id: StudyTopicId): Promise<StudyTopic | null>;
  /** Vivos da disciplina (qualquer status), em ordem alfabética sem acento/maiúscula. */
  listBySubject(subjectId: StudySubjectId): Promise<StudyTopic[]>;
}

/**
 * Tópicos de uma disciplina. O banco não tem índice único de título (o mesmo título pode existir
 * em disciplinas diferentes); a unicidade dentro da disciplina é conferida aqui.
 */
export function createStudyTopicRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): StudyTopicRepository {
  async function listBySubject(subjectId: StudySubjectId): Promise<StudyTopic[]> {
    const rows = await db.getAll<StudyTopicRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE subject_id = ? AND deleted_at IS NULL`,
      [subjectId],
    );
    return rows
      .map((row) => ({ topic: rowToStudyTopic(row), key: toNameKey(row.title) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ topic }) => topic);
  }

  return {
    listBySubject,

    async getById(id) {
      const row = await db.getFirst<StudyTopicRow>(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ? AND deleted_at IS NULL`,
        [id],
      );
      return row === null ? null : rowToStudyTopic(row);
    },

    async create(input) {
      const issues = validateName('title', input.title);
      if (issues.length > 0) throw new ValidationError(issues);

      const subject = await db.getFirst<{ id: string }>(
        'SELECT id FROM study_subjects WHERE id = ? AND deleted_at IS NULL',
        [input.subjectId],
      );
      if (subject === null) throw new ValidationError([{ field: 'subjectId', rule: 'invalid' }]);

      const title = normalizeDisplayName(input.title);
      const nameKey = toNameKey(title);
      const existing = (await listBySubject(input.subjectId)).find(
        (topic) => toNameKey(topic.title) === nameKey,
      );
      if (existing !== undefined) throw new DuplicateNameError('study_topic', nameKey, existing.id);

      const now = clock.now();
      const topic: StudyTopic = {
        id: ids.newId<StudyTopicId>(),
        subjectId: input.subjectId,
        title,
        status: 'active',
        masteredAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.run(`INSERT INTO ${TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
        topic.id,
        topic.subjectId,
        title,
        topic.status,
        null,
        now,
        now,
        null,
      ]);
      return topic;
    },
  };
}
