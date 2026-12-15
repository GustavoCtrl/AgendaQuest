import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BAKED_FULL_HEIGHT } from '@/core/gamification/avatarBake';
import { conditionText } from '@/core/gamification/characterCondition';
import { levelTitle } from '@/core/gamification/level';
import type { CharacterSnapshot } from '@/core/gamification/useCharacter';
import { ATTRIBUTES } from '@/core/gamification/types';
import { ATTRIBUTE_LABEL, ATTRIBUTE_MODULE } from '@/core/gamification/xpText';
import { MODULES } from '@/core/modules/registry';

import { colors, radius, spacing } from '../theme';
import { AvatarImage } from './AvatarImage';
import { ProgressBar } from './ProgressBar';

const integer = new Intl.NumberFormat('pt-BR');

/**
 * Personagem na tela Evolução (spec 5.1 e 5.2): avatar, nível, estado (Passo 14d), progresso até o
 * próximo e os três atributos. `onEditAvatar` abre o Editor do Avatar (Passo 14b).
 * A barra de cada atributo é a parte dele no XP total: mostra o equilíbrio entre corpo e mente.
 */
export function CharacterCard({
  character,
  onEditAvatar,
}: {
  readonly character: CharacterSnapshot;
  readonly onEditAvatar: () => void;
}) {
  const { progress, xp, avatar, look } = character;
  const condition = conditionText(character.condition);
  return (
    <View style={styles.card}>
      <View style={styles.hero}>
        <AvatarImage
          config={look}
          xp={xp}
          condition={character.condition.id}
          size={BAKED_FULL_HEIGHT}
        />
        <View style={styles.heroText}>
          <Text style={styles.level} accessibilityRole="header">
            Nível {progress.level}
          </Text>
          <Text style={styles.title}>{levelTitle(progress.level)}</Text>
          <Text style={styles.condition}>
            <Text style={styles.conditionLabel}>{condition.label}</Text>
            {condition.detail === null ? null : ` · ${condition.detail}`}
          </Text>
          <Text style={styles.total}>{integer.format(progress.totalXp)} XP no total</Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={6}
            onPress={onEditAvatar}
            style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
          >
            <Text style={styles.editText}>
              {avatar === null ? 'Criar meu avatar' : 'Editar avatar'}
            </Text>
          </Pressable>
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
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  condition: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  conditionLabel: {
    fontWeight: '600',
    color: colors.text,
  },
  total: {
    fontSize: 13,
    color: colors.textMuted,
  },
  edit: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  editText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  pressed: {
    opacity: 0.6,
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
