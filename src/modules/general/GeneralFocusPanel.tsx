import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/components/theme';
import { useEventRepository } from '@/core/agenda/useEventRepository';
import type { FocusPanelProps } from '@/core/modules/types';

import type { GeneralAction } from './statusActions';
import { GENERAL_ACTION_STATUS, generalActions } from './statusActions';

const ACTION_LABEL: Readonly<Record<GeneralAction, string>> = {
  complete: 'Concluir',
  skip: 'Pular',
  reopen: 'Reabrir',
};

/**
 * Painel do módulo Geral no Modo Foco: Concluir e Pular enquanto o evento está aberto; Reabrir
 * depois (desfaz). Concluir ainda não dá XP: o personagem é da Fase 2.
 */
export function GeneralFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const events = useEventRepository();
  const [busy, setBusy] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const busyRef = useRef(false);
  const actions = generalActions(event.status);

  async function run(action: GeneralAction) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      onEventChange(await events.setStatus(event.id, GENERAL_ACTION_STATUS[action]));
    } catch {
      Alert.alert('Não foi possível salvar', 'A situação do evento não mudou. Tente novamente.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.row}>
      {actions.map((action, index) => (
        <ActionButton
          key={action}
          label={ACTION_LABEL[action]}
          primary={index === 0 && action !== 'reopen'}
          disabled={busy}
          onPress={() => void run(action)}
        />
      ))}
    </View>
  );
}

function ActionButton({
  label,
  primary,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly primary: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, primary ? styles.primaryLabel : styles.secondaryLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
  },
  primary: {
    backgroundColor: colors.primary,
  },
  secondary: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  dimmed: {
    opacity: 0.6,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
  primaryLabel: {
    color: colors.onPrimary,
  },
  secondaryLabel: {
    color: colors.text,
  },
});
