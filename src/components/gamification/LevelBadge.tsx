import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LevelProgress } from '@/core/gamification/level';
import type { AttributeXp, AvatarConfig } from '@/core/gamification/types';

import { colors, radius, spacing } from '../theme';
import { CharacterAvatar } from './CharacterAvatar';
import { ProgressBar } from './ProgressBar';

/**
 * Barra compacta da Agenda (spec 2, Tela 1): avatar, nível e progresso até o próximo. Tocar abre a
 * tela Evolução.
 */
export function LevelBadge({
  progress,
  avatar,
  xp,
  onPress,
}: {
  readonly progress: LevelProgress;
  readonly avatar: AvatarConfig | null;
  readonly xp: AttributeXp;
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
      <View style={styles.portrait}>
        <CharacterAvatar config={avatar} xp={xp} size={PORTRAIT_SIZE} variant="portrait" />
      </View>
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

const PORTRAIT_SIZE = 32;

const styles = StyleSheet.create({
  portrait: {
    width: PORTRAIT_SIZE,
    height: PORTRAIT_SIZE,
    borderRadius: PORTRAIT_SIZE / 2,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm + 2,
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
