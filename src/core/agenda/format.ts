import type { EpochMs } from '../types/primitives';
import { addDays, DAYS_PER_WEEK } from './calendar';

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
