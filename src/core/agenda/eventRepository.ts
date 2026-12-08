import type { SqlValue } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import { ValidationError } from '../errors';
import type { EpochMs } from '../types/primitives';
import type { EventRow } from './eventMapper';
import { EVENT_COLUMNS, eventRowValues, eventToRow, rowToEvent } from './eventMapper';
import { validateEventFields } from './eventValidation';
import type {
  AgendaEvent,
  EventId,
  EventStatus,
  ModuleKind,
  ModuleType,
  TimeWindow,
} from './types';
import { EVENT_STATUSES, MAX_EVENT_SPAN_MS, parseModuleKind } from './types';

export type NewEventInput = ModuleKind & {
  readonly title: string;
  readonly notes?: string | null;
  readonly startAt: EpochMs;
  readonly endAt: EpochMs;
  readonly isDemo?: boolean;
};

/**
 * Campos editáveis. Módulo e tipo (kind) NÃO mudam depois de criado: as extensões 1:1
 * (study_sessions, workout_sets...) dependem deles. Para trocar, exclua e crie outro.
 * `undefined` = manter; `notes: null` = apagar as notas.
 */
export interface EventPatch {
  readonly title?: string;
  readonly notes?: string | null;
  readonly startAt?: EpochMs;
  readonly endAt?: EpochMs;
}

export interface WindowQueryOptions {
  readonly moduleType?: ModuleType;
}

export interface EventRepository {
  /** Lança ValidationError. O evento nasce 'scheduled'. */
  create(input: NewEventInput): Promise<AgendaEvent>;
  /** Só eventos não excluídos. */
  getById(id: EventId): Promise<AgendaEvent | null>;
  /** Eventos que se sobrepõem a [start, end), por início e depois id. */
  listInWindow(window: TimeWindow, options?: WindowQueryOptions): Promise<AgendaEvent[]>;
  /** null = não existe ou foi excluído. Lança ValidationError (regras sobre o resultado final). */
  update(id: EventId, patch: EventPatch): Promise<AgendaEvent | null>;
  /** 'completed' grava completed_at = agora; outros status limpam. Mesmo status = nada muda. */
  setStatus(id: EventId, status: EventStatus): Promise<AgendaEvent | null>;
  /** Exclusão lógica. false = não existia ou já estava excluído. */
  softDelete(id: EventId): Promise<boolean>;
}

/** Título sem espaços nas pontas. */
export function normalizeTitle(title: string): string {
  return title.trim();
}

/** Notas vazias ou só com espaços viram null (sem notas). */
export function normalizeNotes(notes: string | null | undefined): string | null {
  if (notes === null || notes === undefined) return null;
  const trimmed = notes.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/** Colunas que um patch pode alterar, na ordem do SET. */
type PatchableColumn = 'title' | 'notes' | 'start_at' | 'end_at';

export function createEventRepository({ db, clock, ids }: RepositoryDependencies): EventRepository {
  async function getById(id: EventId): Promise<AgendaEvent | null> {
    const row = await db.getFirst<EventRow>(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToEvent(row);
  }

  return {
    getById,

    async create(input) {
      const title = normalizeTitle(input.title);
      const moduleKind = parseModuleKind(input.moduleType, input.kind);
      const issues = validateEventFields({
        moduleType: input.moduleType,
        kind: input.kind,
        title,
        startAt: input.startAt,
        endAt: input.endAt,
      });
      // moduleKind === null já gera issue 'kind'; a segunda condição só estreita o tipo.
      if (issues.length > 0 || moduleKind === null) throw new ValidationError(issues);

      const now = clock.now();
      const event: AgendaEvent = {
        ...moduleKind,
        status: 'scheduled',
        completedAt: null,
        id: ids.newId<EventId>(),
        title,
        notes: normalizeNotes(input.notes),
        startAt: input.startAt,
        endAt: input.endAt,
        isDemo: input.isDemo ?? false,
        occurrence: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const values = eventRowValues(eventToRow(event));
      const placeholders = values.map(() => '?').join(', ');
      await db.run(`INSERT INTO events (${EVENT_COLUMNS}) VALUES (${placeholders})`, values);
      return event;
    },

    async listInWindow(window, options = {}) {
      if (
        !Number.isSafeInteger(window.start) ||
        !Number.isSafeInteger(window.end) ||
        window.end <= window.start
      ) {
        throw new RangeError(`Invalid time window [${window.start}, ${window.end}).`);
      }
      // Sobreposição com [start, end): começa antes do fim E termina depois do início.
      // O piso start_at >= start - 7 dias é redundante para o resultado (nenhum evento dura mais),
      // mas limita a faixa lida no índice de start_at, em vez de ler tudo o que começou antes do fim.
      const params: SqlValue[] = [];
      let moduleFilter = '';
      if (options.moduleType !== undefined) {
        moduleFilter = 'AND module_type = ?';
        params.push(options.moduleType);
      }
      params.push(window.start - MAX_EVENT_SPAN_MS, window.end, window.start);

      const rows = await db.getAll<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events
         WHERE deleted_at IS NULL ${moduleFilter}
           AND start_at >= ? AND start_at < ? AND end_at > ?
         ORDER BY start_at, id`,
        params,
      );
      return rows.map(rowToEvent);
    },

    async update(id, patch) {
      const current = await getById(id);
      if (current === null) return null;

      const next = {
        title: patch.title === undefined ? current.title : normalizeTitle(patch.title),
        notes: patch.notes === undefined ? current.notes : normalizeNotes(patch.notes),
        startAt: patch.startAt ?? current.startAt,
        endAt: patch.endAt ?? current.endAt,
      };
      const issues = validateEventFields({
        moduleType: current.moduleType,
        kind: current.kind,
        ...next,
      });
      if (issues.length > 0) throw new ValidationError(issues);

      // Só grava o que mudou: um patch de título não sobrescreve horários alterados em paralelo.
      const changes: [PatchableColumn, SqlValue][] = [];
      if (next.title !== current.title) changes.push(['title', next.title]);
      if (next.notes !== current.notes) changes.push(['notes', next.notes]);
      if (next.startAt !== current.startAt) changes.push(['start_at', next.startAt]);
      if (next.endAt !== current.endAt) changes.push(['end_at', next.endAt]);
      if (changes.length === 0) return current;

      const assignments = changes.map(([column]) => `${column} = ?`).join(', ');
      const result = await db.run(
        `UPDATE events SET ${assignments}, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        [...changes.map(([, value]) => value), clock.now(), id],
      );
      return result.changes === 0 ? null : getById(id);
    },

    async setStatus(id, status) {
      if (!EVENT_STATUSES.includes(status)) {
        throw new ValidationError([{ field: 'status', rule: 'invalid' }]);
      }
      const current = await getById(id);
      if (current === null) return null;
      if (current.status === status) return current;

      const now = clock.now();
      const result = await db.run(
        `UPDATE events SET status = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [status, status === 'completed' ? now : null, now, id],
      );
      return result.changes === 0 ? null : getById(id);
    },

    async softDelete(id) {
      const now = clock.now();
      const result = await db.run(
        'UPDATE events SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
        [now, now, id],
      );
      return result.changes > 0;
    },
  };
}
