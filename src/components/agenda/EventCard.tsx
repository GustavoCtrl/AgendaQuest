import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { DayEntry } from '@/core/agenda/calendar';
import { formatTime, formatTimeRange } from '@/core/agenda/format';
import { moduleDefinition, moduleKindLabel } from '@/core/modules/registry';

import { colors, radius, spacing } from '../theme';
import { EVENT_STATUS_LABEL } from './eventStatus';

/** Horário como aparece no cartão, considerando eventos que atravessam dias. */
export function entryTimeLabel(entry: DayEntry): string {
  const { event, continuesFromPreviousDay, continuesToNextDay } = entry;
  if (continuesFromPreviousDay && continuesToNextDay) return 'O dia todo (continua)';
  if (continuesFromPreviousDay) return `Até ${formatTime(event.endAt)}`;
  if (continuesToNextDay) return `${formatTime(event.startAt)} → continua`;
  return formatTimeRange(event.startAt, event.endAt);
}

interface EventCardProps {
  readonly entry: DayEntry;
  /** Detalhe do módulo no fim da linha de baixo (ex.: "5 cards" numa revisão). */
  readonly detail?: string | null;
  /** Sem onPress o cartão é só leitura. */
  readonly onPress?: () => void;
}

/**
 * Cartão minimalista: faixa e fundo pastel do módulo, horário, título, status, detalhe do módulo e
 * ↻ se repete.
 */
export function EventCard({ entry, detail = null, onPress }: EventCardProps) {
  const { event } = entry;
  const { appearance } = moduleDefinition(event.moduleType);
  const moduleLabel = moduleKindLabel(event);
  // "Agendado" é o normal e não aparece no cartão.
  const status = event.status === 'scheduled' ? null : EVENT_STATUS_LABEL[event.status];
  const time = entryTimeLabel(entry);
  const done = event.status === 'completed' || event.status === 'skipped';
  const repeats = event.occurrence !== null;

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${event.title}, ${time}, ${moduleLabel}${status ? `, ${status}` : ''}${detail ? `, ${detail}` : ''}${repeats ? ', repete' : ''}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: appearance.background },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.accent, { backgroundColor: appearance.accent }]} />
      <View style={styles.body}>
        <Text style={styles.time}>{time}</Text>
        {/* key: no Android, um Text já na tela que só ganha textDecorationLine muda de cor mas não
            desenha o risco; um Text novo desenha. */}
        <Text
          key={done ? 'done' : 'open'}
          style={[styles.title, done && styles.titleDone]}
          numberOfLines={2}
        >
          {event.title}
        </Text>
        <View style={styles.meta}>
          {repeats ? <Text style={styles.metaText}>↻</Text> : null}
          <Text style={styles.metaText}>{moduleLabel}</Text>
          {status ? <Text style={styles.metaText}>· {status}</Text> : null}
          {detail ? <Text style={styles.metaText}>· {detail}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.75,
  },
  accent: {
    width: 4,
  },
  body: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 2,
  },
  time: {
    fontSize: 13,
    color: colors.textMuted,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  titleDone: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  meta: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  metaText: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
