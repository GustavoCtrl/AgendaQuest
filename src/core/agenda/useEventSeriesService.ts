import { useMemo } from 'react';

import { useDeviceDependencies } from '../database/useDeviceDependencies';
import type { EventSeriesService } from './eventSeries';
import { createEventSeriesService } from './eventSeries';
import { useSeriesHooks } from './SeriesHooksProvider';

/** Eventos recorrentes ligados ao banco do aparelho e aos ganchos dos módulos. */
export function useEventSeriesService(): EventSeriesService {
  const deps = useDeviceDependencies();
  const hooks = useSeriesHooks();
  return useMemo(() => createEventSeriesService(deps, hooks), [deps, hooks]);
}
