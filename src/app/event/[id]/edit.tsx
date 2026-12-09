import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { EventForm } from '@/components/agenda/EventForm';
import { EventLoadStatus } from '@/components/agenda/EventLoadStatus';
import type { SeriesScopeQuestion } from '@/components/agenda/seriesScopeDialogs';
import { askSeriesScope } from '@/components/agenda/seriesScopeDialogs';
import { colors, radius, spacing } from '@/components/theme';
import type { EventDraft } from '@/core/agenda/eventDraft';
import { draftFromEvent, parseEventIdParam, sameEventFields } from '@/core/agenda/eventDraft';
import type { SeriesScope } from '@/core/agenda/eventSeries';
import type { RecurrenceRule } from '@/core/agenda/recurrence';
import { ruleFromOccurrence, sameRule } from '@/core/agenda/recurrence';
import type { AgendaEvent } from '@/core/agenda/types';
import { useAgendaEvent } from '@/core/agenda/useAgendaEvent';
import { useEventSeries } from '@/core/agenda/useEventSeries';
import { useEventSeriesService } from '@/core/agenda/useEventSeriesService';
import { NEW_EVENT_TYPES } from '@/core/modules/registry';
import { useModuleEventForm } from '@/modules/eventForms';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/**
 * Editar evento: modal aberto pelo botão "Editar" do Modo Foco. Módulo e tipo não mudam (spec do
 * repositório); o módulo pode ter campos próprios (ex.: tópico do bloco de estudo). A exclusão é
 * lógica (deleted_at) e pede confirmação.
 *
 * Repetição de uma série: o formulário mostra "Repetir" com a regra a partir dela, e salvar ou
 * excluir pergunta "Só este" / "Este e os próximos".
 */
export default function EditEventScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = parseEventIdParam(idParam);
  const { state, retry } = useAgendaEvent(id);
  const loadedEvent = state.status === 'ready' ? state.event : null;
  // Antes do evento carregar, qualquer tipo serve: o formulário só aparece depois.
  const moduleForm = useModuleEventForm(loadedEvent ?? NEW_EVENT_TYPES[0].moduleKind, loadedEvent);
  const series = useEventSeries(loadedEvent?.occurrence?.seriesId ?? null);

  if (state.status !== 'ready') {
    return <EventLoadStatus state={state} onRetry={retry} />;
  }
  if (moduleForm.status !== 'ready') {
    return <EventLoadStatus state={{ status: moduleForm.status }} onRetry={moduleForm.retry} />;
  }
  if (series.state.status !== 'ready') {
    return <EventLoadStatus state={{ status: series.state.status }} onRetry={series.reload} />;
  }

  const { event } = state;
  const loadedSeries = series.state.series;
  // Série excluída (ex.: encerrada antes desta repetição): o evento se edita como avulso.
  const initialRule =
    event.occurrence !== null && loadedSeries !== null
      ? ruleFromOccurrence(loadedSeries, event.occurrence.occurrenceStart)
      : null;
  const initialDraft = draftFromEvent(event, initialRule);

  async function update(draft: EventDraft): Promise<'saved' | 'cancelled'> {
    let scope: SeriesScope = 'this';
    if (initialRule !== null) {
      const question = scopeQuestion(initialDraft, draft, initialRule, moduleForm.changed);
      // Nada mudou: não há o que perguntar nem gravar.
      if (question === null) {
        router.back();
        return 'saved';
      }
      const chosen = await askSeriesScope(question, draft.title);
      if (chosen === null) return 'cancelled';
      scope = chosen;
    }
    const updated = await moduleForm.update(event, draft, scope);
    if (updated === null) {
      Alert.alert('Evento não encontrado', 'Ele foi excluído enquanto você editava.');
    }
    router.back();
    return 'saved';
  }

  return (
    <EventForm
      key={event.id}
      screenTitle="Editar evento"
      initialDraft={initialDraft}
      moduleKind={event}
      onSubmit={update}
      moduleForm={moduleForm}
      allowRecurrence={initialRule !== null}
      footer={<DeleteButton event={event} recurring={initialRule !== null} />}
    />
  );
}

/** Pergunta certa ao salvar uma repetição; null = nada mudou. */
function scopeQuestion(
  initial: EventDraft,
  draft: EventDraft,
  initialRule: RecurrenceRule,
  moduleChanged: boolean,
): SeriesScopeQuestion | null {
  if (draft.recurrence === null) return 'stop';
  if (!sameRule(draft.recurrence, initialRule)) return 'change-rule';
  return sameEventFields(initial, draft) && !moduleChanged ? null : 'save';
}

/**
 * Exclusão com confirmação. Excluir é lógico: o evento some da agenda, mas o registro fica.
 * Repetição: pergunta se exclui só ela ou também as próximas.
 */
function DeleteButton({
  event,
  recurring,
}: {
  readonly event: AgendaEvent;
  readonly recurring: boolean;
}) {
  const series = useEventSeriesService();
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  async function remove(scope: SeriesScope) {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      // false = já tinha sido excluído: o resultado para a pessoa é o mesmo.
      await series.deleteOccurrence(event.id, scope);
      // Volta direto para a agenda: o Modo Foco embaixo mostraria um evento que não existe mais.
      router.dismissTo('/');
    } catch {
      deletingRef.current = false;
      setDeleting(false);
      Alert.alert('Não foi possível excluir', 'Tente novamente.');
    }
  }

  function confirm() {
    if (recurring) {
      void askSeriesScope('delete', event.title).then((scope) => {
        if (scope !== null) void remove(scope);
      });
      return;
    }
    Alert.alert('Excluir evento?', `"${event.title}" vai sair da agenda.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void remove('this') },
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
