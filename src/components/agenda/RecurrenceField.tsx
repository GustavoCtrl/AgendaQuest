import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { addDays, startOfDay } from '@/core/agenda/calendar';
import type {
  RecurrenceEnd,
  RecurrenceFrequency,
  RecurrenceRule,
  Weekday,
} from '@/core/agenda/recurrence';
import {
  defaultRule,
  MONTH_INTERVAL_OPTIONS,
  monthDayOf,
  monthIntervalOf,
  normalizeWeekdays,
  usesWeekdays,
  withMonthInterval,
} from '@/core/agenda/recurrence';
import type { EpochMs } from '@/core/types/primitives';

import { DateTimeField } from '../form/DateTimeField';
import { colors, radius, spacing } from '../theme';

type RepeatChoice = 'none' | RecurrenceFrequency;
type EndChoice = RecurrenceEnd['kind'];

const REPEAT_OPTIONS: readonly { readonly value: RepeatChoice; readonly label: string }[] = [
  { value: 'none', label: 'Não repete' },
  { value: 'daily', label: 'Todo dia' },
  { value: 'weekly', label: 'Toda semana' },
  { value: 'biweekly', label: 'A cada 2 semanas' },
  { value: 'monthly', label: 'Mensal' },
];

const END_OPTIONS: readonly { readonly value: EndChoice; readonly label: string }[] = [
  { value: 'never', label: 'Nunca' },
  { value: 'until', label: 'Em uma data' },
  { value: 'count', label: 'Depois de N vezes' },
];

/** "A cada (meses)" de Mensal: botões curtos, leitor de tela ouve "1 mês", "3 meses"... */
const MONTH_INTERVAL_CHIPS: readonly ChipOption<string>[] = MONTH_INTERVAL_OPTIONS.map(
  (months) => ({
    value: String(months),
    label: String(months),
    accessibilityLabel: months === 1 ? '1 mês' : `${months} meses`,
  }),
);

/** Domingo primeiro (padrão da agenda). */
const WEEKDAYS: readonly {
  readonly value: Weekday;
  readonly short: string;
  readonly name: string;
}[] = [
  { value: 0, short: 'D', name: 'domingo' },
  { value: 1, short: 'S', name: 'segunda' },
  { value: 2, short: 'T', name: 'terça' },
  { value: 3, short: 'Q', name: 'quarta' },
  { value: 4, short: 'Q', name: 'quinta' },
  { value: 5, short: 'S', name: 'sexta' },
  { value: 6, short: 'S', name: 'sábado' },
];

/** Fim sugerido ao escolher "Em uma data": 4 semanas depois do início. */
const DEFAULT_UNTIL_DAYS = 28;
const DEFAULT_COUNT = 10;

interface RecurrenceFieldProps {
  readonly value: RecurrenceRule | null;
  /** Início do evento: dia padrão da semana, dia do mês e fim sugerido. */
  readonly startAt: EpochMs;
  readonly onChange: (rule: RecurrenceRule | null) => void;
  /** Mensagens por campo (recurrenceWeekdays, recurrenceUntil, recurrenceCount). */
  readonly errors: Readonly<Record<string, string>>;
}

