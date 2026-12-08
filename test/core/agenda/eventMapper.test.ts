import type { EventRow } from '@/core/agenda/eventMapper';
import { EVENT_COLUMN_NAMES, eventToRow, rowToEvent } from '@/core/agenda/eventMapper';
import type { AgendaEvent, EventId, EventSeriesId } from '@/core/agenda/types';
import { DataIntegrityError, isAppError } from '@/core/errors';

import { openMigratedTestDatabase } from '../../support/nodeSqlite';

const T = 1_765_000_000_000;
const HOUR = 3_600_000;

function validRow(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'evt-1',
    module_type: 'study',
    kind: 'review',
    title: 'Revisar limites',
    notes: null,
    start_at: T,
    end_at: T + HOUR,
    status: 'scheduled',
    completed_at: null,
    is_demo: 0,
    created_at: T - HOUR,
    updated_at: T - HOUR,
    deleted_at: null,
    series_id: null,
    occurrence_start: null,
    series_exception: 0,
    ...overrides,
  };
}

describe('eventMapper', () => {
  it('EVENT_COLUMN_NAMES corresponde exatamente às colunas de events no schema', async () => {
    const { db, close } = await openMigratedTestDatabase();
    try {
      const columns = await db.getAll<{ name: string }>('PRAGMA table_info(events)');
      expect([...EVENT_COLUMN_NAMES].sort()).toEqual(columns.map((c) => c.name).sort());
    } finally {
      close();
    }
  });

  it('converte linha → evento (snake_case → camelCase, 0/1 → boolean)', () => {
    expect(rowToEvent(validRow({ is_demo: 1, notes: 'cap. 3' }))).toEqual({
      id: 'evt-1',
      moduleType: 'study',
      kind: 'review',
      title: 'Revisar limites',
      notes: 'cap. 3',
      startAt: T,
      endAt: T + HOUR,
      status: 'scheduled',
      completedAt: null,
      isDemo: true,
      occurrence: null,
      createdAt: T - HOUR,
      updatedAt: T - HOUR,
      deletedAt: null,
    });
  });

  it('ida e volta evento → linha → evento preserva tudo (inclusive concluído e excluído)', () => {
    const event: AgendaEvent = {
      id: 'evt-2' as EventId,
      moduleType: 'health',
      kind: 'workout',
      title: 'Treino A',
      notes: null,
      startAt: T,
      endAt: T + HOUR,
      status: 'completed',
      completedAt: T + HOUR,
      isDemo: false,
      occurrence: { seriesId: 'ser-1' as EventSeriesId, occurrenceStart: T, exception: true },
      createdAt: T,
      updatedAt: T + HOUR,
      deletedAt: T + 2 * HOUR,
    };
    expect(rowToEvent(eventToRow(event))).toEqual(event);
  });

  it.each<[string, Partial<EventRow>]>([
    ['módulo desconhecido', { module_type: 'finance', kind: 'generic' }],
    ['kind de outro módulo', { module_type: 'health', kind: 'review' }],
    ['status desconhecido', { status: 'cancelled' }],
    ['concluído sem completed_at', { status: 'completed', completed_at: null }],
    ['agendado com completed_at', { status: 'scheduled', completed_at: T }],
    ['is_demo fora de 0/1', { is_demo: 2 }],
    ['série sem occurrence_start', { series_id: 'ser-1' }],
    ['occurrence_start sem série', { occurrence_start: T }],
    ['exceção sem série', { series_exception: 1 }],
    [
      'series_exception fora de 0/1',
      { series_id: 'ser-1', occurrence_start: T, series_exception: 2 },
    ],
  ])('%s → DataIntegrityError', (_label, overrides) => {
    let caught: unknown;
    try {
      rowToEvent(validRow(overrides));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DataIntegrityError);
    if (!isAppError(caught, 'data_integrity')) throw new Error('esperava data_integrity');
    expect(caught.table).toBe('events');
    expect(caught.rowId).toBe('evt-1');
  });
});
