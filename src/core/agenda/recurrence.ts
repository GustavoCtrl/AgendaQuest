import type { ValidationIssue } from '../errors';
import type { EpochMs } from '../types/primitives';
import { addDays, DAYS_PER_WEEK, startOfDay } from './calendar';

/**
 * Regras de repetição prontas (Passo 9): Todo dia, Toda semana (dias escolhidos), A cada 2 semanas
 * e Mensal (mesmo dia do mês do início, a cada 1, 2, 3, 6 ou 12 meses; 29–31 caem no último dia
 * dos meses mais curtos).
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
  /**
   * Só em monthly, e só quando difere do dia do primeiro início: série continuada a partir de um
   * mês curto ("todo dia 31" que segue de 28 de fev. continua no dia 31). Ausente = dia do início.
   */
  readonly monthDay?: number;
  /** Só em monthly: de quantos em quantos meses (2…12). Ausente = todo mês. */
  readonly monthInterval?: number;
}

/** Intervalos de "Mensal" oferecidos no formulário (1 = todo mês). */
export const MONTH_INTERVAL_OPTIONS = [1, 2, 3, 6, 12] as const;
export const MAX_MONTH_INTERVAL = 12;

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
  if (rule.frequency === 'monthly') {
    // Mudou o dia do mês: "todo mês" passa a seguir o novo dia.
    if (rule.monthDay === undefined || sameMonthDay(previousStart, nextStart)) return rule;
    return withMonthInterval(
      { frequency: rule.frequency, weekdays: rule.weekdays, end: rule.end },
      rule.monthInterval,
    );
  }
  if (!usesWeekdays(rule.frequency)) return rule;
  const onlyPrevious = rule.weekdays.length === 1 && rule.weekdays[0] === weekdayOf(previousStart);
  return onlyPrevious ? { ...rule, weekdays: [weekdayOf(nextStart)] } : rule;
}

function sameMonthDay(a: EpochMs, b: EpochMs): boolean {
  return new Date(a).getDate() === new Date(b).getDate();
}

/** Regra mensal com o intervalo dado (1 ou ausente = todo mês, sem o campo). */
export function withMonthInterval(
  rule: RecurrenceRule,
  monthInterval: number | undefined,
): RecurrenceRule {
  const { monthInterval: _previous, ...rest } = rule;
  return monthInterval === undefined || monthInterval === 1 ? rest : { ...rest, monthInterval };
}

/** De quantos em quantos meses repete uma regra mensal (1 = todo mês). */
export function monthIntervalOf(rule: RecurrenceRule): number {
  return rule.monthInterval ?? 1;
}

/** Dia do mês de "Mensal": o guardado na regra ou o do primeiro início. */
export function monthDayOf(rule: RecurrenceRule, firstStartAt: EpochMs): number {
  return rule.monthDay ?? new Date(firstStartAt).getDate();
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
    case 'monthly': {
      const monthDay = rule.monthDay ?? day;
      const step = monthIntervalOf(rule);
      for (let offset = 0; ; offset += step) {
        // Dia 0 do mês seguinte = último dia deste mês.
        const lastDayOfMonth = new Date(year, month + offset + 1, 0).getDate();
        yield at(year, month + offset, Math.min(monthDay, lastDayOfMonth));
      }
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

/** Quantas repetições a regra gera com início antes de `instant`. */
export function countBefore(pattern: RecurrencePattern, instant: EpochMs): number {
  let count = 0;
  for (const start of occurrenceStarts(pattern)) {
    if (start >= instant) break;
    count += 1;
  }
  return count;
}

/**
 * Regra de "este e os próximos" a partir da repetição de início original `slot`: mesma frequência,
 * dias e fim por data; "N vezes" vira o que falta (contando esta); "todo mês" mantém o dia do mês
 * da série mesmo que esta repetição tenha caído num mês curto.
 */
export function ruleFromOccurrence(pattern: RecurrencePattern, slot: EpochMs): RecurrenceRule {
  const { rule, firstStartAt } = pattern;
  const end: RecurrenceEnd =
    rule.end.kind === 'count'
      ? { kind: 'count', count: Math.max(1, rule.end.count - countBefore(pattern, slot)) }
      : rule.end;
  const base: RecurrenceRule = { frequency: rule.frequency, weekdays: rule.weekdays, end };
  if (rule.frequency !== 'monthly') return base;
  const next = withMonthInterval(base, rule.monthInterval);
  const monthDay = monthDayOf(rule, firstStartAt);
  return monthDay === new Date(slot).getDate() ? next : { ...next, monthDay };
}

/** Mesma regra (dias em qualquer ordem; monthDay ausente = dia do início; intervalo 1 = ausente). */
export function sameRule(a: RecurrenceRule, b: RecurrenceRule): boolean {
  if (a.frequency !== b.frequency || a.monthDay !== b.monthDay) return false;
  if (monthIntervalOf(a) !== monthIntervalOf(b)) return false;
  const daysA = normalizeWeekdays(a.weekdays);
  const daysB = normalizeWeekdays(b.weekdays);
  if (daysA.length !== daysB.length || daysA.some((day, i) => day !== daysB[i])) return false;
  const endA = a.end;
  const endB = b.end;
  if (endA.kind === 'until') return endB.kind === 'until' && endA.lastDay === endB.lastDay;
  if (endA.kind === 'count') return endB.kind === 'count' && endA.count === endB.count;
  return endB.kind === 'never';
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
  const badMonthDay =
    rule.monthDay !== undefined &&
    (rule.frequency !== 'monthly' ||
      !Number.isInteger(rule.monthDay) ||
      rule.monthDay < 1 ||
      rule.monthDay > 31);
  const badMonthInterval =
    rule.monthInterval !== undefined &&
    (rule.frequency !== 'monthly' ||
      !Number.isInteger(rule.monthInterval) ||
      rule.monthInterval < 2 ||
      rule.monthInterval > MAX_MONTH_INTERVAL);
  if (!RECURRENCE_FREQUENCIES.includes(rule.frequency) || badMonthDay || badMonthInterval) {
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
