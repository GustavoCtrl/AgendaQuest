import type { SqlValue } from '../database/driver';
import { toSqlBoolean } from '../database/repository';
import { DataIntegrityError } from '../errors';
import type {
  AgendaEvent,
  EventCompletion,
  EventId,
  EventOccurrence,
  EventSeriesId,
  EventStatus,
} from './types';
import { EVENT_STATUSES, parseModuleKind } from './types';

/** Linha de `events` como o driver devolve (snake_case, booleanos 0/1). */
export interface EventRow {
  readonly id: string;
  readonly module_type: string;
  readonly kind: string;
  readonly title: string;
  readonly notes: string | null;
  readonly start_at: number;
  readonly end_at: number;
  readonly status: string;
  readonly completed_at: number | null;
  readonly is_demo: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
  readonly series_id: string | null;
  readonly occurrence_start: number | null;
  readonly series_exception: number;
}

/** Todas as colunas de `events`. Um teste confere esta lista contra o schema real (PRAGMA table_info). */
export const EVENT_COLUMN_NAMES = [
  'id',
  'module_type',
  'kind',
  'title',
  'notes',
  'start_at',
  'end_at',
  'status',
  'completed_at',
  'is_demo',
  'created_at',
  'updated_at',
  'deleted_at',
  // Migration v3 (ADD COLUMN acrescenta no fim da tabela).
  'series_id',
  'occurrence_start',
  'series_exception',
] as const satisfies readonly (keyof EventRow)[];

/** Lista para SELECT/INSERT, sem depender de `SELECT *`. */
export const EVENT_COLUMNS = EVENT_COLUMN_NAMES.join(', ');

/** Valores na mesma ordem de EVENT_COLUMNS, prontos para o bind posicional. */
export function eventRowValues(row: EventRow): SqlValue[] {
  return EVENT_COLUMN_NAMES.map((column) => row[column]);
}

const TABLE = 'events';

/**
 * Linha → domínio. Valida o que o banco não restringe (module_type/kind) e reconfere o que o tipo
 * exige (status, completed_at, is_demo). Linha inconsistente = bug ou dado corrompido → DataIntegrityError.
 */
export function rowToEvent(row: EventRow): AgendaEvent {
  const fail = (detail: string) => new DataIntegrityError(TABLE, row.id, detail);

  const moduleKind = parseModuleKind(row.module_type, row.kind);
  if (moduleKind === null) {
    throw fail(`unknown module/kind "${row.module_type}/${row.kind}"`);
  }
  if (row.is_demo !== 0 && row.is_demo !== 1) {
    throw fail(`is_demo must be 0 or 1, got ${row.is_demo}`);
  }
  if (row.series_exception !== 0 && row.series_exception !== 1) {
    throw fail(`series_exception must be 0 or 1, got ${row.series_exception}`);
  }

  return {
    ...moduleKind,
    ...parseCompletion(row, fail),
    id: row.id as EventId,
    title: row.title,
    notes: row.notes,
    startAt: row.start_at,
    endAt: row.end_at,
    isDemo: row.is_demo === 1,
    occurrence: parseOccurrence(row, fail),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function parseCompletion(
  row: EventRow,
  fail: (detail: string) => DataIntegrityError,
): EventCompletion {
  if (!isEventStatus(row.status)) {
    throw fail(`unknown status "${row.status}"`);
  }
  if (row.status === 'completed') {
    if (row.completed_at === null) throw fail('completed event without completed_at');
    return { status: 'completed', completedAt: row.completed_at };
  }
  if (row.completed_at !== null) throw fail(`${row.status} event with completed_at`);
  return { status: row.status, completedAt: null };
}

function parseOccurrence(
  row: EventRow,
  fail: (detail: string) => DataIntegrityError,
): EventOccurrence | null {
  if (row.series_id === null) {
    if (row.occurrence_start !== null) throw fail('occurrence_start without series_id');
    if (row.series_exception !== 0) throw fail('series_exception without series_id');
    return null;
  }
  if (row.occurrence_start === null) throw fail('series_id without occurrence_start');
  return {
    seriesId: row.series_id as EventSeriesId,
    occurrenceStart: row.occurrence_start,
    exception: row.series_exception === 1,
  };
}

function isEventStatus(value: string): value is EventStatus {
  return (EVENT_STATUSES as readonly string[]).includes(value);
}

/** Domínio → linha (para INSERT). */
export function eventToRow(event: AgendaEvent): EventRow {
  return {
    id: event.id,
    module_type: event.moduleType,
    kind: event.kind,
    title: event.title,
    notes: event.notes,
    start_at: event.startAt,
    end_at: event.endAt,
    status: event.status,
    completed_at: event.completedAt,
    is_demo: toSqlBoolean(event.isDemo),
    created_at: event.createdAt,
    updated_at: event.updatedAt,
    deleted_at: event.deletedAt,
    series_id: event.occurrence?.seriesId ?? null,
    occurrence_start: event.occurrence?.occurrenceStart ?? null,
    series_exception: toSqlBoolean(event.occurrence?.exception ?? false),
  };
}
