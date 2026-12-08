import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '../theme';

interface DateTimeFieldLayoutProps {
  readonly label: string;
  readonly dateText: string;
  /** undefined = só data (sem o botão de hora). */
  readonly timeText?: string;
  readonly error?: string;
  /** Sem handler o botão fica desabilitado (plataformas sem seletor nativo ainda). */
  readonly onPressDate?: () => void;
  readonly onPressTime?: () => void;
}

/** Visual compartilhado entre as versões do campo de data/hora. */
export function DateTimeFieldLayout({
  label,
  dateText,
  timeText,
  error,
  onPressDate,
  onPressTime,
}: DateTimeFieldLayoutProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: data, ${dateText}`}
          disabled={!onPressDate}
          onPress={onPressDate}
          style={({ pressed }) => [styles.button, styles.dateButton, pressed && styles.pressed]}
        >
          <Text style={styles.value}>{dateText}</Text>
        </Pressable>
        {timeText !== undefined ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: hora, ${timeText}`}
            disabled={!onPressTime}
            onPress={onPressTime}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.value}>{timeText}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  button: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  dateButton: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  value: {
    fontSize: 16,
    color: colors.text,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
});
