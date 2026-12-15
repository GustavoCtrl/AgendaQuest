import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AvatarEditor } from '@/components/gamification/AvatarEditor';
import { colors, radius, spacing } from '@/components/theme';
import { useCharacter } from '@/core/gamification/useCharacter';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/** Editor do Avatar (Passo 14b): modal aberto pelo card do personagem na Evolução. */
export default function AvatarEditScreen() {
  const { state, reload } = useCharacter();

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.body}>Não foi possível carregar o avatar.</Text>
        <Pressable accessibilityRole="button" onPress={reload} style={styles.retry}>
          <Text style={styles.body}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }
  const { avatar, xp, reading, heightCm, condition } = state.character;
  return (
    <AvatarEditor
      initial={avatar}
      xp={xp}
      reading={reading}
      heightCm={heightCm}
      condition={condition.id}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  body: {
    fontSize: 15,
    color: colors.text,
  },
  retry: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
});
