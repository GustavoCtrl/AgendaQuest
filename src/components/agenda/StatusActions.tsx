import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { StatusAction } from '@/core/agenda/statusActions';
import { STATUS_ACTION_TARGET, statusActions } from '@/core/agenda/statusActions';
import type { AgendaEvent } from '@/core/agenda/types';
import { useEventStatusService } from '@/core/agenda/useEventStatusService';
import type { XpChange } from '@/core/gamification/eventXp';

import { XpFeedback } from '../gamification/XpFeedback';
import { colors, radius, spacing } from '../theme';

const ACTION_LABEL: Readonly<Record<StatusAction, string>> = {
  complete: 'Concluir',
  skip: 'Pular',
  reopen: 'Reabrir',
};

interface StatusActionsProps {
  readonly event: AgendaEvent;
  /** Evento como ficou no banco (null = não existe mais). */
  readonly onEventChange: (event: AgendaEvent | null) => void;
  /**
   * Antes de gravar a ação (ex.: salvar o que ainda está sendo digitado). false = não grava (quem
   * recusou já avisou a pessoa).
   */
  readonly onBeforeAction?: (action: StatusAction) => Promise<boolean>;
}

/**
 * Concluir e Pular enquanto o evento está aberto; Reabrir depois (desfaz). Usado pelos painéis do
 * Modo Foco (Geral, Treino, Medidas). Concluir dá XP e Reabrir tira o que o evento deu, na mesma
 * transação da mudança de situação; o aviso "+N XP" aparece logo abaixo.
 */
export function StatusActions({ event, onEventChange, onBeforeAction }: StatusActionsProps) {
  const statusService = useEventStatusService();
  const [busy, setBusy] = useState(false);
  /** XP da última ação nesta tela ("+25 XP..."); null = nada a mostrar. */
  const [xp, setXp] = useState<XpChange | null>(null);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const busyRef = useRef(false);
  const actions = statusActions(event.status);

  async function run(action: StatusAction) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (onBeforeAction !== undefined && !(await onBeforeAction(action))) return;
      const change = await statusService.setStatus(event.id, STATUS_ACTION_TARGET[action]);
      setXp(change.xp);
      onEventChange(change.event);
    } catch {
      Alert.alert('Não foi possível salvar', 'A situação do evento não mudou. Tente novamente.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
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
      <XpFeedback change={xp} />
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
  container: {
    gap: spacing.md,
  },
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
