import { StyleSheet, Text, View } from 'react-native';

import { formatEventSpan } from '@/core/agenda/format';
import type { AgendaEvent } from '@/core/agenda/types';
import { moduleDefinition, moduleKindLabel } from '@/core/modules/registry';

import { colors, radius, spacing } from '../theme';
import { EVENT_STATUS_LABEL } from './eventStatus';

interface EventSummaryProps {
  readonly event: AgendaEvent;
  /** Regra da série ("Toda semana: segunda e quarta · 10 vezes"); null = avulso ou carregando. */
  readonly recurrenceText?: string | null;
}

/**
 * Parte comum do Modo Foco, igual em todos os módulos: módulo, título, data e horário, situação,
 * repetição e notas. As ferramentas do módulo vêm abaixo, no painel do módulo.
 */
export function EventSummary({ event, recurrenceText = null }: EventSummaryProps) {
  const { appearance } = moduleDefinition(event.moduleType);
  const span = formatEventSpan(event.startAt, event.endAt);
  const status = EVENT_STATUS_LABEL[event.status];

  return (
    <View style={styles.container}>
      <View style={[styles.card, { backgroundColor: appearance.background }]}>
        <View style={[styles.accent, { backgroundColor: appearance.accent }]} />
        <View style={styles.body}>
          <Text style={styles.module}>{moduleKindLabel(event)}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {event.title}
          </Text>
          <View>
            <Text style={styles.when}>{span.main}</Text>
            <Text style={styles.when}>{span.detail}</Text>
          </View>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: appearance.accent }]} />
            <Text style={styles.status}>{status}</Text>
          </View>
          {recurrenceText !== null ? (
            <View>
              <Text style={styles.status} accessibilityLabel={`Repete: ${recurrenceText}`}>
                ↻ {recurrenceText}
              </Text>
              {event.occurrence?.exception === true ? (
                <Text style={styles.status}>Alterado só neste dia.</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {event.notes !== null ? (
        <View style={styles.notes}>
          <Text style={styles.notesLabel}>Notas</Text>
          <Text style={styles.notesText} selectable>
            {event.notes}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  card: {
    flexDirection: 'row',
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  accent: {
    width: 4,
  },
  body: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  module: {
    fontSize: 13,
    color: colors.textMuted,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
  when: {
    fontSize: 15,
    color: colors.text,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  status: {
    fontSize: 14,
    color: colors.textMuted,
  },
  notes: {
    gap: spacing.xs,
  },
  notesLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  notesText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
});
