import type { ValidationIssue } from '../errors';
import type { EpochMs } from '../types/primitives';
import { addDays, DAYS_PER_WEEK, startOfDay } from './calendar';

/**
 * Regras de repetição prontas (Passo 9): Todo dia, Toda semana (dias escolhidos), A cada 2 semanas
 * e Todo mês (mesmo dia do mês do início; 29–31 caem no último dia dos meses mais curtos).
 */
export const RECURRENCE_FREQUENCIES = ['daily', 'weekly', 'biweekly', 'monthly'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** 0 = domingo … 6 = sábado (Date.getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type RecurrenceEnd =
  | { readonly kind: 'never' }
  /** Início do último dia (local) em que ainda pode haver repetição. */
  | { readonly kind: 'until'; readonly lastDay: EpochMs }
  | { readonly kind: 'count'; readonly count: number };

export interface RecurrenceRule {
  readonly frequency: RecurrenceFrequency;
  /** Dias da semana de weekly/biweekly, em ordem e sem repetição; vazio nas outras frequências. */
  readonly weekdays: readonly Weekday[];
  readonly end: RecurrenceEnd;
}

/** Teto de "Depois de N vezes": evita criar milhares de eventos por engano. */
export const MAX_OCCURRENCE_COUNT = 500;

export function usesWeekdays(frequency: RecurrenceFrequency): boolean {
  return frequency === 'weekly' || frequency === 'biweekly';
}

/** Dia da semana local de um instante. */
export function weekdayOf(instant: EpochMs): Weekday {
  return new Date(instant).getDay() as Weekday;
}

/** Dias em ordem, sem repetição. */
export function normalizeWeekdays(days: readonly Weekday[]): Weekday[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

/** Regra recém-escolhida no formulário: semanais começam no dia da semana do início. */
export function defaultRule(frequency: RecurrenceFrequency, firstStartAt: EpochMs): RecurrenceRule {
  return {
    frequency,
    weekdays: usesWeekdays(frequency) ? [weekdayOf(firstStartAt)] : [],
    end: { kind: 'never' },
  };
}

/**
 * Início do evento mudou no formulário. Se os dias da semana ainda são só o dia do início antigo
 * (o padrão), acompanham o novo início; dias escolhidos à mão ficam como estão.
 */
export function followStart(
  rule: RecurrenceRule,
  previousStart: EpochMs,
  nextStart: EpochMs,
): RecurrenceRule {
  if (!usesWeekdays(rule.frequency)) return rule;
  const onlyPrevious = rule.weekdays.length === 1 && rule.weekdays[0] === weekdayOf(previousStart);
  return onlyPrevious ? { ...rule, weekdays: [weekdayOf(nextStart)] } : rule;
}

/** Série como o gerador precisa: primeiro início (com a hora local) e regra. */
export interface RecurrencePattern {
  readonly firstStartAt: EpochMs;
  readonly rule: RecurrenceRule;
}

/**
 * Inícios das repetições em ordem, sem fim (até a regra acabar). Cada um mantém a HORA LOCAL do
 * primeiro início: "toda segunda às 7h" continua às 7h depois de mudar o horário de verão. Os dias
 * são somados pelo calendário (new Date(a, m, d + n)), nunca com + 24 h.
 *
 * Semanal: semanas contadas a partir da semana (domingo a sábado) do primeiro início; dias da
 * primeira semana anteriores ao início não contam. O dia do início só repete se estiver na regra.
 */
function* rawStarts({ firstStartAt, rule }: RecurrencePattern): Generator<EpochMs> {
  const first = new Date(firstStartAt);
  const year = first.getFullYear();
  const month = first.getMonth();
  const day = first.getDate();
  const at = (y: number, m: number, d: number) =>
    new Date(
      y,
      m,
      d,
      first.getHours(),
      first.getMinutes(),
      first.getSeconds(),
      first.getMilliseconds(),
    ).getTime();

  switch (rule.frequency) {
    case 'daily':
      for (let offset = 0; ; offset += 1) yield at(year, month, day + offset);
    case 'weekly':
    case 'biweekly': {
      const step = rule.frequency === 'weekly' ? 1 : 2;
      const weekdays = normalizeWeekdays(rule.weekdays);
      if (weekdays.length === 0) return;
      const weekStart = day - first.getDay(); // domingo da primeira semana (pode ser < 1)
      for (let week = 0; ; week += step) {
        for (const weekday of weekdays) {
          const offset = weekStart + week * DAYS_PER_WEEK + weekday;
          if (offset >= day) yield at(year, month, offset);
        }
      }
    }
    case 'monthly':
      for (let offset = 0; ; offset += 1) {
        // Dia 0 do mês seguinte = último dia deste mês.
        const lastDayOfMonth = new Date(year, month + offset + 1, 0).getDate();
        yield at(year, month + offset, Math.min(day, lastDayOfMonth));
      }
  }
}

/** Inícios das repetições, já com o fim da regra (data ou quantidade) aplicado. */
export function* occurrenceStarts(pattern: RecurrencePattern): Generator<EpochMs> {
  const { end } = pattern.rule;
  let emitted = 0;
  for (const start of rawStarts(pattern)) {
    if (end.kind === 'count' && emitted >= end.count) return;
    if (end.kind === 'until' && startOfDay(start) > end.lastDay) return;
    emitted += 1;
    yield start;
  }
}

/** Repetições com início em [from, until), em ordem. */
export function occurrencesBetween(
  pattern: RecurrencePattern,
  from: EpochMs,
  until: EpochMs,
): EpochMs[] {
  const result: EpochMs[] = [];
  for (const start of occurrenceStarts(pattern)) {
    if (start >= until) break;
    if (start >= from) result.push(start);
  }
  return result;
}

/** Primeira repetição; null = a regra não gera nenhuma (ex.: termina antes do primeiro dia). */
export function firstOccurrence(pattern: RecurrencePattern): EpochMs | null {
  for (const start of occurrenceStarts(pattern)) return start;
  return null;
}

/**
 * Regras (estáveis, para a tela traduzir):
 * - recurrenceWeekdays / required → semanal sem nenhum dia marcado
 * - recurrenceCount / invalid      → N vezes fora de 1…MAX_OCCURRENCE_COUNT
 * - recurrenceUntil / before_start → último dia antes do início
 * - recurrenceUntil / no_occurrence → nenhuma repetição cai até o último dia
 */
export function recurrenceIssues(rule: RecurrenceRule, firstStartAt: EpochMs): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!RECURRENCE_FREQUENCIES.includes(rule.frequency)) {
    return [{ field: 'recurrence', rule: 'invalid' }];
  }
  if (usesWeekdays(rule.frequency) && rule.weekdays.length === 0) {
    issues.push({ field: 'recurrenceWeekdays', rule: 'required' });
  }
  const { end } = rule;
  if (end.kind === 'count') {
    if (!Number.isInteger(end.count) || end.count < 1 || end.count > MAX_OCCURRENCE_COUNT) {
      issues.push({ field: 'recurrenceCount', rule: 'invalid' });
    }
  }
  if (end.kind === 'until') {
    if (end.lastDay < startOfDay(firstStartAt)) {
      issues.push({ field: 'recurrenceUntil', rule: 'before_start' });
    } else if (issues.length === 0 && firstOccurrence({ firstStartAt, rule }) === null) {
      issues.push({ field: 'recurrenceUntil', rule: 'no_occurrence' });
    }
  }
  return issues;
}

/** Dias da semana ↔ bits do banco (bit 0 = domingo). */
export function weekdaysToMask(weekdays: readonly Weekday[]): number {
  return weekdays.reduce<number>((mask, weekday) => mask | (1 << weekday), 0);
}

export function maskToWeekdays(mask: number): Weekday[] {
  const days: Weekday[] = [];
  for (let weekday = 0; weekday < DAYS_PER_WEEK; weekday += 1) {
    if ((mask & (1 << weekday)) !== 0) days.push(weekday as Weekday);
  }
  return days;
}

/** Quantos dias à frente de hoje as repetições já existem como eventos. */
export const MATERIALIZE_AHEAD_DAYS = 8 * DAYS_PER_WEEK;

/**
 * Até onde criar repetições: 8 semanas depois de hoje (dia inteiro), ou depois do primeiro início
 * se a série começa mais tarde, ou o fim da janela que a agenda está mostrando.
 */
export function materializeHorizon(
  now: EpochMs,
  options: { readonly firstStartAt?: EpochMs; readonly windowEnd?: EpochMs } = {},
): EpochMs {
  const base = Math.max(now, options.firstStartAt ?? now);
  return Math.max(addDays(base, MATERIALIZE_AHEAD_DAYS + 1), options.windowEnd ?? 0);
}
