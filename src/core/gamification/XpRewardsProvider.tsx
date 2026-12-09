import type { ReactNode } from 'react';
import { createContext, use } from 'react';

import type { ModuleXpRewards } from './eventXp';

const XpRewardsContext = createContext<ModuleXpRewards | null>(null);

/**
 * XP de cada módulo (src/modules/xpRewards), entregue pela raiz do app: o núcleo dá XP ao concluir
 * sem importar os módulos.
 */
export function XpRewardsProvider({
  rewards,
  children,
}: {
  readonly rewards: ModuleXpRewards;
  readonly children: ReactNode;
}) {
  return <XpRewardsContext value={rewards}>{children}</XpRewardsContext>;
}

/** Sem provedor é erro de montagem: treinos e estudos seriam concluídos sem o XP do módulo. */
export function useXpRewards(): ModuleXpRewards {
  const rewards = use(XpRewardsContext);
  if (rewards === null) throw new Error('useXpRewards: XpRewardsProvider ausente na raiz do app.');
  return rewards;
}
