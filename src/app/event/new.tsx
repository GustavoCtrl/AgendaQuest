import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { EventForm } from '@/components/agenda/EventForm';
import type { EventDraft } from '@/core/agenda/eventDraft';
import { createInitialDraft, draftToNewEvent, parseDayParam } from '@/core/agenda/eventDraft';
import type { ModuleKind } from '@/core/agenda/types';
import { useEventRepository } from '@/core/agenda/useEventRepository';
import { NEW_EVENT_TYPES } from '@/core/modules/registry';

/**
 * Novo evento: modal aberto pelo + da Agenda, já no dia exibido. O tipo (Geral, Treino) é escolhido
 * aqui e não muda depois.
 */
export default function NewEventScreen() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  const events = useEventRepository();
  const [initialDraft] = useState(() => {
    const now = Date.now();
    return createInitialDraft(parseDayParam(day, now), now);
  });
  const [moduleKind, setModuleKind] = useState<ModuleKind>(NEW_EVENT_TYPES[0].moduleKind);

  async function create(draft: EventDraft) {
    await events.create(draftToNewEvent(draft, moduleKind));
    router.back();
  }

  return (
    <EventForm
      screenTitle="Novo evento"
      initialDraft={initialDraft}
      moduleKind={moduleKind}
      onSubmit={create}
      autoFocusTitle
      typeChoices={{ options: NEW_EVENT_TYPES, onChange: setModuleKind }}
    />
  );
}
