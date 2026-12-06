import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { AgendaEventState } from '@/core/agenda/useAgendaEvent';

import { colors, radius, spacing } from '../theme';

interface EventLoadStatusProps {
  readonly state: Exclude<AgendaEventState, { readonly status: 'ready' }>;
  readonly onRetry: () => void;
}

/** O que aparece no lugar do evento enquanto ele carrega, se falhar ou se ele não existir. */
export function EventLoadStatus({ state, onRetry }: EventLoadStatusProps) {
  return (
    <View style={styles.centered}>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : state.status === 'error' ? (
        <>
          <Text style={styles.message}>Não foi possível abrir o evento.</Text>
          <OutlineButton label="Tentar novamente" onPress={onRetry} />
        </>
      ) : (
        <>
          <Text style={styles.message}>Este evento não existe mais.</Text>
          <OutlineButton label="Voltar" onPress={leave} />
        </>
      )}
    </View>
  );
}

/** Aberto por link direto não há tela anterior: vai para a agenda. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function OutlineButton({
  label,
  onPress,
}: {
  readonly label: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}
    >
      <Text style={styles.outlineText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  message: {
    fontSize: 15,
    textAlign: 'center',
    color: colors.textMuted,
  },
  outlineButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  outlineText: {
    fontSize: 14,
    color: colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
});
