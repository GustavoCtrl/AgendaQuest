import type { EpochMs } from '../types/primitives';
import { addDays, DAYS_PER_WEEK, isSameDay, startOfDay } from './calendar';

/**
 * Textos de data/hora em pt-BR, sempre 24 h (padrão brasileiro). Usa Intl (suportado pelo Hermes).
 * Os formatadores são criados uma vez: construir Intl.DateTimeFormat a cada render é caro.
 */
const LOCALE = 'pt-BR';

const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
/** "seg., 7 de dez." */
const dayTitleFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
/** "segunda-feira, 7 de dezembro" */
const dayLongFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const dayMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const dayFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric' });
const monthYearFormat = new Intl.DateTimeFormat(LOCALE, { month: 'short', year: 'numeric' });
const fullDateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "09:05" */
export function formatTime(instant: EpochMs): string {
  return timeFormat.format(instant);
}

/** "09:00–10:30" */
export function formatTimeRange(start: EpochMs, end: EpochMs): string {
  return `${formatTime(start)}–${formatTime(end)}`;
}

/** "seg., 7 de dez." (títulos curtos: cabeçalho de dia, seções da semana) */
export function formatDayTitle(dayStart: EpochMs): string {
  return dayTitleFormat.format(dayStart);
}

/** "segunda-feira, 7 de dezembro" (leitores de tela e títulos longos) */
export function formatDayLong(dayStart: EpochMs): string {
  return dayLongFormat.format(dayStart);
}

/** "2 de dez." no ano de `now`; "2 de dez. de 2025" em outro ano. */
export function formatShortDate(instant: EpochMs, now: EpochMs): string {
  return new Date(instant).getFullYear() === new Date(now).getFullYear()
    ? dayMonthFormat.format(instant)
    : fullDateFormat.format(instant);
}

/** Data e horário de um evento em duas linhas (Modo Foco). */
export interface EventSpanText {
  readonly main: string;
  readonly detail: string;
}

/**
 * - mesmo dia: "segunda-feira, 7 de dezembro" / "09:00–10:30"
 * - terminar à meia-noite seguinte conta como mesmo dia: "23:00–00:00"
 * - atravessa dias: "seg., 7 de dez., 22:00" / "até ter., 8 de dez., 06:00"
 */
export function formatEventSpan(start: EpochMs, end: EpochMs): EventSpanText {
  const endsAtNextMidnight = end === startOfDay(end) && isSameDay(start, (end - 1) as EpochMs);
  if (isSameDay(start, end) || endsAtNextMidnight) {
    return { main: formatDayLong(start), detail: formatTimeRange(start, end) };
  }
  return {
    main: `${formatDayTitle(start)}, ${formatTime(start)}`,
    detail: `até ${formatDayTitle(end)}, ${formatTime(end)}`,
  };
}

/**
 * Intervalo da semana, sem repetir o que é igual:
 * - mesmo mês:  "6–12 de dez. de 2026"
 * - meses diferentes: "29 de nov. – 5 de dez. de 2026"
 * - anos diferentes:  "28 de dez. de 2026 – 3 de jan. de 2027"
 */
export function formatWeekRange(weekStart: EpochMs): string {
  const lastDay = addDays(weekStart, DAYS_PER_WEEK - 1);
  const first = new Date(weekStart);
  const last = new Date(lastDay);

  if (first.getFullYear() !== last.getFullYear()) {
    return `${fullDateFormat.format(weekStart)} – ${fullDateFormat.format(lastDay)}`;
  }
  if (first.getMonth() !== last.getMonth()) {
    return `${dayMonthFormat.format(weekStart)} – ${fullDateFormat.format(lastDay)}`;
  }
  return `${dayFormat.format(weekStart)}–${dayFormat.format(lastDay)} de ${monthYearFormat.format(lastDay)}`;
}
