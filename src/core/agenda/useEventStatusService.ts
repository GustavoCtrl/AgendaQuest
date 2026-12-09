import { useMemo } from 'react';

import { useDeviceDependencies } from '../database/useDeviceDependencies';
import { useXpRewards } from '../gamification/XpRewardsProvider';
import type { EventStatusService } from './eventStatusService';
import { createEventStatusService } from './eventStatusService';

/** Situação do evento + XP, no banco do aparelho. */
export function useEventStatusService(): EventStatusService {
  const deps = useDeviceDependencies();
  const rewards = useXpRewards();
  return useMemo(() => createEventStatusService(deps, rewards), [deps, rewards]);
}
