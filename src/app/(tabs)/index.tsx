import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EventCard } from '@/components/agenda/EventCard';
import { colors, radius, spacing } from '@/components/theme';
import type { AgendaDay, DayEntry, WeekStart } from '@/core/agenda/calendar';
import {
  addDays,
  dayWindow,
  DAYS_PER_WEEK,
  groupEventsByDay,
  isSameDay,
  startOfDay,
  weekDays,
  weekWindow,
} from '@/core/agenda/calendar';
import { formatDayLong, formatDayTitle, formatWeekRange } from '@/core/agenda/format';
import { useAgendaEvents } from '@/core/agenda/useAgendaEvents';
import { useAppSetting } from '@/core/settings/useAppSetting';
import type { EventId } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';

type ViewMode = 'day' | 'week';

const MODES: readonly { readonly value: ViewMode; readonly label: string }[] = [
  { value: 'day', label: 'Dia' },
  { value: 'week', label: 'Semana' },
];

/**
 * Tela 1 — Agenda (spec 2): visão diária e semanal em lista, módulos diferenciados por cores pastéis.
 * Uma única consulta por período (spec 6.2: só a janela visível). Recarrega ao voltar o foco
 * (ex.: depois de criar um evento no modal).
 */
export default function AgendaScreen() {
  const weekStartSetting = useAppSetting('agenda.weekStartsOn');
  const weekStartsOn: WeekStart =
    weekStartSetting.state.status === 'ready' ? weekStartSetting.state.value : 0;

  const [mode, setMode] = useState<ViewMode>('day');
  const [today, setToday] = useState(() => startOfDay(Date.now()));
  /** Dia de referência: o dia exibido (modo dia) ou um dia da semana exibida (modo semana). */
  const [anchor, setAnchor] = useState(today);

  const window = mode === 'day' ? dayWindow(anchor) : weekWindow(anchor, weekStartsOn);
  const days = mode === 'day' ? [anchor] : weekDays(anchor, weekStartsOn);
  const agenda = useAgendaEvents(window.start, window.end);
  const { reload: reloadEvents } = agenda;
  const { reload: reloadSetting } = weekStartSetting;

  useFocusEffect(
    useCallback(() => {
      reloadSetting();
      reloadEvents();
      setToday(startOfDay(Date.now())); // virada da meia-noite com o app aberto
    }, [reloadSetting, reloadEvents]),
  );

  const step = mode === 'day' ? 1 : DAYS_PER_WEEK;
  const showsToday = window.start <= today && today < window.end;
  const title = mode === 'day' ? formatDayTitle(anchor) : formatWeekRange(window.start);
  // Novo evento: no dia exibido; na semana, hoje se estiver nela, senão o primeiro dia.
  const createDay = mode === 'day' ? anchor : showsToday ? today : window.start;

  function openNewEvent() {
    router.push({ pathname: '/event/new', params: { day: String(createDay) } });
  }

  function openDay(day: EpochMs) {
    setAnchor(day);
    setMode('day');
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text
            style={styles.title}
            accessibilityRole="header"
            accessibilityLabel={mode === 'day' ? formatDayLong(anchor) : title}
          >
            {title}
          </Text>
          {!showsToday ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setAnchor(today)}
              style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
            >
              <Text style={styles.todayText}>Hoje</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.controls}>
          <View style={styles.segmented} accessibilityRole="tablist">
            {MODES.map((option) => {
              const selected = option.value === mode;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setMode(option.value)}
                  style={[styles.segment, selected && styles.segmentSelected]}
                >
                  <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.arrows}>
            <ArrowButton
              label={mode === 'day' ? 'Dia anterior' : 'Semana anterior'}
              glyph="‹"
              onPress={() => setAnchor(addDays(anchor, -step))}
            />
            <ArrowButton
              label={mode === 'day' ? 'Próximo dia' : 'Próxima semana'}
              glyph="›"
              onPress={() => setAnchor(addDays(anchor, step))}
            />
          </View>
        </View>
      </View>

      {agenda.state.status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : agenda.state.status === 'error' ? (
        <View style={styles.centered}>
          <Text style={styles.emptyText}>Não foi possível carregar a agenda.</Text>
          <Pressable accessibilityRole="button" onPress={reloadEvents} style={styles.retry}>
            <Text style={styles.retryText}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : mode === 'day' ? (
        <DayList entries={groupEventsByDay(agenda.state.events, days)[0]?.entries ?? []} />
      ) : (
        <WeekList
          days={groupEventsByDay(agenda.state.events, days)}
          today={today}
          onOpenDay={openDay}
        />
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Novo evento"
        onPress={openNewEvent}
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <Text style={styles.fabText}>+</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function ArrowButton({
  label,
  glyph,
  onPress,
}: {
  readonly label: string;
  readonly glyph: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
    >
      <Text style={styles.arrowText}>{glyph}</Text>
    </Pressable>
  );
}

function openEvent(id: EventId) {
  router.push({ pathname: '/event/[id]/edit', params: { id } });
}

function entryKey(entry: DayEntry): string {
  return entry.event.id;
}

function DayList({ entries }: { readonly entries: readonly DayEntry[] }) {
  return (
    <FlatList
      data={entries}
      keyExtractor={entryKey}
      renderItem={({ item }) => <EventCard entry={item} onPress={() => openEvent(item.event.id)} />}
      contentContainerStyle={[styles.list, entries.length === 0 && styles.listEmpty]}
      ItemSeparatorComponent={Separator}
      ListEmptyComponent={
        <Text style={styles.emptyText}>Nenhum evento neste dia. Toque em + para criar.</Text>
      }
    />
  );
}

function WeekList({
  days,
  today,
  onOpenDay,
}: {
  readonly days: readonly AgendaDay[];
  readonly today: EpochMs;
  readonly onOpenDay: (day: EpochMs) => void;
}) {
  const sections = days.map((day) => ({ day: day.dayStart, data: day.entries }));
  return (
    <SectionList
      sections={sections}
      keyExtractor={(entry: DayEntry, index) => `${entry.event.id}:${index}`}
      renderItem={({ item }) => <EventCard entry={item} onPress={() => openEvent(item.event.id)} />}
      renderSectionHeader={({ section }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${formatDayLong(section.day)}, abrir o dia`}
          onPress={() => onOpenDay(section.day)}
          style={styles.sectionHeader}
        >
          <Text style={[styles.sectionTitle, isSameDay(section.day, today) && styles.sectionToday]}>
            {formatDayTitle(section.day)}
            {isSameDay(section.day, today) ? ' · hoje' : ''}
          </Text>
        </Pressable>
      )}
      renderSectionFooter={({ section }) =>
        section.data.length === 0 ? <Text style={styles.sectionEmpty}>Sem eventos</Text> : null
      }
      ItemSeparatorComponent={Separator}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    flexShrink: 1,
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
  },
  todayButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  todayText: {
    fontSize: 14,
    color: colors.text,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  segmented: {
    flexDirection: 'row',
    padding: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  segment: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.sm - 2,
  },
  segmentSelected: {
    backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  segmentText: {
    fontSize: 14,
    color: colors.textMuted,
  },
  segmentTextSelected: {
    color: colors.text,
    fontWeight: '600',
  },
  arrows: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  arrow: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  arrowText: {
    fontSize: 26,
    lineHeight: 28,
    color: colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  list: {
    padding: spacing.lg,
    paddingBottom: 96, // espaço para o botão +
  },
  listEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  separator: {
    height: spacing.sm,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    color: colors.textMuted,
  },
  retry: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  retryText: {
    fontSize: 14,
    color: colors.text,
  },
  sectionHeader: {
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  sectionToday: {
    color: colors.text,
  },
  sectionEmpty: {
    fontSize: 13,
    color: colors.textMuted,
    paddingBottom: spacing.xs,
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    elevation: 3,
  },
  fabText: {
    fontSize: 28,
    lineHeight: 30,
    color: colors.onPrimary,
  },
});
