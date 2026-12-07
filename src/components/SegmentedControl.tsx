import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from './theme';

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

interface SegmentedControlProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /**
   * 'tab' troca a visão da tela (Dia/Semana); 'radio' escolhe um valor de formulário
   * (Geral/Treino). Muda só o que o leitor de tela anuncia.
   */
  readonly role?: 'tab' | 'radio';
  readonly accessibilityLabel?: string;
}

/** Botões lado a lado em que só um fica selecionado. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  role = 'tab',
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  return (
    <View
      style={styles.container}
      accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole={role}
            accessibilityState={role === 'tab' ? { selected } : { checked: selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    padding: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  segment: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.sm - 2,
  },
  segmentSelected: {
    backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  text: {
    fontSize: 14,
    color: colors.textMuted,
  },
  textSelected: {
    color: colors.text,
    fontWeight: '600',
  },
});
