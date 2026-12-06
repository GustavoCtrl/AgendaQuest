import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { EventForm } from '@/components/agenda/EventForm';
import { colors, radius, spacing } from '@/components/theme';
import type { EventDraft } from '@/core/agenda/eventDraft';
import { draftFromEvent, draftToPatch, parseEventIdParam } from '@/core/agenda/eventDraft';
import type { AgendaEvent, EventId } from '@/core/agenda/types';
import { useEventRepository } from '@/core/agenda/useEventRepository';

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly event: AgendaEvent };

/**
 * Editar evento: modal aberto ao tocar num cartão da Agenda. Módulo e tipo não mudam (spec do
 * repositório); a exclusão é lógica (deleted_at) e pede confirmação.
 */
export default function EditEventScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = parseEventIdParam(idParam);
  const events = useEventRepository();
  const [state, setState] = useState<LoadState>(() =>
    id === null ? { status: 'missing' } : { status: 'loading' },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (id === null) return;
    let active = true;
    events.getById(id).then(
      (event) => {
        if (active) setState(event === null ? { status: 'missing' } : { status: 'ready', event });
      },
      () => {
        if (active) setState({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [events, id, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }

  if (state.status !== 'ready' || id === null) {
    return (
      <>
        <Stack.Screen options={{ title: 'Editar evento' }} />
        <View style={styles.centered}>
          {state.status === 'loading' ? (
            <ActivityIndicator color={colors.textMuted} />
          ) : state.status === 'error' ? (
            <>
              <Text style={styles.message}>Não foi possível abrir o evento.</Text>
              <OutlineButton label="Tentar novamente" onPress={retry} />
            </>
          ) : (
            <>
              <Text style={styles.message}>Este evento não existe mais.</Text>
              <OutlineButton label="Voltar" onPress={() => router.back()} />
            </>
          )}
        </View>
      </>
    );
  }

  async function update(draft: EventDraft) {
    if (id === null) return;
    const updated = await events.update(id, draftToPatch(draft));
    if (updated === null) {
      Alert.alert('Evento não encontrado', 'Ele foi excluído enquanto você editava.');
    }
    router.back();
  }

  return (
    <EventForm
      key={state.event.id}
      screenTitle="Editar evento"
      initialDraft={draftFromEvent(state.event)}
      moduleKind={state.event}
      onSubmit={update}
      footer={<DeleteButton id={id} title={state.event.title} />}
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
      router.back();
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

function OutlineButton({
  label,
  onPress,
}: {
  readonly label: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}
    >
      <Text style={styles.outlineText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  message: {
    fontSize: 15,
    textAlign: 'center',
    color: colors.textMuted,
  },
  outlineButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  outlineText: {
    fontSize: 14,
    color: colors.text,
  },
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
