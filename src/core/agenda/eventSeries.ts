import type { SqlDatabase, SqlExecutor } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import { DataIntegrityError, ValidationError } from '../errors';
import type { EpochMs, SoftDeletable, Timestamps } from '../types/primitives';
import type { EventRow } from './eventMapper';
import { EVENT_COLUMNS, eventRowValues, eventToRow, rowToEvent } from './eventMapper';
import type { NewEventInput } from './eventRepository';
import { normalizeNotes, normalizeTitle } from './eventRepository';
import { validateEventFields } from './eventValidation';
import type { RecurrenceEnd, RecurrenceRule } from './recurrence';
import {
  materializeHorizon,
  maskToWeekdays,
  occurrencesBetween,
  RECURRENCE_FREQUENCIES,
  recurrenceIssues,
  usesWeekdays,
  weekdaysToMask,
} from './recurrence';
import type { AgendaEvent, EventId, EventSeriesId, ModuleKind } from './types';
import { parseModuleKind } from './types';

/** Regra de um evento recorrente; cada repetição é um evento normal ligado a ela. */
export type EventSeries = ModuleKind &
  Timestamps &
  SoftDeletable & {
    readonly id: EventSeriesId;
    readonly title: string;
    readonly notes: string | null;
    /** Primeiro início da regra (data e hora local de referência). */
    readonly firstStartAt: EpochMs;
    readonly durationMs: number;
    readonly rule: RecurrenceRule;
    /** As repetições com início antes deste instante já existem como eventos. */
    readonly materializedUntil: EpochMs;
  };

