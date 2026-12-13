import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/components/theme';
import type { WeekStart } from '@/core/agenda/calendar';
import { useAppSetting } from '@/core/settings/useAppSetting';

import type { ExerciseOverview } from './exerciseHistoryRepository';
import { changeText, lastTrainedText } from './overloadText';
import { useExerciseOverview } from './useExerciseHistory';

/**
 * "Cargas por exercício" (Passo 12): cada exercício do catálogo com o último treino e a variação
 * da melhor série nos últimos 3 meses. Toque abre o histórico do exercício.
 */
export function ExerciseOverviewList() {
  const weekSetting = useAppSetting('agenda.weekStartsOn');
  const weekStartsOn: WeekStart | null =
    weekSetting.state.status === 'ready'
      ? weekSetting.state.value
      : weekSetting.state.status === 'error'
        ? 0
        : null;
  const { state, retry } = useExerciseOverview(weekStartsOn);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : state.status === 'error' ? (
        <View style={styles.card}>
          <Text style={styles.body}>Não foi possível carregar os exercícios.</Text>
          <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
            <Text style={styles.name}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : state.value.items.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>
            Nenhum exercício ainda. Abra um treino na agenda e use “Adicionar exercício” no Modo
            Foco.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.note}>
            Variação nos últimos 3 meses: melhor série da primeira contra a da última sessão.
          </Text>
          <View style={styles.card}>
            {state.value.items.map((item, index) => (
              <ExerciseRow
                key={item.exercise.id}
                item={item}
                now={state.value.loadedAt}
                divider={index > 0}
              />
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function ExerciseRow({
  item,
  now,
  divider,
}: {
  readonly item: ExerciseOverview;
  readonly now: number;
  readonly divider: boolean;
}) {
  const detail =
    item.change === null
      ? lastTrainedText(item.lastStartAt, now)
      : `${lastTrainedText(item.lastStartAt, now)} · ${changeText(item.change, '3m')}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.exercise.name}. ${detail}`}
      onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: item.exercise.id } })}
      style={({ pressed }) => [styles.row, divider && styles.divider, pressed && styles.pressed]}
    >
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {item.exercise.name}
        </Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  card: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  body: {
    paddingVertical: spacing.md,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  retry: {
    alignSelf: 'flex-start',
    paddingBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 16,
    color: colors.text,
  },
  muted: {
    fontSize: 13,
    color: colors.textMuted,
  },
  chevron: {
    fontSize: 22,
    color: colors.textMuted,
  },
});
