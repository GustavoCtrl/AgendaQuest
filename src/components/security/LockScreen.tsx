import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Authenticator, UnlockResult } from '@/core/security/appLock';
import { unlockApp } from '@/core/security/appLock';

import { colors, radius, spacing } from '../theme';
import { authFailureMessage } from './appLockMessages';

interface LockScreenProps {
  readonly authenticator: Authenticator;
  readonly onUnlock: (
    result: Extract<UnlockResult, { kind: 'unlocked' | 'device_lock_removed' }>,
  ) => void;
}

/**
 * Tela de bloqueio. Abre o pedido do sistema sozinha ao aparecer; se a pessoa cancelar, fica o
 * botão "Desbloquear". Não mostra nada da agenda.
 */
export function LockScreen({ authenticator, onUnlock }: LockScreenProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Um pedido por vez (o Android recusa um segundo com 'app_cancel'). */
  const inFlight = useRef(false);

  /** Só altera estado nos callbacks da promessa (pode ser chamada de dentro de um efeito). */
  function attempt() {
    if (inFlight.current) return;
    inFlight.current = true;
    unlockApp(authenticator).then(
      (result) => {
        inFlight.current = false;
        setBusy(false);
        if (result.kind === 'failed') {
          setMessage(authFailureMessage(result.reason));
        } else {
          onUnlock(result);
        }
      },
      () => {
        inFlight.current = false;
        setBusy(false);
        setMessage(authFailureMessage('unavailable'));
      },
    );
  }

  // Só ao montar: o pedido abre sozinho uma vez; depois, pelo botão.
  const attemptOnMount = useEffectEvent(attempt);
  useEffect(() => {
    attemptOnMount();
  }, []);

  function pressUnlock() {
    setMessage(null);
    setBusy(true);
    attempt();
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.badge}>
          <Text style={styles.badgeText} accessibilityElementsHidden>
            AQ
          </Text>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          AgendaQuest bloqueado
        </Text>
        <Text style={styles.subtitle}>Use a digital, o rosto ou o PIN do aparelho.</Text>
        {message !== null ? (
          <Text style={styles.message} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={pressUnlock}
        style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
      >
        <Text style={styles.buttonText}>Desbloquear</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.xl,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8EEF6',
    marginBottom: spacing.sm,
  },
  badgeText: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: colors.textMuted,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: colors.danger,
    textAlign: 'center',
  },
  button: {
    alignItems: 'center',
    paddingVertical: spacing.md + 2,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  pressed: {
    opacity: 0.7,
  },
});
