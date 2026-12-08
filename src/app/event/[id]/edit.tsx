import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { EventForm } from '@/components/agenda/EventForm';
import { EventLoadStatus } from '@/components/agenda/EventLoadStatus';
import { colors, radius, spacing } from '@/components/theme';
import type { EventDraft } from '@/core/agenda/eventDraft';
import { draftFromEvent, parseEventIdParam } from '@/core/agenda/eventDraft';
import type { EventId } from '@/core/agenda/types';
import { useAgendaEvent } from '@/core/agenda/useAgendaEvent';
import { useEventRepository } from '@/core/agenda/useEventRepository';
import { NEW_EVENT_TYPES } from '@/core/modules/registry';
import { useModuleEventForm } from '@/modules/eventForms';

/**
 * Editar evento: modal aberto pelo botão "Editar" do Modo Foco. Módulo e tipo não mudam (spec do
 * repositório); o módulo pode ter campos próprios (ex.: tópico do bloco de estudo). A exclusão é
 * lógica (deleted_at) e pede confirmação.
 */
export default function EditEventScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = parseEventIdParam(idParam);
  const { state, retry } = useAgendaEvent(id);
  const loadedEvent = state.status === 'ready' ? state.event : null;
  // Antes do evento carregar, qualquer tipo serve: o formulário só aparece depois.
  const moduleForm = useModuleEventForm(loadedEvent ?? NEW_EVENT_TYPES[0].moduleKind, loadedEvent);

  if (state.status !== 'ready') {
    return <EventLoadStatus state={state} onRetry={retry} />;
  }
  if (moduleForm.status !== 'ready') {
    return <EventLoadStatus state={{ status: moduleForm.status }} onRetry={moduleForm.retry} />;
  }

  const { event } = state;

  async function update(draft: EventDraft) {
    const updated = await moduleForm.update(event.id, draft);
    if (updated === null) {
      Alert.alert('Evento não encontrado', 'Ele foi excluído enquanto você editava.');
    }
    router.back();
  }

  return (
    <EventForm
      key={event.id}
      screenTitle="Editar evento"
      initialDraft={draftFromEvent(event)}
      moduleKind={event}
      onSubmit={update}
      moduleForm={moduleForm}
      footer={<DeleteButton id={event.id} title={event.title} />}
    />
  );
}

/** Exclusão com confirmação. Excluir é lógico: o evento some da agenda, mas o registro fica. */
function DeleteButton({ id, title }: { readonly id: EventId; readonly title: string }) {
  const events = useEventRepository();
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  async function remove() {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      // false = já tinha sido excluído: o resultado para a pessoa é o mesmo.
      await events.softDelete(id);
      // Volta direto para a agenda: o Modo Foco embaixo mostraria um evento que não existe mais.
      router.dismissTo('/');
    } catch {
      deletingRef.current = false;
      setDeleting(false);
      Alert.alert('Não foi possível excluir', 'Tente novamente.');
    }
  }

  function confirm() {
    Alert.alert('Excluir evento?', `"${title}" vai sair da agenda.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void remove() },
    ]);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: deleting }}
      disabled={deleting}
      onPress={confirm}
      style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
    >
      <Text style={styles.deleteText}>{deleting ? 'Excluindo…' : 'Excluir evento'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  deleteButton: {
    marginTop: spacing.md,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  deleteText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.danger,
  },
  pressed: {
    opacity: 0.6,
  },
});
