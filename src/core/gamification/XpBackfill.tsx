import { useEffect, useEffectEvent } from 'react';

import { useDeviceDependencies } from '../database/useDeviceDependencies';
import { createSettingsRepository } from '../settings/settingsRepository';
import { backfillEventXp } from './eventXpBackfill';
import { useXpRewards } from './XpRewardsProvider';

/**
 * Dá o XP retroativo uma única vez, logo depois de abrir (abaixo do DatabaseProvider e do
 * XpRewardsProvider). Falha não incomoda ninguém: tenta de novo na próxima abertura.
 */
export function XpBackfill() {
  const deps = useDeviceDependencies();
  const rewards = useXpRewards();

  const runOnce = useEffectEvent(async () => {
    const settings = createSettingsRepository(deps);
    if ((await settings.get('xp.backfilledAt')) !== null) return;
    await backfillEventXp(deps, rewards);
    await settings.set('xp.backfilledAt', deps.clock.now());
  });

  useEffect(() => {
    runOnce().catch((error: unknown) => {
      // Só em desenvolvimento: o usuário não precisa saber, mas quem programa precisa.
      if (__DEV__) console.warn('XP retroativo falhou', error);
    });
  }, []);

  return null;
}
