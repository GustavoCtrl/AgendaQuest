import type { EpochMs } from '../types/primitives';
import { formatShortDate } from './format';
import type { RecurrenceRule, Weekday } from './recurrence';
import { monthDayOf, monthIntervalOf, normalizeWeekdays } from './recurrence';

const WEEKDAY_NAMES: Readonly<Record<Weekday, string>> = {
  0: 'domingo',
  1: 'segunda',
  2: 'terça',
  3: 'quarta',
  4: 'quinta',
  5: 'sexta',
  6: 'sábado',
};

/** "segunda", "segunda e quarta", "segunda, quarta e sexta"; seg. a sex. vira "segunda a sexta". */
export function weekdaysText(weekdays: readonly Weekday[]): string {
  const days = normalizeWeekdays(weekdays);
  if (days.length === 7) return 'todos os dias';
  if (days.join() === '1,2,3,4,5') return 'segunda a sexta';
  const names = days.map((day) => WEEKDAY_NAMES[day]);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
}

/**
 * Frequência em uma frase: "Toda semana: segunda e quarta", "Todo mês, no dia 7",
 * "A cada 3 meses, no dia 7".
 */
function frequencyText(rule: RecurrenceRule, firstStartAt: EpochMs): string {
  switch (rule.frequency) {
    case 'daily':
      return 'Todo dia';
    case 'weekly':
      return `Toda semana: ${weekdaysText(rule.weekdays)}`;
    case 'biweekly':
      return `A cada 2 semanas: ${weekdaysText(rule.weekdays)}`;
    case 'monthly': {
      const day = monthDayOf(rule, firstStartAt);
      const interval = monthIntervalOf(rule);
      const every = interval === 1 ? 'Todo mês' : `A cada ${interval} meses`;
      return day >= 29
        ? `${every}, no dia ${day} (ou no último dia do mês)`
        : `${every}, no dia ${day}`;
    }
  }
}

/**
 * Regra como aparece no Modo Foco: "Toda semana: segunda e quarta · até 31 de jan.",
 * "Todo dia · 10 vezes".
 */
export function describeRecurrence(
  rule: RecurrenceRule,
  firstStartAt: EpochMs,
  now: EpochMs,
): string {
  const base = frequencyText(rule, firstStartAt);
  const { end } = rule;
  if (end.kind === 'until') return `${base} · até ${formatShortDate(end.lastDay, now)}`;
  if (end.kind === 'count') return `${base} · ${end.count} ${end.count === 1 ? 'vez' : 'vezes'}`;
  return base;
}
