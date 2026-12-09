import type { OccurrenceDataProbe } from '@/core/agenda/eventSeries';
import type { EventId } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import { ValidationError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import { isBodyMetric, validateMeasurement } from './bodyMetrics';
import type { BodyMeasurement, BodyMeasurementId, BodyMetric } from './types';
import { BODY_METRICS } from './types';

interface BodyMeasurementRow {
  readonly id: string;
  readonly event_id: string | null;
  readonly metric: string;
  readonly value: number;
  readonly measured_at: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly deleted_at: number | null;
}

const TABLE = 'body_measurements';
export const BODY_MEASUREMENT_COLUMN_NAMES = [
  'id',
  'event_id',
  'metric',
  'value',
  'measured_at',
  'created_at',
  'updated_at',
  'deleted_at',
] as const satisfies readonly (keyof BodyMeasurementRow)[];
const COLUMNS = BODY_MEASUREMENT_COLUMN_NAMES.join(', ');

/**
 * Medida de uma linha; null = medida que este build não conhece (lista extensível: uma versão mais
 * nova pode ter gravado outras). Ela fica no banco, só não aparece.
 */
function rowToMeasurement(row: BodyMeasurementRow): BodyMeasurement | null {
  if (!isBodyMetric(row.metric)) return null;
  return {
    id: row.id as BodyMeasurementId,
    eventId: row.event_id as EventId | null,
    metric: row.metric,
    value: row.value,
    measuredAt: row.measured_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function knownMeasurements(rows: readonly BodyMeasurementRow[]): BodyMeasurement[] {
  return rows.flatMap((row) => rowToMeasurement(row) ?? []);
}

/** Acompanhamentos com medidas (não excluídas): ficam intactos quando a série de eventos muda. */
export const bodyEventsWithData: OccurrenceDataProbe = async (executor, eventIds) => {
  if (eventIds.length === 0) return new Set();
  const rows = await executor.getAll<{ readonly event_id: string }>(
    `SELECT DISTINCT event_id FROM ${TABLE}
     WHERE deleted_at IS NULL AND event_id IN (${eventIds.map(() => '?').join(', ')})`,
    [...eventIds],
  );
  return new Set(rows.map((row) => row.event_id as EventId));
};

/** Uma medida do histórico. */
export interface MeasurementPoint {
  readonly value: number;
  /** Quando foi medida: o início do acompanhamento (ou measured_at, se não tem evento). */
  readonly at: EpochMs;
}

export interface BodyMeasurementRepository {
  /** Medidas vivas do acompanhamento, na ordem de BODY_METRICS. */
  listForEvent(eventId: EventId): Promise<BodyMeasurement[]>;
  /**
   * Grava o valor da medida neste acompanhamento (troca o que já houver). A data da medida é o
   * início do evento. Lança ValidationError se o valor for inválido (value) ou se o evento não for
   * um acompanhamento corporal vivo (eventId).
   */
  set(eventId: EventId, metric: BodyMetric, value: number): Promise<BodyMeasurement>;
  /** Apaga (exclusão lógica) a medida deste acompanhamento. false = não havia. */
  clear(eventId: EventId, metric: BodyMetric): Promise<boolean>;
  /**
   * Para cada medida, as últimas `limit` de antes do acompanhamento `before` (pelo início; empate
   * pelo id), da mais antiga para a mais nova. Ignora o próprio acompanhamento, eventos excluídos e
   * medidas excluídas. Medida sem nenhuma anterior não aparece.
   */
  history(
    before: { readonly id: EventId; readonly startAt: EpochMs },
    limit: number,
  ): Promise<ReadonlyMap<BodyMetric, readonly MeasurementPoint[]>>;
}

export function createBodyMeasurementRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): BodyMeasurementRepository {
  async function getLive(eventId: EventId, metric: BodyMetric): Promise<BodyMeasurement | null> {
    const row = await db.getFirst<BodyMeasurementRow>(
      `SELECT ${COLUMNS} FROM ${TABLE} WHERE event_id = ? AND metric = ? AND deleted_at IS NULL`,
      [eventId, metric],
    );
    return row === null ? null : rowToMeasurement(row);
  }

  return {
    async listForEvent(eventId) {
      const rows = await db.getAll<BodyMeasurementRow>(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE event_id = ? AND deleted_at IS NULL`,
        [eventId],
      );
      const order = (m: BodyMeasurement) => BODY_METRICS.indexOf(m.metric);
      return knownMeasurements(rows).sort((a, b) => order(a) - order(b));
    },

    async set(eventId, metric, value) {
      if (!isBodyMetric(metric)) throw new ValidationError([{ field: 'metric', rule: 'invalid' }]);
      const issues = validateMeasurement(metric, value);
      if (issues.length > 0) throw new ValidationError(issues);

      const now = clock.now();
      // Um comando só: confere o evento, cria a medida ou troca o valor da que já existe (índice
      // único por evento e medida).
      const result = await db.run(
        `INSERT INTO ${TABLE} (${COLUMNS})
         SELECT ?, id, ?, ?, start_at, ?, ?, NULL FROM events
         WHERE id = ? AND deleted_at IS NULL AND module_type = 'health' AND kind = 'body_check'
         ON CONFLICT (event_id, metric) WHERE event_id IS NOT NULL AND deleted_at IS NULL
         DO UPDATE SET value = excluded.value, measured_at = excluded.measured_at,
           updated_at = excluded.updated_at`,
        [ids.newId<BodyMeasurementId>(), metric, value, now, now, eventId],
      );
      if (result.changes === 0) throw new ValidationError([{ field: 'eventId', rule: 'invalid' }]);
      const saved = await getLive(eventId, metric);
      if (saved === null) throw new Error('body measurement not found after save');
      return saved;
    },

    async clear(eventId, metric) {
      const now = clock.now();
      const result = await db.run(
        `UPDATE ${TABLE} SET deleted_at = ?, updated_at = ?
         WHERE event_id = ? AND metric = ? AND deleted_at IS NULL`,
        [now, now, eventId, metric],
      );
      return result.changes > 0;
    },

    async history(before, limit) {
      if (!Number.isSafeInteger(limit) || limit < 1) return new Map();
      // Data de cada medida = início do evento (acompanha se o evento mudar de dia). O SQL numera
      // as medidas de cada tipo da mais nova para a mais antiga e só devolve as `limit` primeiras:
      // o que sai do banco não cresce com o histórico.
      const rows = await db.getAll<{ metric: string; value: number; at: number }>(
        `SELECT metric, value, at FROM (
           SELECT m.metric, m.value, m.event_id, COALESCE(e.start_at, m.measured_at) AS at,
             row_number() OVER (
               PARTITION BY m.metric
               ORDER BY COALESCE(e.start_at, m.measured_at) DESC, m.event_id DESC
             ) AS position
           FROM ${TABLE} m LEFT JOIN events e ON e.id = m.event_id
           WHERE m.deleted_at IS NULL AND (m.event_id IS NULL OR e.deleted_at IS NULL)
             AND (m.event_id IS NULL OR m.event_id <> ?)
             AND (COALESCE(e.start_at, m.measured_at) < ?
               OR (COALESCE(e.start_at, m.measured_at) = ? AND m.event_id < ?))
         )
         WHERE position <= ?
         ORDER BY metric, position DESC`,
        [before.id, before.startAt, before.startAt, before.id, limit],
      );
      // Já vem da mais antiga para a mais nova dentro de cada medida.
      const found = new Map<BodyMetric, MeasurementPoint[]>();
      for (const row of rows) {
        if (!isBodyMetric(row.metric)) continue;
        const points = found.get(row.metric) ?? [];
        points.push({ value: row.value, at: row.at });
        found.set(row.metric, points);
      }
      return found;
    },
  };
}
