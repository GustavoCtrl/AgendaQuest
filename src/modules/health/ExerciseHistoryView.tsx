import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { ChartBar } from '@/components/charts/WeeklyBarChart';
import { WeeklyBarChart } from '@/components/charts/WeeklyBarChart';
import { SegmentedControl } from '@/components/SegmentedControl';
import { colors, radius, spacing } from '@/components/theme';
import type { WeekStart } from '@/core/agenda/calendar';
import { formatShortDate } from '@/core/agenda/format';
import { moduleDefinition } from '@/core/modules/registry';
import { useAppSetting } from '@/core/settings/useAppSetting';

import type { OverloadPeriod } from './overload';
import {
  DEFAULT_OVERLOAD_PERIOD,
  OVERLOAD_PERIODS,
  overloadUnit,
  periodChange,
  weeklyBars,
} from './overload';
import {
  amountText,
  BADGE_DESCRIPTION,
  BADGE_LABEL,
  changeText,
  fromToText,
  PERIOD_LABEL,
  recordText,
  sessionDetailText,
  weekText,
} from './overloadText';
import type { WorkoutExerciseId } from './types';
import type { PeriodSnapshot, SessionList } from './useExerciseHistory';
import { useExerciseHeader, useExercisePeriod, useExerciseSessions } from './useExerciseHistory';
import { formatSet } from './workoutFormat';

/**
 * Cor das colunas: o verde do módulo de saúde, um tom mais firme (#6FA67A ficava abaixo do
 * contraste 3:1 e do croma mínimo sobre o fundo do cartão; este passa no validador de paleta).
 */
const LOAD_CHART_COLOR = '#4E9A5E';

const HEALTH = moduleDefinition('health').appearance;

const PERIOD_OPTIONS = OVERLOAD_PERIODS.map((value) => ({ value, label: PERIOD_LABEL[value] }));

/**
 * Histórico de um exercício (Passo 12): variação no período, recorde, uma coluna por semana com a
 * maior carga e a lista de sessões (a mesma informação em forma de tabela).
 */
export function ExerciseHistoryView({
  exerciseId,
}: {
  readonly exerciseId: WorkoutExerciseId | null;
}) {
  const weekSetting = useAppSetting('agenda.weekStartsOn');
  const weekStartsOn: WeekStart | null =
    weekSetting.state.status === 'ready'
      ? weekSetting.state.value
      : weekSetting.state.status === 'error'
        ? 0
        : null;
  const [period, setPeriod] = useState<OverloadPeriod>(DEFAULT_OVERLOAD_PERIOD);
  const header = useExerciseHeader(exerciseId);
  const window = useExercisePeriod(exerciseId, period, weekStartsOn);
  const sessions = useExerciseSessions(exerciseId);

  const title =
    header.state.status === 'ready' && header.state.value.exercise !== null
      ? header.state.value.exercise.name
      : 'Exercício';

  if (header.state.status === 'ready' && header.state.value.exercise === null) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title }} />
        <View style={styles.card}>
          <Text style={styles.body}>Este exercício não existe mais no catálogo.</Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title }} />

      <View style={styles.card}>
        {window.state.status === 'ready' ? (
          <Headline snapshot={window.state.value} period={period} />
        ) : window.state.status === 'error' ? (
          <Retry message="Não foi possível carregar o período." onRetry={window.retry} />
        ) : (
          <ActivityIndicator color={colors.textMuted} />
        )}
        {header.state.status === 'ready' && header.state.value.record !== null ? (
          <Text style={styles.muted}>
            {recordText(header.state.value.record, header.state.value.loadedAt)}
          </Text>
        ) : header.state.status === 'error' ? (
          <Retry message="Não foi possível carregar o recorde." onRetry={header.retry} />
        ) : null}
      </View>

      <SegmentedControl
        options={PERIOD_OPTIONS}
        value={period}
        onChange={setPeriod}
        accessibilityLabel="Período"
      />

      <View style={styles.card}>
        {window.state.status === 'ready' ? (
          <Chart key={period} snapshot={window.state.value} weekStartsOn={weekStartsOn ?? 0} />
        ) : (
          <View style={styles.chartPlaceholder} />
        )}
      </View>

      <Text style={styles.sectionTitle}>Sessões</Text>
      {sessions.state.status === 'ready' ? (
        <Sessions
          list={sessions.state.value}
          now={header.state.status === 'ready' ? header.state.value.loadedAt : null}
          onLoadMore={sessions.loadMore}
        />
      ) : sessions.state.status === 'error' ? (
        <View style={styles.card}>
          <Retry message="Não foi possível carregar as sessões." onRetry={sessions.retry} />
        </View>
      ) : (
        <ActivityIndicator color={colors.textMuted} />
      )}
    </ScrollView>
  );
}

