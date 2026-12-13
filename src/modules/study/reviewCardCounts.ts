import type { AgendaEvent, EventId } from '@/core/agenda/types';
import type { EpochMs } from '@/core/types/primitives';

import { reviewDueBefore } from './reviewService';

/** As revisões abertas da lista, com o limite de vencimento de cada uma (para dueCounts). */
export function reviewCountRequests(
  events: readonly AgendaEvent[],
  now: EpochMs,
): { readonly eventId: EventId; readonly dueBefore: EpochMs }[] {
  return events
    .filter(
      (event) =>
        event.moduleType === 'study' &&
        event.kind === 'review' &&
        (event.status === 'scheduled' || event.status === 'in_progress'),
    )
    .map((event) => ({ eventId: event.id, dueBefore: reviewDueBefore(event.startAt, now) }));
}
