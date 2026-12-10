import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LevelProgress } from '@/core/gamification/level';

import { colors, radius, spacing } from '../theme';
import { ProgressBar } from './ProgressBar';

/**
 * Barra compacta da Agenda (spec 2, Tela 1): nível e progresso até o próximo. Tocar abre a tela
 * Evolução. O avatar entra aqui no Passo 14.
 */
export function LevelBadge({
  progress,
  onPress,
}: {
  readonly progress: LevelProgress;
  readonly onPress: () => void;
}) {
  const { level, xpIntoLevel, xpForNextLevel } = progress;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Nível ${level}, ${xpIntoLevel} de ${xpForNextLevel} XP para o nível ${level + 1}. Abrir Evolução`}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.badge, pressed && styles.pressed]}
    >
      <Text style={styles.level}>Nv {level}</Text>
      <View style={styles.progress}>
        <ProgressBar value={xpIntoLevel / xpForNextLevel} height={4} />
        <Text style={styles.xp}>
          {xpIntoLevel}/{xpForNextLevel} XP
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  pressed: {
    opacity: 0.7,
  },
  level: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  progress: {
    width: 64,
    gap: 2,
  },
  xp: {
    fontSize: 11,
    color: colors.textMuted,
  },
});
