import { useEffect, useMemo, useState } from 'react';

import type { AgendaEvent, EventId } from '@/core/agenda/types';
import { useDeviceDependencies } from '@/core/database/useDeviceDependencies';
import type { EpochMs } from '@/core/types/primitives';

import { createFlashcardRepository } from './study/flashcardRepository';
import { cardCountText } from './study/flashcardText';
import { reviewCountRequests } from './study/reviewCardCounts';

const NO_DETAILS: ReadonlyMap<EventId, string> = new Map();

/**
 * Detalhe que um módulo acrescenta ao cartão da agenda, por evento: hoje, "5 cards" nas revisões
 * abertas. Uma consulta para a lista inteira, refeita quando a lista muda (a agenda relê ao voltar
 * o foco). Até a resposta chegar, ficam os detalhes da lista anterior; numa falha, nenhum.
 */
export function useEventCardDetails(
  events: readonly AgendaEvent[] | null,
): ReadonlyMap<EventId, string> {
  const deps = useDeviceDependencies();
  const flashcards = useMemo(() => createFlashcardRepository(deps), [deps]);
  const [details, setDetails] = useState(NO_DETAILS);

  useEffect(() => {
    if (events === null) return;
    const requests = reviewCountRequests(events, Date.now() as EpochMs);
    let active = true;
    const counts = requests.length === 0 ? Promise.resolve(null) : flashcards.dueCounts(requests);
    counts.then(
      (found) => {
        if (!active) return;
        const next = new Map<EventId, string>();
        for (const [eventId, count] of found ?? []) next.set(eventId, cardCountText(count));
        setDetails(next.size === 0 ? NO_DETAILS : next);
      },
      () => {
        if (active) setDetails(NO_DETAILS);
      },
    );
    return () => {
      active = false;
    };
  }, [flashcards, events]);

  return details;
}
