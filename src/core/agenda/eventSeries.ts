import type { SqlDatabase, SqlExecutor } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import { DataIntegrityError, ValidationError } from '../errors';
import { revokeEventXp } from '../gamification/eventXp';
import type { EpochMs, SoftDeletable, Timestamps } from '../types/primitives';
import { addDays, startOfDay } from './calendar';
import type { EventRow } from './eventMapper';
import { EVENT_COLUMNS, eventRowValues, eventToRow, rowToEvent } from './eventMapper';
import type { EventPatch, NewEventInput } from './eventRepository';
import { createEventRepository, normalizeNotes, normalizeTitle } from './eventRepository';
import { validateEventFields } from './eventValidation';
import type { RecurrenceEnd, RecurrencePattern, RecurrenceRule } from './recurrence';
import {
  countBefore,
  firstOccurrence,
  materializeHorizon,
  maskToWeekdays,
  monthIntervalOf,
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
  readonly month_day: number | null;
  readonly month_interval: number | null;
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
  'month_day',
  'month_interval',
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
    rule: {
      frequency,
      weekdays: maskToWeekdays(row.weekdays),
      end,
      ...(row.month_day === null ? {} : { monthDay: row.month_day }),
      ...(row.month_interval === null ? {} : { monthInterval: row.month_interval }),
    },
    materializedUntil: row.materialized_until,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

/** Seriado ou não, até onde vale uma edição ou exclusão de repetição. */
export type SeriesScope = 'this' | 'following';

/**
 * Quais destas repetições têm dados dos módulos (séries de treino, estudo...). Vem de
 * src/modules: o núcleo não conhece as tabelas dos módulos. Roda dentro da transação.
 */
export type OccurrenceDataProbe = (
  executor: SqlExecutor,
  eventIds: readonly EventId[],
) => Promise<ReadonlySet<EventId>>;

/** SELECT event_id de um módulo, com `eventIdList` (ex.: "?1, ?2") dentro de um IN. */
export type OccurrenceDataSql = (eventIdList: string) => string;

/**
 * Roda os SELECTs dos módulos num só comando (UNION), com os ids uma vez só (?1..?n, reusados por
 * todos): no aparelho, cada ida ao banco tem um custo fixo maior que o do SQL.
 */
export async function runDataProbe(
  executor: SqlExecutor,
  eventIds: readonly EventId[],
  ...queries: readonly OccurrenceDataSql[]
): Promise<ReadonlySet<EventId>> {
  if (eventIds.length === 0 || queries.length === 0) return new Set();
  const eventIdList = eventIds.map((_, index) => `?${index + 1}`).join(', ');
  const rows = await executor.getAll<{ readonly event_id: string }>(
    queries.map((query) => query(eventIdList)).join(' UNION '),
    [...eventIds],
  );
  return new Set(rows.map((row) => row.event_id as EventId));
}

/**
 * O que os módulos acrescentam às séries (src/modules/seriesHooks). O núcleo não conhece as
 * tabelas dos módulos: chama estes ganchos dentro das suas transações.
 */
export interface SeriesModuleHooks {
  /** Repetições que a série acabou de criar: o módulo grava o que é dele (ex.: sessão de estudo). */
  readonly occurrencesCreated: (
    deps: RepositoryDependencies,
    series: EventSeries,
    eventIds: readonly EventId[],
  ) => Promise<void>;
  /** Repetições com registros do módulo: não saem da agenda nem mudam com a série. */
  readonly hasData: OccurrenceDataProbe;
}

/** Sem módulos (testes do núcleo). */
export const NO_SERIES_HOOKS: SeriesModuleHooks = {
  occurrencesCreated: async () => undefined,
  hasData: async () => new Set(),
};

/** Série recém-gravada, antes das repetições: o módulo liga o que é dele (ex.: tópico do estudo). */
export type SeriesAttach = (deps: RepositoryDependencies, series: EventSeries) => Promise<void>;

export interface OccurrenceChange {
  readonly patch: EventPatch;
  /**
   * Só em 'following': regra a partir desta repetição (ruleFromOccurrence se não mudou);
   * null = deixa de repetir (este evento fica avulso).
   */
  readonly rule: RecurrenceRule | null;
  /**
   * Parte do módulo deste evento (ex.: trocar o tópico), na mesma transação, depois do evento.
   * Devolve se mudou algo (em 'this', o evento vira exceção).
   */
  readonly moduleUpdate?: (deps: RepositoryDependencies, eventId: EventId) => Promise<boolean>;
  /** Em 'following' com regra: liga a série nova ao módulo antes de criar as repetições. */
  readonly attach?: SeriesAttach;
}

export interface EventSeriesService {
  /**
   * Cria a série e as repetições até 8 semanas à frente (ou 8 semanas depois do primeiro início),
   * numa transação. Devolve a primeira repetição. Lança ValidationError: campos do evento ou da
   * regra (recurrenceWeekdays, recurrenceUntil, recurrenceCount).
   */
  create(input: NewEventInput, rule: RecurrenceRule, attach?: SeriesAttach): Promise<AgendaEvent>;
  /** Só séries não excluídas. */
  getById(id: EventSeriesId): Promise<EventSeries | null>;
  /**
   * Garante as repetições de todas as séries até o horizonte (8 semanas à frente ou `windowEnd`,
   * o que for mais longe). Idempotente: repetição existente ou excluída não é recriada.
   * Devolve quantos eventos foram criados.
   */
  materializeUntil(windowEnd?: EpochMs): Promise<number>;
  /**
   * Edita uma repetição (ou evento avulso, que só aceita 'this').
   * - 'this': só este evento, que vira exceção (mudanças futuras na série não o tocam).
   * - 'following': a série antiga termina antes desta repetição e uma nova começa nela, com as
   *   mudanças e `change.rule`. Repetições futuras sem dados saem da agenda e são recriadas pela
   *   nova série; as que têm dados (concluídas, puladas, editadas sozinhas, com registros do
   *   módulo) ficam intactas: presas à nova série como exceções quando ela cai no mesmo dia, ou
   *   avulsas.
   * null = o evento não existe mais. Lança ValidationError.
   */
  updateOccurrence(
    eventId: EventId,
    change: OccurrenceChange,
    scope: SeriesScope,
  ): Promise<AgendaEvent | null>;
  /**
   * Exclui uma repetição ('this') ou ela e as próximas ('following': a série termina antes dela;
   * repetições futuras com dados ficam, avulsas). false = o evento não existia.
   */
  deleteOccurrence(eventId: EventId, scope: SeriesScope): Promise<boolean>;
}

/** Maior lista de ids numa consulta IN (limite de parâmetros do SQLite). */
const ID_CHUNK = 400;

function patternOf(series: EventSeries): RecurrencePattern {
  return { firstStartAt: series.firstStartAt, rule: series.rule };
}

/** Linha de evento futura da série, só com o que decide se ela tem dados. */
interface FutureOccurrenceRow {
  readonly id: string;
  readonly status: string;
  readonly series_exception: number;
  readonly occurrence_start: number;
}

export function createEventSeriesService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
  hooks: SeriesModuleHooks,
): EventSeriesService {
  const { db, clock, ids } = deps;
  const scoped = (executor: SqlExecutor): RepositoryDependencies => ({ db: executor, clock, ids });

  async function getById(executor: SqlExecutor, id: EventSeriesId): Promise<EventSeries | null> {
    const row = await executor.getFirst<EventSeriesRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToSeries(row);
  }

  async function getEvent(executor: SqlExecutor, id: EventId): Promise<AgendaEvent | null> {
    const row = await executor.getFirst<EventRow>(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row === null ? null : rowToEvent(row);
  }

  /** Cria as repetições de [materializedUntil, until) e avança o horizonte da série. */
  async function materialize(
    executor: SqlExecutor,
    series: EventSeries,
    until: EpochMs,
  ): Promise<number> {
    if (series.materializedUntil >= until) return 0;
    const starts = occurrencesBetween(patternOf(series), series.materializedUntil, until);
    const now = clock.now();
    const created: EventId[] = [];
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
      if (result.changes > 0) created.push(event.id);
    }
    if (created.length > 0) await hooks.occurrencesCreated(scoped(executor), series, created);
    await executor.run(`UPDATE ${TABLE} SET materialized_until = ? WHERE id = ?`, [
      until,
      series.id,
    ]);
    return created.length;
  }

  /** Grava a série (sem repetições: o horizonte começa no primeiro início). */
  async function insertSeries(
    executor: SqlExecutor,
    input: NewEventInput,
    rule: RecurrenceRule,
  ): Promise<EventSeries> {
    const moduleKind = parseModuleKind(input.moduleType, input.kind);
    if (moduleKind === null) throw new ValidationError([{ field: 'kind', rule: 'invalid' }]);
    const id = ids.newId<EventSeriesId>();
    const now = clock.now();
    const { end } = rule;
    await executor.run(
      `INSERT INTO ${TABLE} (${COLUMNS}) VALUES (${EVENT_SERIES_COLUMN_NAMES.map(() => '?').join(', ')})`,
      [
        id,
        moduleKind.moduleType,
        moduleKind.kind,
        normalizeTitle(input.title),
        normalizeNotes(input.notes),
        input.startAt,
        input.endAt - input.startAt,
        rule.frequency,
        usesWeekdays(rule.frequency) ? weekdaysToMask(rule.weekdays) : 0,
        end.kind === 'until' ? end.lastDay : null,
        end.kind === 'count' ? end.count : null,
        input.startAt,
        now,
        now,
        null,
        rule.frequency === 'monthly' ? (rule.monthDay ?? null) : null,
        rule.frequency === 'monthly' && monthIntervalOf(rule) > 1 ? monthIntervalOf(rule) : null,
      ],
    );
    const series = await getById(executor, id);
    if (series === null) throw new Error('event series not found after insert');
    return series;
  }

  /** Ids (das linhas dadas) que têm dados e por isso não podem sair da agenda nem mudar. */
  async function withData(
    executor: SqlExecutor,
    rows: readonly FutureOccurrenceRow[],
  ): Promise<Set<string>> {
    const kept = new Set<string>();
    for (const row of rows) {
      if (row.status !== 'scheduled' || row.series_exception === 1) kept.add(row.id);
    }
    const rest = rows.filter((row) => !kept.has(row.id)).map((row) => row.id as EventId);
    for (let i = 0; i < rest.length; i += ID_CHUNK) {
      const found = await hooks.hasData(executor, rest.slice(i, i + ID_CHUNK));
      for (const id of found) kept.add(id);
    }
    return kept;
  }

  /**
   * Termina a série antes da repetição `slot`: a regra passa a gerar só as anteriores (nenhuma →
   * a série é excluída). Repetições depois do slot (menos `exceptId`) sem dados são excluídas; as
   * com dados ficam como estão, mas fora da série (avulsas, sem ↻: a regra delas acabou), e são
   * devolvidas. A série encerrada não as recria: ela não gera nada depois do slot.
   */
  async function endSeriesBefore(
    executor: SqlExecutor,
    series: EventSeries,
    slot: EpochMs,
    exceptId: EventId,
  ): Promise<FutureOccurrenceRow[]> {
    const now = clock.now();
    const before = countBefore(patternOf(series), slot);
    if (before === 0) {
      await executor.run(
        `UPDATE ${TABLE} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        [now, now, series.id],
      );
    } else {
      await executor.run(
        `UPDATE ${TABLE} SET until_day = NULL, occurrence_count = ?, updated_at = ? WHERE id = ?`,
        [before, now, series.id],
      );
    }

    const future = await executor.getAll<FutureOccurrenceRow>(
      `SELECT id, status, series_exception, occurrence_start FROM events
       WHERE series_id = ? AND occurrence_start > ? AND id <> ? AND deleted_at IS NULL`,
      [series.id, slot, exceptId],
    );
    const kept = await withData(executor, future);
    for (const row of future) {
      await executor.run(
        kept.has(row.id)
          ? `UPDATE events SET series_id = NULL, occurrence_start = NULL, series_exception = 0
             WHERE id = ?`
          : 'UPDATE events SET deleted_at = ?, updated_at = ? WHERE id = ?',
        kept.has(row.id) ? [row.id] : [now, now, row.id],
      );
    }
    return future.filter((row) => kept.has(row.id));
  }

  /**
   * Repetições mantidas da série antiga passam para a nova, como exceções, quando ela tem
   * repetição no mesmo dia (a nova não cria outra ali). As demais continuam avulsas.
   */
  async function adoptKept(
    executor: SqlExecutor,
    series: EventSeries,
    kept: readonly FutureOccurrenceRow[],
    takenStart: EpochMs,
  ): Promise<void> {
    if (kept.length === 0) return;
    const slots = kept.map((row) => row.occurrence_start);
    const from = startOfDay(Math.min(...slots));
    const until = addDays(startOfDay(Math.max(...slots)), 1);
    const byDay = new Map<EpochMs, EpochMs>();
    for (const start of occurrencesBetween(patternOf(series), from, until)) {
      byDay.set(startOfDay(start), start);
    }
    for (const row of kept) {
      const start = byDay.get(startOfDay(row.occurrence_start));
      if (start === undefined || start === takenStart) continue;
      byDay.delete(startOfDay(row.occurrence_start));
      await executor.run(
        'UPDATE events SET series_id = ?, occurrence_start = ?, series_exception = 1 WHERE id = ?',
        [series.id, start, row.id],
      );
    }
  }

  return {
    getById: (id) => getById(db, id),

    async create(input, rule, attach) {
      const title = normalizeTitle(input.title);
      const moduleKind = parseModuleKind(input.moduleType, input.kind);
      const issues = [
        ...validateEventFields({ ...input, title }),
        ...recurrenceIssues(rule, input.startAt),
      ];
      if (issues.length > 0 || moduleKind === null) throw new ValidationError(issues);

      return db.transaction(async (tx) => {
        const series = await insertSeries(tx, input, rule);
        await attach?.(scoped(tx), series);
        await materialize(
          tx,
          series,
          materializeHorizon(clock.now(), { firstStartAt: series.firstStartAt }),
        );

        const first = await tx.getFirst<EventRow>(
          `SELECT ${EVENT_COLUMNS} FROM events WHERE series_id = ?
           ORDER BY occurrence_start LIMIT 1`,
          [series.id],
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

    updateOccurrence(eventId, change, scope) {
      return db.transaction(async (tx) => {
        const events = createEventRepository(scoped(tx));
        const current = await getEvent(tx, eventId);
        if (current === null) return null;
        const occurrence = current.occurrence;
        const series = occurrence === null ? null : await getById(tx, occurrence.seriesId);

        if (scope === 'this' || occurrence === null || series === null) {
          const updated = await events.update(eventId, change.patch);
          if (updated === null) return null;
          const moduleChanged = (await change.moduleUpdate?.(scoped(tx), eventId)) ?? false;
          const changed =
            moduleChanged ||
            updated.title !== current.title ||
            updated.notes !== current.notes ||
            updated.startAt !== current.startAt ||
            updated.endAt !== current.endAt;
          if (!changed || occurrence === null || occurrence.exception) return updated;
          await tx.run('UPDATE events SET series_exception = 1 WHERE id = ?', [eventId]);
          return getEvent(tx, eventId);
        }

        // Valida tudo antes de mexer na série: um erro não deixa nada pela metade.
        const updated = await events.update(eventId, change.patch);
        if (updated === null) return null;
        if (change.rule !== null) {
          const issues = recurrenceIssues(change.rule, updated.startAt);
          if (issues.length > 0) throw new ValidationError(issues);
        }
        await change.moduleUpdate?.(scoped(tx), eventId);

        const kept = await endSeriesBefore(tx, series, occurrence.occurrenceStart, eventId);

        if (change.rule === null) {
          await tx.run(
            `UPDATE events SET series_id = NULL, occurrence_start = NULL, series_exception = 0
             WHERE id = ?`,
            [eventId],
          );
          return getEvent(tx, eventId);
        }

        const next = await insertSeries(tx, updated, change.rule);
        await change.attach?.(scoped(tx), next);
        // Início fora da regra (ex.: movido para um dia que não está nos dias da semana): o evento
        // continua sendo o primeiro da série, mas como exceção.
        const inRule = firstOccurrence(patternOf(next)) === updated.startAt;
        await tx.run(
          'UPDATE events SET series_id = ?, occurrence_start = ?, series_exception = ? WHERE id = ?',
          [next.id, updated.startAt, inRule ? 0 : 1, eventId],
        );
        await adoptKept(tx, next, kept, updated.startAt);
        await materialize(
          tx,
          next,
          materializeHorizon(clock.now(), { firstStartAt: next.firstStartAt }),
        );
        return getEvent(tx, eventId);
      });
    },

    deleteOccurrence(eventId, scope) {
      return db.transaction(async (tx) => {
        const current = await getEvent(tx, eventId);
        if (current === null) return false;
        const occurrence = current.occurrence;
        if (scope === 'following' && occurrence !== null) {
          const series = await getById(tx, occurrence.seriesId);
          if (series !== null) {
            await endSeriesBefore(tx, series, occurrence.occurrenceStart, eventId);
          }
        }
        // A linha excluída fica: a repetição não é recriada quando o horizonte avança.
        const deleted = await createEventRepository(scoped(tx)).softDelete(eventId);
        // Concluído e excluído: sai só o XP que este evento deu (decisão do Passo 11).
        if (deleted) await revokeEventXp(scoped(tx), eventId);
        return deleted;
      });
    },
  };
}
