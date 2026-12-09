import type { ModuleXpRewards } from '@/core/gamification/eventXp';

import { healthXpRewards } from './health/healthXp';
import { studyXpRewards } from './study/studyXp';

/**
 * O XP que cada módulo acrescenta à Disciplina ao concluir um evento, entregue ao núcleo pela raiz
 * do app (XpRewardsProvider). Geral não tem extra.
 */
export const moduleXpRewards: ModuleXpRewards = async (deps, event) => {
  switch (event.moduleType) {
    case 'health':
      return healthXpRewards(deps, event);
    case 'study':
      return studyXpRewards(deps, event);
    case 'general':
      return [];
  }
};
