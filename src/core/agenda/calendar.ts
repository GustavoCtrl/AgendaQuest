import type { EpochMs } from '../types/primitives';
import type { AgendaEvent, TimeWindow } from './types';

/**
 * Datas de calendário no fuso do aparelho. Regra de ouro: dias se somam pelo CALENDÁRIO
 * (new Date(a, m, d + n)), nunca com `+ 24h`. Em fusos com horário de verão um dia tem 23 ou 25 h,
 * e no Brasil (até 2019) a mudança era à meia-noite: nesse dia a meia-noite não existe e o dia
 * começa às 01:00. O construtor local do Date já resolve os dois casos.
 */

/** 0 = domingo, 1 = segunda (mesmo valor de `agenda.weekStartsOn`). */
export type WeekStart = 0 | 1;

export const DAYS_PER_WEEK = 7;

/** Primeiro instante do dia civil local que contém `instant`. */
export function startOfDay(instant: EpochMs): EpochMs {
  const date = new Date(instant);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Início do dia civil `days` dias depois (ou antes, se negativo) do dia de `instant`. */
export function addDays(instant: EpochMs, days: number): EpochMs {
  const date = new Date(instant);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

/** Início da semana (domingo ou segunda) que contém `instant`. */
export function startOfWeek(instant: EpochMs, weekStartsOn: WeekStart): EpochMs {
  const weekday = new Date(instant).getDay(); // 0 = domingo
  const offset = (weekday - weekStartsOn + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  return addDays(instant, -offset);
}

/** Dia civil inteiro: [00:00, 00:00 do dia seguinte). */
export function dayWindow(instant: EpochMs): TimeWindow {
  return { start: startOfDay(instant), end: addDays(instant, 1) };
}

/** Semana civil inteira: [início da semana, início da semana seguinte). */
export function weekWindow(instant: EpochMs, weekStartsOn: WeekStart): TimeWindow {
  const start = startOfWeek(instant, weekStartsOn);
  return { start, end: addDays(start, DAYS_PER_WEEK) };
}

/** Início de cada um dos 7 dias da semana que contém `instant`. */
export function weekDays(instant: EpochMs, weekStartsOn: WeekStart): EpochMs[] {
  const start = startOfWeek(instant, weekStartsOn);
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) => addDays(start, index));
}

export function isSameDay(a: EpochMs, b: EpochMs): boolean {
  return startOfDay(a) === startOfDay(b);
}

/** Um evento como aparece dentro de um dia da agenda. */
export interface DayEntry {
  readonly event: AgendaEvent;
  /** Começou num dia anterior ("continua"). */
  readonly continuesFromPreviousDay: boolean;
  /** Termina num dia seguinte. */
  readonly continuesToNextDay: boolean;
}

export interface AgendaDay {
  readonly dayStart: EpochMs;
  readonly entries: readonly DayEntry[];
}

/**
 * Distribui os eventos pelos dias. Um evento de vários dias aparece em cada dia que toca.
 * `events` deve vir ordenado por início (como listInWindow devolve): a ordem se mantém em cada dia,
 * então os que "continuam" de ontem, por terem começado antes, ficam no topo.
 */
export function groupEventsByDay(
  events: readonly AgendaEvent[],
  dayStarts: readonly EpochMs[],
): AgendaDay[] {
  return dayStarts.map((dayStart) => {
    const dayEnd = addDays(dayStart, 1);
    const entries: DayEntry[] = [];
    for (const event of events) {
      if (event.startAt < dayEnd && event.endAt > dayStart) {
        entries.push({
          event,
          continuesFromPreviousDay: event.startAt < dayStart,
          continuesToNextDay: event.endAt > dayEnd,
        });
      }
    }
    return { dayStart, entries };
  });
}
