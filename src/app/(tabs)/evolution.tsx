import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CharacterCard } from '@/components/gamification/CharacterCard';
import { colors, radius, spacing } from '@/components/theme';
import { formatShortDate } from '@/core/agenda/format';
import { useCharacter } from '@/core/gamification/useCharacter';
import type { GainGroup } from '@/core/gamification/xpText';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/** Eventos mostrados em "Últimos ganhos". */
const RECENT_GAINS = 10;

/**
 * Tela 3 — Evolução, Personagem e Configurações (spec 2). Passo 11: nível, atributos e últimos
 * ganhos de XP. Passo 12: cargas por exercício. Passo 14: o avatar. Outras comparações entram nos
 * próximos passos.
 */
export default function EvolutionScreen() {
  const character = useCharacter({ recentGains: RECENT_GAINS });
  const { reload } = character;

  // O XP muda no Modo Foco (outra tela): relê ao voltar para esta.
  useFocusEffect(useCallback(() => reload(), [reload]));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Evolução
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {character.state.status === 'loading' ? (
          <ActivityIndicator color={colors.textMuted} />
        ) : character.state.status === 'error' ? (
          <View style={styles.card}>
            <Text style={styles.body}>Não foi possível carregar o personagem.</Text>
            <Pressable accessibilityRole="button" onPress={reload} style={styles.retry}>
              <Text style={styles.rowText}>Tentar novamente</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <CharacterCard
              character={character.state.character}
              onEditAvatar={() => router.push('/avatar/edit')}
            />
            <Text style={styles.sectionTitle}>Últimos ganhos</Text>
            <RecentGains
              gains={character.state.character.recent}
              now={character.state.character.loadedAt}
            />
          </>
        )}

        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => router.push('/exercises')}
        >
          <Text style={styles.rowText}>Cargas por exercício</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, styles.rowNext, pressed && styles.rowPressed]}
          onPress={() => router.push('/settings')}
        >
          <Text style={styles.rowText}>Configurações</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function RecentGains({
  gains,
  now,
}: {
  readonly gains: readonly GainGroup[];
  readonly now: number;
}) {
  if (gains.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.body}>
          Conclua um evento da agenda para ganhar seu primeiro XP. Treinos dão Força, estudos dão
          Intelecto e cumprir a agenda dá Disciplina.
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {gains.map((gain, index) => (
        <View
          key={gain.sourceId}
          style={[styles.gain, index > 0 && styles.gainDivider]}
          accessible
          accessibilityLabel={`${gain.title ?? 'Evento'}: mais ${gain.total} XP, ${gain.amountsText}`}
        >
          <View style={styles.gainRow}>
            <Text style={styles.gainTitle} numberOfLines={1}>
              {gain.title ?? 'Evento'}
            </Text>
            <Text style={styles.gainTotal}>+{gain.total} XP</Text>
          </View>
          <Text style={styles.muted}>
            {gain.amountsText} · {formatShortDate(gain.earnedAt, now)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    marginTop: spacing.sm,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  card: {
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  muted: {
    fontSize: 13,
    color: colors.textMuted,
  },
  gain: {
    gap: 2,
  },
  gainDivider: {
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  gainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  gainTitle: {
    flexShrink: 1,
    fontSize: 15,
    color: colors.text,
  },
  gainTotal: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.success,
  },
  retry: {
    alignSelf: 'flex-start',
  },
  row: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  // Linhas seguidas: o espaço do conteúdo já separa.
  rowNext: {
    marginTop: 0,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowText: {
    fontSize: 16,
    color: colors.text,
  },
  chevron: {
    fontSize: 22,
    color: colors.textMuted,
  },
});
