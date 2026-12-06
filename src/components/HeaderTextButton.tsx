import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, spacing } from './theme';

interface HeaderTextButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
}

/** Botão de texto no cabeçalho da tela ("Salvar", "Editar"). */
export function HeaderTextButton({ label, onPress, disabled = false }: HeaderTextButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={[styles.text, disabled && styles.disabledText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  text: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
  },
  disabledText: {
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.6,
  },
});