function Headline({
  snapshot,
  period,
}: {
  readonly snapshot: PeriodSnapshot;
  readonly period: OverloadPeriod;
}) {
  const change = periodChange(snapshot.sessions);
  return (
    <View style={styles.headline}>
      <Text style={styles.change} accessibilityRole="header">
        {changeText(change, period)}
      </Text>
      {change !== null ? <Text style={styles.body}>{fromToText(change)}</Text> : null}
    </View>
  );
}

function Chart({
  snapshot,
  weekStartsOn,
}: {
  readonly snapshot: PeriodSnapshot;
  readonly weekStartsOn: WeekStart;
}) {
  const unit = overloadUnit(snapshot.sessions);
  const weeks = weeklyBars(snapshot.sessions, snapshot.window, weekStartsOn, unit);
  const label = (weekStart: number) =>
    weekText(weekStart, snapshot.thisWeekStart, snapshot.loadedAt);
  const bars: ChartBar[] = weeks.map((week) => {
    const when = label(week.weekStart);
    const capitalized = when.charAt(0).toUpperCase() + when.slice(1);
    return {
      key: String(week.weekStart),
      value: week.value,
      label:
        week.value === null
          ? `${capitalized}: sem treino`
          : `${capitalized}: ${amountText(week.value, unit)}`,
    };
  });
  // Começa destacando a semana mais recente com treino.
  const lastWithData = bars.findLastIndex((bar) => bar.value !== null);
  const [selected, setSelected] = useState(lastWithData >= 0 ? lastWithData : bars.length - 1);

  const trained = bars.filter((bar) => bar.value !== null).length;
  const first = weeks[0];
  const summary =
    trained === 0
      ? 'Gráfico: nenhum treino no período.'
      : `Gráfico: maior ${unit === 'kg' ? 'carga' : 'número de repetições'} por semana, ` +
        `${trained} de ${bars.length} semanas com treino. A lista de sessões abaixo tem os valores.`;

  return (
    <WeeklyBarChart
      bars={bars}
      color={LOAD_CHART_COLOR}
      formatValue={(value) => amountText(value, unit)}
      startLabel={first === undefined ? '' : formatShortDate(first.weekStart, snapshot.loadedAt)}
      endLabel="esta semana"
      selected={selected}
      onSelect={setSelected}
      accessibilityLabel={summary}
    />
  );
}

function Sessions({
  list,
  now,
  onLoadMore,
}: {
  readonly list: SessionList;
  readonly now: number | null;
  readonly onLoadMore: () => void;
}) {
  if (list.entries.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.body}>
          Ainda sem séries deste exercício. Registre séries no Modo Foco de um treino.
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.list}>
      {list.entries.map((entry, index) => (
        <View
          key={entry.eventId}
          style={[styles.session, index > 0 && styles.divider]}
          accessible
          accessibilityLabel={
            `${now === null ? '' : formatShortDate(entry.startAt, now)}: melhor série ` +
            `${formatSet(entry.top)}, ${sessionDetailText(entry)}` +
            (entry.badge === null ? '' : `. ${BADGE_DESCRIPTION[entry.badge]}`)
          }
        >
          <View style={styles.sessionRow}>
            <Text style={styles.sessionDate}>
              {now === null ? '' : formatShortDate(entry.startAt, now)}
            </Text>
            {entry.badge !== null ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{BADGE_LABEL[entry.badge]}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.sessionTop}>{formatSet(entry.top)}</Text>
          <Text style={styles.muted}>{sessionDetailText(entry)}</Text>
        </View>
      ))}
      {list.hasMore ? (
        <Pressable
          accessibilityRole="button"
          disabled={list.loadingMore}
          onPress={onLoadMore}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        >
          <Text style={styles.moreText}>
            {list.loadingMore
              ? 'Carregando…'
              : list.moreFailed
                ? 'Não foi possível carregar. Tentar de novo'
                : 'Carregar mais'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Retry({ message, onRetry }: { readonly message: string; readonly onRetry: () => void }) {
  return (
    <View style={styles.headline}>
      <Text style={styles.body}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
        <Text style={styles.moreText}>Tentar novamente</Text>
      </Pressable>
    </View>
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
  card: {
    padding: spacing.lg,
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  headline: {
    gap: spacing.xs,
  },
  change: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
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
  retry: {
    alignSelf: 'flex-start',
  },
  chartPlaceholder: {
    height: 180,
  },
  sectionTitle: {
    marginTop: spacing.sm,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  list: {
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  session: {
    paddingVertical: spacing.md,
    gap: 2,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sessionDate: {
    fontSize: 13,
    color: colors.textMuted,
  },
  sessionTop: {
    fontSize: 16,
    color: colors.text,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: HEALTH.background,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    // Verde escuro sobre o pastel do módulo (igual ao selo do Modo Foco).
    color: colors.success,
  },
  more: {
    paddingVertical: spacing.md,
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  moreText: {
    fontSize: 15,
    color: colors.text,
  },
  pressed: {
    opacity: 0.7,
  },
});
