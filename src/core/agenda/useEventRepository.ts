import { useMemo } from 'react';

import { useDatabase } from '../database/DatabaseProvider';
import { deviceIdGenerator } from '../ids/deviceIdGenerator';
import { systemClock } from '../time/clock';
import type { EventRepository } from './eventRepository';
import { createEventRepository } from './eventRepository';

/** Repositório de eventos ligado ao banco do aparelho, relógio do sistema e gerador de IDs nativo. */
export function useEventRepository(): EventRepository {
  const db = useDatabase();
  return useMemo(
    () => createEventRepository({ db, clock: systemClock, ids: deviceIdGenerator }),
    [db],
  );
}
