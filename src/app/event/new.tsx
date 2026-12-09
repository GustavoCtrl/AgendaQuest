import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { EventForm } from '@/components/agenda/EventForm';
import type { EventDraft } from '@/core/agenda/eventDraft';
import { createInitialDraft, parseDayParam } from '@/core/agenda/eventDraft';
import type { ModuleKind } from '@/core/agenda/types';
import { NEW_EVENT_TYPES } from '@/core/modules/registry';
import { useModuleEventForm } from '@/modules/eventForms';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/**
 * Novo evento: modal aberto pelo + da Agenda, já no dia exibido. O tipo (Geral, Treino, Estudo, Medidas) é
 * escolhido aqui e não muda depois; o módulo pode pedir campos extras (ex.: disciplina e tópico).
 */
export default function NewEventScreen() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  const [initialDraft] = useState(() => {
    const now = Date.now();
    return createInitialDraft(parseDayParam(day, now), now);
  });
  const [moduleKind, setModuleKind] = useState<ModuleKind>(NEW_EVENT_TYPES[0].moduleKind);
  const moduleForm = useModuleEventForm(moduleKind, null);

  async function create(draft: EventDraft) {
    await moduleForm.create(draft);
    router.back();
    return 'saved' as const;
  }

  return (
    <EventForm
      screenTitle="Novo evento"
      initialDraft={initialDraft}
      moduleKind={moduleKind}
      onSubmit={create}
      autoFocusTitle
      typeChoices={{ options: NEW_EVENT_TYPES, onChange: setModuleKind }}
      moduleForm={moduleForm}
      allowRecurrence
    />
  );
}
