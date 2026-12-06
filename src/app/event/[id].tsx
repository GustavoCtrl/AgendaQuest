import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { EventLoadStatus } from '@/components/agenda/EventLoadStatus';
import { EventSummary } from '@/components/agenda/EventSummary';
import { HeaderTextButton } from '@/components/HeaderTextButton';
import { colors, spacing } from '@/components/theme';
import { parseEventIdParam } from '@/core/agenda/eventDraft';
import type { EventId } from '@/core/agenda/types';
import { useAgendaEvent } from '@/core/agenda/useAgendaEvent';
import { ModuleFocusPanel } from '@/modules/focusPanels';

/**
 * Modo Foco (spec 2, Tela 2): aberto ao tocar num evento da agenda. Em cima, o que é comum a todos
 * os módulos; embaixo, as ferramentas do módulo do evento. "Editar" abre o formulário em modal.
 */
export default function EventFocusScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = parseEventIdParam(idParam);
  const { state, reload, retry, replace } = useAgendaEvent(id);

  // Ao voltar da edição (ou de outra tela), mostra o evento como está agora no banco.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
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
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => <HeaderTextButton label="Editar" onPress={() => openEdit(event.id)} />,
        }}
      />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <EventSummary event={event} />
        <ModuleFocusPanel event={event} onEventChange={replace} />
      </ScrollView>
    </>
  );
}

function openEdit(id: EventId) {
  router.push({ pathname: '/event/[id]/edit', params: { id } });
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.xl,
  },
});