interface EventSeriesRow {
  readonly id: string;
  readonly module_type: string;
  readonly kind: string;
  readonly title: string;
  readonly notes: string | null;
  readonly first_start_at: number;
  readonly duration_ms: number;
  readonly frequency: string;
  readonly weekdays: number;
  readonly until_day: number | null;
  readonly occurrence_count: number | null;
  readonly materialized_until: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'event_series';
export const EVENT_SERIES_COLUMN_NAMES = [
  'id',
  'module_type',
  'kind',
  'title',
  'notes',
  'first_start_at',
  'duration_ms',
  'frequency',
  'weekdays',
  'until_day',
  'occurrence_count',
  'materialized_until',
  'created_at',
  'updated_at',
  'deleted_at',
] as const satisfies readonly (keyof EventSeriesRow)[];
const COLUMNS = EVENT_SERIES_COLUMN_NAMES.join(', ');

function rowToSeries(row: EventSeriesRow): EventSeries {
  const fail = (detail: string) => new DataIntegrityError(TABLE, row.id, detail);
  const moduleKind = parseModuleKind(row.module_type, row.kind);
  if (moduleKind === null) throw fail(`unknown module/kind "${row.module_type}/${row.kind}"`);
  const frequency = RECURRENCE_FREQUENCIES.find((value) => value === row.frequency);
  if (frequency === undefined) throw fail(`unknown frequency "${row.frequency}"`);

  let end: RecurrenceEnd = { kind: 'never' };
  if (row.until_day !== null) end = { kind: 'until', lastDay: row.until_day };
  if (row.occurrence_count !== null) end = { kind: 'count', count: row.occurrence_count };

  return {
    ...moduleKind,
    id: row.id as EventSeriesId,
    title: row.title,
    notes: row.notes,
    firstStartAt: row.first_start_at,
    durationMs: row.duration_ms,
    rule: { frequency, weekdays: maskToWeekdays(row.weekdays), end },
    materializedUntil: row.materialized_until,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export interface EventSeriesService {
  /**
   * Cria a série e as repetições até 8 semanas à frente (ou 8 semanas depois do primeiro início),
   * numa transação. Devolve a primeira repetição. Lança ValidationError: campos do evento ou da
   * regra (recurrenceWeekdays, recurrenceUntil, recurrenceCount).
   */
  create(input: NewEventInput, rule: RecurrenceRule): Promise<AgendaEvent>;
  /** Só séries não excluídas. */
  getById(id: EventSeriesId): Promise<EventSeries | null>;
  /**
   * Garante as repetições de todas as séries até o horizonte (8 semanas à frente ou `windowEnd`,
   * o que for mais longe). Idempotente: repetição existente ou excluída não é recriada.
   * Devolve quantos eventos foram criados.
   */
  materializeUntil(windowEnd?: EpochMs): Promise<number>;
}

export function createEventSeriesService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
): EventSeriesService {
  const { db, clock, ids } = deps;

  async function getById(executor: SqlExecutor, id: EventSeriesId): Promise<EventSeries | null> {
    const row = await executor.getFirst<EventSeriesRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToSeries(row);
  }

  /** Cria as repetições de [materializedUntil, until) e avança o horizonte da série. */
  async function materialize(
    executor: SqlExecutor,
    series: EventSeries,
    until: EpochMs,
  ): Promise<number> {
    if (series.materializedUntil >= until) return 0;
    const pattern = { firstStartAt: series.firstStartAt, rule: series.rule };
    const starts = occurrencesBetween(pattern, series.materializedUntil, until);
    const now = clock.now();
    let created = 0;
    for (const start of starts) {
      const event: AgendaEvent = {
        moduleType: series.moduleType,
        kind: series.kind,
        status: 'scheduled',
        completedAt: null,
        id: ids.newId<EventId>(),
        title: series.title,
        notes: series.notes,
        startAt: start,
        endAt: start + series.durationMs,
        isDemo: false,
        occurrence: { seriesId: series.id, occurrenceStart: start, exception: false },
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      } as AgendaEvent;
      const values = eventRowValues(eventToRow(event));
      const result = await executor.run(
        `INSERT INTO events (${EVENT_COLUMNS}) VALUES (${values.map(() => '?').join(', ')})
         ON CONFLICT (series_id, occurrence_start) WHERE series_id IS NOT NULL DO NOTHING`,
        values,
      );
      created += result.changes;
    }
    await executor.run(`UPDATE ${TABLE} SET materialized_until = ? WHERE id = ?`, [
      until,
      series.id,
    ]);
    return created;
  }

  return {
    getById: (id) => getById(db, id),

    async create(input, rule) {
      const title = normalizeTitle(input.title);
      const moduleKind = parseModuleKind(input.moduleType, input.kind);
      const issues = [
        ...validateEventFields({ ...input, title }),
        ...recurrenceIssues(rule, input.startAt),
      ];
      if (issues.length > 0 || moduleKind === null) throw new ValidationError(issues);

      return db.transaction(async (tx) => {
        const id = ids.newId<EventSeriesId>();
        const now = clock.now();
        const { end } = rule;
        await tx.run(
          `INSERT INTO ${TABLE} (${COLUMNS}) VALUES (${EVENT_SERIES_COLUMN_NAMES.map(() => '?').join(', ')})`,
          [
            id,
            moduleKind.moduleType,
            moduleKind.kind,
            title,
            normalizeNotes(input.notes),
            input.startAt,
            input.endAt - input.startAt,
            rule.frequency,
            usesWeekdays(rule.frequency) ? weekdaysToMask(rule.weekdays) : 0,
            end.kind === 'until' ? end.lastDay : null,
            end.kind === 'count' ? end.count : null,
            input.startAt, // nada criado ainda: o horizonte começa no primeiro início
            now,
            now,
            null,
          ],
        );
        const series = await getById(tx, id);
        if (series === null) throw new Error('event series not found after insert');
        await materialize(
          tx,
          series,
          materializeHorizon(now, { firstStartAt: series.firstStartAt }),
        );

        const first = await tx.getFirst<EventRow>(
          `SELECT ${EVENT_COLUMNS} FROM events WHERE series_id = ?
           ORDER BY occurrence_start LIMIT 1`,
          [id],
        );
        // recurrenceIssues garante ao menos uma repetição.
        if (first === null) throw new Error('event series created without occurrences');
        return rowToEvent(first);
      });
    },

    materializeUntil(windowEnd) {
      return db.transaction(async (tx) => {
        const until = materializeHorizon(clock.now(), { windowEnd });
        const rows = await tx.getAll<EventSeriesRow>(
          `SELECT ${COLUMNS} FROM ${TABLE}
           WHERE deleted_at IS NULL AND materialized_until < ?`,
          [until],
        );
        let created = 0;
        for (const row of rows) created += await materialize(tx, rowToSeries(row), until);
        return created;
      });
    },
  };
}
