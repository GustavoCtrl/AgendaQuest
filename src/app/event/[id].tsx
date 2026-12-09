import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';

import { EventLoadStatus } from '@/components/agenda/EventLoadStatus';
import { EventSummary } from '@/components/agenda/EventSummary';
import { HeaderTextButton } from '@/components/HeaderTextButton';
import { colors, spacing } from '@/components/theme';
import { parseEventIdParam } from '@/core/agenda/eventDraft';
import { describeRecurrence } from '@/core/agenda/recurrenceText';
import type { EventId } from '@/core/agenda/types';
import { useAgendaEvent } from '@/core/agenda/useAgendaEvent';
import { useEventSeries } from '@/core/agenda/useEventSeries';
import { ModuleFocusPanel } from '@/modules/focusPanels';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/**
 * Modo Foco (spec 2, Tela 2): aberto ao tocar num evento da agenda. Em cima, o que é comum a todos
 * os módulos; embaixo, as ferramentas do módulo do evento. "Editar" abre o formulário em modal.
 */
export default function EventFocusScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = parseEventIdParam(idParam);
  const { state, reload, retry, replace } = useAgendaEvent(id);
  const series = useEventSeries(
    state.status === 'ready' ? (state.event.occurrence?.seriesId ?? null) : null,
  );
  const reloadSeries = series.reload;
  const headerHeight = useHeaderHeight();

  // Ao voltar da edição (ou de outra tela), mostra o evento e a regra como estão agora no banco.
  useFocusEffect(
    useCallback(() => {
      reload();
      reloadSeries();
    }, [reload, reloadSeries]),
  );

  if (state.status !== 'ready') {
    return (
      <>
        <Stack.Screen options={{ headerRight: () => null }} />
        <EventLoadStatus state={state} onRetry={retry} />
      </>
    );
  }

  const { event } = state;
  const loadedSeries = series.state.status === 'ready' ? series.state.series : null;
  // Ano no texto só se o fim cair em outro ano que o do evento ("até 31 de jan. de 2027").
  const recurrenceText =
    loadedSeries === null
      ? null
      : describeRecurrence(loadedSeries.rule, loadedSeries.firstStartAt, event.startAt);
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => <HeaderTextButton label="Editar" onPress={() => openEdit(event.id)} />,
        }}
      />
      {/* Os painéis têm campos (séries do treino): o teclado não pode cobrir o que se digita. */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <EventSummary event={event} recurrenceText={recurrenceText} />
          <ModuleFocusPanel event={event} onEventChange={replace} />
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

function openEdit(id: EventId) {
  router.push({ pathname: '/event/[id]/edit', params: { id } });
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.xl,
  },
});