/** "Repetir" e "Termina" do formulário de evento (regras prontas do Passo 9). */
export function RecurrenceField({ value, startAt, onChange, errors }: RecurrenceFieldProps) {
  function chooseRepeat(choice: RepeatChoice) {
    if (choice === 'none') onChange(null);
    else if (value === null) onChange(defaultRule(choice, startAt));
    else if (choice !== value.frequency) {
      onChange({ ...defaultRule(choice, startAt), end: value.end });
    }
  }

  function chooseEnd(choice: EndChoice) {
    if (value === null || choice === value.end.kind) return;
    const end: RecurrenceEnd =
      choice === 'never'
        ? { kind: 'never' }
        : choice === 'until'
          ? { kind: 'until', lastDay: addDays(startOfDay(startAt), DEFAULT_UNTIL_DAYS) }
          : { kind: 'count', count: DEFAULT_COUNT };
    onChange({ ...value, end });
  }

  function toggleWeekday(weekday: Weekday) {
    if (value === null) return;
    const weekdays = value.weekdays.includes(weekday)
      ? value.weekdays.filter((day) => day !== weekday)
      : normalizeWeekdays([...value.weekdays, weekday]);
    onChange({ ...value, weekdays });
  }

  return (
    <View style={styles.container}>
      <View style={styles.field}>
        <Text style={styles.label}>Repetir</Text>
        <ChipRow
          options={REPEAT_OPTIONS}
          selected={value?.frequency ?? 'none'}
          onSelect={chooseRepeat}
          accessibilityLabel="Repetir"
        />
      </View>

      {value !== null && usesWeekdays(value.frequency) ? (
        <View style={styles.field}>
          <Text style={styles.label}>Dias da semana</Text>
          <View style={styles.weekdays} accessibilityRole="none">
            {WEEKDAYS.map((day) => {
              const selected = value.weekdays.includes(day.value);
              return (
                <Pressable
                  key={day.value}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={day.name}
                  onPress={() => toggleWeekday(day.value)}
                  style={({ pressed }) => [
                    styles.weekday,
                    selected && styles.selected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.chipText, selected && styles.selectedText]}>
                    {day.short}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FieldError message={errors.recurrenceWeekdays} />
        </View>
      ) : null}

      {value?.frequency === 'monthly' ? (
        <View style={styles.field}>
          <Text style={styles.label}>A cada (meses)</Text>
          <ChipRow
            options={MONTH_INTERVAL_CHIPS}
            selected={String(monthIntervalOf(value))}
            onSelect={(months) => onChange(withMonthInterval(value, Number(months)))}
            accessibilityLabel="Repetir a cada quantos meses"
          />
          <Text style={styles.hint}>
            {monthlyHint(monthDayOf(value, startAt), monthIntervalOf(value))}
          </Text>
        </View>
      ) : null}

      {value !== null ? (
        <View style={styles.field}>
          <Text style={styles.label}>Termina</Text>
          <ChipRow
            options={END_OPTIONS}
            selected={value.end.kind}
            onSelect={chooseEnd}
            accessibilityLabel="Termina"
          />
          {value.end.kind === 'until' ? (
            <DateTimeField
              label="Último dia"
              value={value.end.lastDay}
              onChange={(lastDay) =>
                onChange({ ...value, end: { kind: 'until', lastDay: startOfDay(lastDay) } })
              }
              error={errors.recurrenceUntil}
              dateOnly
            />
          ) : null}
          {value.end.kind === 'count' ? (
            <View style={styles.countRow}>
              <TextInput
                value={Number.isNaN(value.end.count) ? '' : String(value.end.count)}
                onChangeText={(text) => {
                  const digits = text.replace(/\D/g, '');
                  onChange({
                    ...value,
                    end: { kind: 'count', count: digits === '' ? Number.NaN : Number(digits) },
                  });
                }}
                keyboardType="number-pad"
                maxLength={3}
                accessibilityLabel="Quantas vezes"
                style={[
                  styles.countInput,
                  errors.recurrenceCount !== undefined && styles.inputError,
                ]}
              />
              <Text style={styles.countSuffix}>vezes</Text>
            </View>
          ) : null}
          {value.end.kind === 'count' ? <FieldError message={errors.recurrenceCount} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** "Todo dia 15", "Dia 15, a cada 3 meses"; dias 29–31 avisam como ficam os meses curtos. */
function monthlyHint(day: number, months: number): string {
  const base = months === 1 ? `Todo dia ${day}` : `Dia ${day}, a cada ${months} meses`;
  return day > 28 ? `${base} (nos meses mais curtos, no último dia do mês).` : `${base}.`;
}

interface ChipOption<T extends string> {
  readonly value: T;
  readonly label: string;
  /** Quando o texto do botão sozinho não diz o bastante ("3" → "3 meses"). */
  readonly accessibilityLabel?: string;
}

function ChipRow<T extends string>({
  options,
  selected,
  onSelect,
  accessibilityLabel,
}: {
  readonly options: readonly ChipOption<T>[];
  readonly selected: T;
  readonly onSelect: (value: T) => void;
  readonly accessibilityLabel: string;
}) {
  return (
    <View
      style={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.accessibilityLabel}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [
              styles.chip,
              isSelected && styles.selected,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.chipText, isSelected && styles.selectedText]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function FieldError({ message }: { readonly message: string | undefined }) {
  return message !== undefined ? (
    <Text style={styles.error} accessibilityLiveRegion="polite">
      {message}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  weekdays: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekday: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  selected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
  chipText: {
    fontSize: 14,
    color: colors.text,
  },
  selectedText: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  countInput: {
    width: 72,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  countSuffix: {
    fontSize: 16,
    color: colors.text,
  },
  inputError: {
    borderColor: colors.danger,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
});
