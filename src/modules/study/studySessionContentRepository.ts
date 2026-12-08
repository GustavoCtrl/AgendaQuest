import type { RepositoryDependencies } from '@/core/database/repository';

import type { StudyCaptureDraft } from './studyCapture';
import type { StudySessionContent, StudySessionId } from './types';

interface StudySessionContentRow {
  readonly session_id: string;
  readonly blank_summary: string;
  readonly feynman_explanation: string;
  readonly anchor_looks_like: string | null;
  readonly anchor_why_exists: string | null;
  readonly anchor_where_breaks: string | null;
  readonly updated_at: number;
}

const TABLE = 'study_session_contents';
export const STUDY_SESSION_CONTENT_COLUMN_NAMES = [
  'session_id',
  'blank_summary',
  'feynman_explanation',
  'anchor_looks_like',
  'anchor_why_exists',
  'anchor_where_breaks',
  'updated_at',
] as const;
const COLUMNS = STUDY_SESSION_CONTENT_COLUMN_NAMES.join(', ');

function rowToContent(row: StudySessionContentRow): StudySessionContent {
  return {
    sessionId: row.session_id as StudySessionId,
    blankSummary: row.blank_summary,
    feynmanExplanation: row.feynman_explanation,
    anchors: {
      looksLike: row.anchor_looks_like,
      whyExists: row.anchor_why_exists,
      whereBreaks: row.anchor_where_breaks,
    },
    updatedAt: row.updated_at,
  };
}

/** Âncora sem texto fica NULL (não respondida). */
function anchorValue(text: string): string | null {
  return text.trim() === '' ? null : text;
}

/**
 * Textos longos da sessão (spec 6.2: separados dos metadados, lidos só ao abrir a sessão). O texto
 * é gravado como digitado (sem trim), para o rascunho voltar exatamente igual.
 */
export interface StudySessionContentRepository {
  /** null = nada escrito ainda. */
  get(sessionId: StudySessionId): Promise<StudySessionContent | null>;
  /** Cria ou substitui o conteúdo da sessão. */
  save(sessionId: StudySessionId, draft: StudyCaptureDraft): Promise<StudySessionContent>;
}

export function createStudySessionContentRepository({
  db,
  clock,
}: RepositoryDependencies): StudySessionContentRepository {
  async function get(sessionId: StudySessionId): Promise<StudySessionContent | null> {
    const row = await db.getFirst<StudySessionContentRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE session_id = ?`,
      [sessionId],
    );
    return row === null ? null : rowToContent(row);
  }

  return {
    get,

    async save(sessionId, draft) {
      await db.run(
        `INSERT INTO ${TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (session_id) DO UPDATE SET
           blank_summary = excluded.blank_summary,
           feynman_explanation = excluded.feynman_explanation,
           anchor_looks_like = excluded.anchor_looks_like,
           anchor_why_exists = excluded.anchor_why_exists,
           anchor_where_breaks = excluded.anchor_where_breaks,
           updated_at = excluded.updated_at`,
        [
          sessionId,
          draft.blankSummary,
          draft.feynmanExplanation,
          anchorValue(draft.looksLike),
          anchorValue(draft.whyExists),
          anchorValue(draft.whereBreaks),
          clock.now(),
        ],
      );
      const saved = await get(sessionId);
      if (saved === null) throw new Error('study session content not found after save');
      return saved;
    },
  };
}
