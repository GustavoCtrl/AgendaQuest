import { StyleSheet, Text, View } from 'react-native';

import type { CharacterSnapshot } from '@/core/gamification/useCharacter';
import { ATTRIBUTES } from '@/core/gamification/types';
import { ATTRIBUTE_LABEL, ATTRIBUTE_MODULE } from '@/core/gamification/xpText';
import { MODULES } from '@/core/modules/registry';

import { colors, radius, spacing } from '../theme';
import { CharacterAvatar } from './CharacterAvatar';
import { ProgressBar } from './ProgressBar';

const integer = new Intl.NumberFormat('pt-BR');
/** Altura do personagem de corpo inteiro (a largura é a metade). */
const AVATAR_HEIGHT = 200;

/**
 * Personagem na tela Evolução (spec 5.1 e 5.2): avatar, nível, progresso até o próximo e os três
 * atributos.
 * A barra de cada atributo é a parte dele no XP total: mostra o equilíbrio entre corpo e mente.
 */
export function CharacterCard({ character }: { readonly character: CharacterSnapshot }) {
  const { progress, xp, avatar } = character;
  return (
    <View style={styles.card}>
      <View style={styles.hero}>
        <CharacterAvatar config={avatar} xp={xp} size={AVATAR_HEIGHT} />
        <View style={styles.heroText}>
          <Text style={styles.level} accessibilityRole="header">
            Nível {progress.level}
          </Text>
          <Text style={styles.total}>{integer.format(progress.totalXp)} XP no total</Text>
        </View>
      </View>
      <View style={styles.levelProgress}>
        <ProgressBar value={progress.xpIntoLevel / progress.xpForNextLevel} />
        <Text style={styles.muted}>
          {integer.format(progress.xpIntoLevel)} de {integer.format(progress.xpForNextLevel)} XP
          para o nível {progress.level + 1}
        </Text>
      </View>
      {ATTRIBUTES.map((attribute) => {
        const share = progress.totalXp === 0 ? 0 : xp[attribute] / progress.totalXp;
        return (
          <View
            key={attribute}
            style={styles.attribute}
            accessible
            accessibilityLabel={`${ATTRIBUTE_LABEL[attribute]}: ${xp[attribute]} XP`}
          >
            <View style={styles.attributeRow}>
              <Text style={styles.attributeName}>{ATTRIBUTE_LABEL[attribute]}</Text>
              <Text style={styles.attributeXp}>{integer.format(xp[attribute])} XP</Text>
            </View>
            <ProgressBar
              value={share}
              color={MODULES[ATTRIBUTE_MODULE[attribute]].appearance.accent}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  heroText: {
    flex: 1,
    gap: spacing.xs,
  },
  level: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  total: {
    fontSize: 13,
    color: colors.textMuted,
  },
  levelProgress: {
    gap: spacing.xs,
  },
  muted: {
    fontSize: 13,
    color: colors.textMuted,
  },
  attribute: {
    gap: spacing.xs,
  },
  attributeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  attributeName: {
    fontSize: 15,
    color: colors.text,
  },
  attributeXp: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
});
