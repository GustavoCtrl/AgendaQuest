import type { Brand } from '../types/brand';
import type { EpochMs, SoftDeletable, Timestamps } from '../types/primitives';

export type EventId = Brand<string, 'EventId'>;
export type EventSeriesId = Brand<string, 'EventSeriesId'>;

/**
 * Manifesto módulo → tipos de evento (kind). É o único ponto a editar ao adicionar um módulo.
 * O banco não tem CHECK em module_type/kind: a validação acontece aqui, então um módulo novo
 * não exige reconstruir a tabela `events`.
 */
export const MODULE_EVENT_KINDS = {
  general: ['generic'],
  health: ['workout', 'body_check'],
  study: ['study_block', 'review', 'interleaving'],
} as const satisfies Record<string, readonly [string, ...string[]]>;

export type ModuleType = keyof typeof MODULE_EVENT_KINDS;
export type EventKindOf<M extends ModuleType> = (typeof MODULE_EVENT_KINDS)[M][number];
export type EventKind = EventKindOf<ModuleType>;

/** União discriminada: `{ moduleType: 'health', kind: 'review' }` não compila. */
export type ModuleKind = {
  [M in ModuleType]: { readonly moduleType: M; readonly kind: EventKindOf<M> };
}[ModuleType];

/** Valida o par vindo do banco (sem CHECK lá). Retorna null para combinações desconhecidas. */
export function parseModuleKind(moduleType: string, kind: string): ModuleKind | null {
  if (!Object.prototype.hasOwnProperty.call(MODULE_EVENT_KINDS, moduleType)) return null;
  const kinds: readonly string[] = MODULE_EVENT_KINDS[moduleType as ModuleType];
  return kinds.includes(kind) ? ({ moduleType, kind } as ModuleKind) : null;
}

export const EVENT_STATUSES = ['scheduled', 'in_progress', 'completed', 'skipped'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** Espelha o CHECK ((status = 'completed') = (completed_at IS NOT NULL)). */
export type EventCompletion =
  | { readonly status: Exclude<EventStatus, 'completed'>; readonly completedAt: null }
  | { readonly status: 'completed'; readonly completedAt: EpochMs };

/**
 * Duração máxima de um evento. DEVE coincidir com o CHECK de `events` na migration 0001.
 * Com esse teto, a consulta por janela usa apenas o índice de start_at:
 *   start_at >= window.start - MAX_EVENT_SPAN_MS AND start_at < window.end AND end_at > window.start
 */
export const MAX_EVENT_SPAN_MS = 7 * 24 * 60 * 60 * 1000;

interface AgendaEventFields extends Timestamps, SoftDeletable {
  readonly id: EventId;
  readonly title: string;
  readonly notes: string | null;
  readonly startAt: EpochMs;
  readonly endAt: EpochMs;
  /** Dado de demonstração do onboarding, removível com um toque. */
  readonly isDemo: boolean;
}

/** Repetição de uma série (evento recorrente). */
export interface EventOccurrence {
  readonly seriesId: EventSeriesId;
  /** Início original da repetição (identidade na série, mesmo se o evento for movido). */
  readonly occurrenceStart: EpochMs;
  /** Alterada sozinha ("Só este"): mudanças na série não a tocam. */
  readonly exception: boolean;
}

/** Fora de série: null. */
interface EventSeriesLink {
  readonly occurrence: EventOccurrence | null;
}

export type AgendaEvent = AgendaEventFields & EventSeriesLink & ModuleKind & EventCompletion;

/** Intervalo semiaberto [start, end) carregado pela agenda. */
export interface TimeWindow {
  readonly start: EpochMs;
  readonly end: EpochMs;
}
