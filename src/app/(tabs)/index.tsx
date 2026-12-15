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
import { LevelBadge } from '@/components/gamification/LevelBadge';
import type { SegmentedOption } from '@/components/SegmentedControl';
import { SegmentedControl } from '@/components/SegmentedControl';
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
import { useCharacter } from '@/core/gamification/useCharacter';
import { useAppSetting } from '@/core/settings/useAppSetting';
import { useEventCardDetails } from '@/modules/useEventCardDetails';
import type { EventId } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

type ViewMode = 'day' | 'week';

const MODES: readonly SegmentedOption<ViewMode>[] = [
  { value: 'day', label: 'Dia' },
  { value: 'week', label: 'Semana' },
];

/**
 * Tela 1 — Agenda (spec 2): visão diária e semanal em lista, módulos diferenciados por cores pastéis.
 * Uma consulta por período (spec 6.2: só a janela visível), mais uma para os cards das revisões. Recarrega ao voltar o foco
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
  const cardDetails = useEventCardDetails(
    agenda.state.status === 'ready' ? agenda.state.events : null,
  );
  const { reload: reloadEvents } = agenda;
  const { reload: reloadSetting } = weekStartSetting;
  // Nível no topo (spec 2, Tela 1). Muda no Modo Foco: relê ao voltar.
  const character = useCharacter();
  const { reload: reloadCharacter } = character;

  useFocusEffect(
    useCallback(() => {
      reloadSetting();
      reloadEvents();
      reloadCharacter();
      setToday(startOfDay(Date.now())); // virada da meia-noite com o app aberto
    }, [reloadSetting, reloadEvents, reloadCharacter]),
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
          <View style={styles.titleActions}>
            {!showsToday ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setAnchor(today)}
                style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
              >
                <Text style={styles.todayText}>Hoje</Text>
              </Pressable>
            ) : null}
            {character.state.status === 'ready' ? (
              <LevelBadge
                progress={character.state.character.progress}
                avatar={character.state.character.look}
                xp={character.state.character.xp}
                condition={character.state.character.condition.id}
                onPress={() => router.navigate('/evolution')}
              />
            ) : null}
          </View>
        </View>
        <View style={styles.controls}>
          <SegmentedControl options={MODES} value={mode} onChange={setMode} />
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
        <DayList
          entries={groupEventsByDay(agenda.state.events, days)[0]?.entries ?? []}
          details={cardDetails}
        />
      ) : (
        <WeekList
          days={groupEventsByDay(agenda.state.events, days)}
          today={today}
          details={cardDetails}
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
  router.push({ pathname: '/event/[id]', params: { id } });
}

function entryKey(entry: DayEntry): string {
  return entry.event.id;
}

/** O cartão de um evento, com o detalhe que o módulo acrescenta. */
function renderCard(item: DayEntry, details: ReadonlyMap<EventId, string>) {
  return (
    <EventCard
      entry={item}
      detail={details.get(item.event.id) ?? null}
      onPress={() => openEvent(item.event.id)}
    />
  );
}

function DayList({
  entries,
  details,
}: {
  readonly entries: readonly DayEntry[];
  readonly details: ReadonlyMap<EventId, string>;
}) {
  return (
    <FlatList
      data={entries}
      keyExtractor={entryKey}
      renderItem={({ item }) => renderCard(item, details)}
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
  details,
  onOpenDay,
}: {
  readonly days: readonly AgendaDay[];
  readonly today: EpochMs;
  readonly details: ReadonlyMap<EventId, string>;
  readonly onOpenDay: (day: EpochMs) => void;
}) {
  const sections = days.map((day) => ({ day: day.dayStart, data: day.entries }));
  return (
    <SectionList
      sections={sections}
      keyExtractor={(entry: DayEntry, index) => `${entry.event.id}:${index}`}
      renderItem={({ item }) => renderCard(item, details)}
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
  titleActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
