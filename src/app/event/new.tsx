import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { EventForm } from '@/components/agenda/EventForm';
import type { EventDraft } from '@/core/agenda/eventDraft';
import { createInitialDraft, draftToNewEvent, parseDayParam } from '@/core/agenda/eventDraft';
import type { ModuleKind } from '@/core/agenda/types';
import { useEventRepository } from '@/core/agenda/useEventRepository';

/** No Passo 5 a criação é só do módulo Geral (Saúde e Estudo nos passos 7 e 8). */
const GENERAL: ModuleKind = { moduleType: 'general', kind: 'generic' };

/** Novo evento: modal aberto pelo + da Agenda, já no dia exibido. */
export default function NewEventScreen() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  const events = useEventRepository();
  const [initialDraft] = useState(() => {
    const now = Date.now();
    return createInitialDraft(parseDayParam(day, now), now);
  });

  async function create(draft: EventDraft) {
    await events.create(draftToNewEvent(draft));
    router.back();
  }

  return (
    <EventForm
      screenTitle="Novo evento"
      initialDraft={initialDraft}
      moduleKind={GENERAL}
      onSubmit={create}
      autoFocusTitle
    />
  );
}
