import { useMemo } from 'react';

import { useDeviceDependencies } from '../database/useDeviceDependencies';
import type { EventSeriesService } from './eventSeries';
import { createEventSeriesService } from './eventSeries';

/** Eventos recorrentes ligados ao banco do aparelho. */
export function useEventSeriesService(): EventSeriesService {
  const deps = useDeviceDependencies();
  return useMemo(() => createEventSeriesService(deps), [deps]);
}
