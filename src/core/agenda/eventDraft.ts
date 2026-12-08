import { isUuidV7 } from '../ids/uuidv7';
import type { EpochMs } from '../types/primitives';
import { isSameDay, startOfDay } from './calendar';
import type { EventPatch, NewEventInput } from './eventRepository';
import type { EventFieldsToValidate } from './eventValidation';
import type { RecurrenceRule } from './recurrence';
import { followStart } from './recurrence';
import type { AgendaEvent, EventId, ModuleKind } from './types';

/** Estado do formulário de evento (texto livre; a validação acontece em validateEventFields). */
export interface EventDraft {
  readonly title: string;
  readonly notes: string;
  readonly startAt: EpochMs;
  readonly endAt: EpochMs;
  /** Repetição (na edição de uma repetição, a regra a partir dela); null = não repete. */
  readonly recurrence: RecurrenceRule | null;
}

export const DEFAULT_EVENT_DURATION_MS = 60 * 60 * 1000;
/** Horário sugerido para um dia que não é hoje. */
const DEFAULT_START_HOUR = 9;
/** Último início sugerido no próprio dia (o evento padrão de 1 h ainda termina nele). */
const LATEST_SUGGESTED_HOUR = 23;

/**
 * Rascunho inicial para criar um evento em `day`:
 * - hoje → próxima hora cheia (14:20 → 15:00), sem passar das 23:00 para não cair em outro dia;
 * - outro dia → 09:00.
 */
export function createInitialDraft(day: EpochMs, now: EpochMs): EventDraft {
  const dayStart = startOfDay(day);
  const base = new Date(dayStart);
  let hour = DEFAULT_START_HOUR;
  if (isSameDay(dayStart, now)) {
    hour = Math.min(new Date(now).getHours() + 1, LATEST_SUGGESTED_HOUR);
  }
  const startAt = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour).getTime();
  return {
    title: '',
    notes: '',
    startAt,
    endAt: startAt + DEFAULT_EVENT_DURATION_MS,
    recurrence: null,
  };
}

/**
 * Mudar o início leva o fim junto, mantendo a duração (comportamento comum de agendas). O dia da
 * semana padrão da repetição semanal acompanha o novo início.
 */
export function changeDraftStart(draft: EventDraft, startAt: EpochMs): EventDraft {
  return {
    ...draft,
    startAt,
    endAt: startAt + (draft.endAt - draft.startAt),
    recurrence:
      draft.recurrence === null ? null : followStart(draft.recurrence, draft.startAt, startAt),
  };
}

/** Mudar o fim não mexe no início; fim inválido aparece como erro de validação. */
export function changeDraftEnd(draft: EventDraft, endAt: EpochMs): EventDraft {
  return { ...draft, endAt };
}

/**
 * Rascunho com os valores atuais de um evento salvo (formulário de edição). `recurrence` = regra
 * da série a partir desta repetição (ruleFromOccurrence); null = evento avulso.
 */
export function draftFromEvent(
  event: AgendaEvent,
  recurrence: RecurrenceRule | null = null,
): EventDraft {
  return {
    title: event.title,
    notes: event.notes ?? '',
    startAt: event.startAt,
    endAt: event.endAt,
    recurrence,
  };
}

/** Título, notas e horários iguais (como seriam gravados: sem espaços nas pontas). */
export function sameEventFields(a: EventDraft, b: EventDraft): boolean {
  return (
    a.title.trim() === b.title.trim() &&
    a.notes.trim() === b.notes.trim() &&
    a.startAt === b.startAt &&
    a.endAt === b.endAt
  );
}

/**
 * Patch com todos os campos do formulário. O repositório só grava as colunas que realmente
 * mudaram e transforma notas vazias em null.
 */
export function draftToPatch(draft: EventDraft): EventPatch {
  return { title: draft.title, notes: draft.notes, startAt: draft.startAt, endAt: draft.endAt };
}

/** Campos para validateEventFields: o módulo e o tipo vêm do evento (não mudam na edição). */
export function draftFieldsToValidate(
  draft: EventDraft,
  moduleKind: ModuleKind,
): EventFieldsToValidate {
  return {
    moduleType: moduleKind.moduleType,
    kind: moduleKind.kind,
    title: draft.title,
    startAt: draft.startAt,
    endAt: draft.endAt,
  };
}

/** Evento novo com o módulo e o tipo escolhidos no formulário. */
export function draftToNewEvent(draft: EventDraft, moduleKind: ModuleKind): NewEventInput {
  return {
    ...moduleKind,
    title: draft.title,
    notes: draft.notes,
    startAt: draft.startAt,
    endAt: draft.endAt,
  };
}

/** Dia vindo de parâmetro de rota (texto); inválido ou ausente → hoje. */
export function parseDayParam(value: string | string[] | undefined, now: EpochMs): EpochMs {
  const raw = Array.isArray(value) ? value[0] : value;
  // Number('') e Number('  ') dão 0: texto vazio conta como ausente.
  const parsed = raw === undefined || raw.trim() === '' ? Number.NaN : Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? startOfDay(parsed) : startOfDay(now);
}

/** ID de evento vindo de parâmetro de rota; qualquer coisa que não seja um UUIDv7 → null. */
export function parseEventIdParam(value: string | string[] | undefined): EventId | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw !== undefined && isUuidV7(raw) ? (raw as EventId) : null;
}
