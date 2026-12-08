import type { ReactNode } from 'react';
import { createContext, use } from 'react';

import type { SeriesModuleHooks } from './eventSeries';

const SeriesHooksContext = createContext<SeriesModuleHooks | null>(null);

/**
 * Ganchos dos módulos para as séries (src/modules/seriesHooks), entregues pela raiz do app: o
 * núcleo cria e divide séries sem importar os módulos.
 */
export function SeriesHooksProvider({
  hooks,
  children,
}: {
  readonly hooks: SeriesModuleHooks;
  readonly children: ReactNode;
}) {
  return <SeriesHooksContext value={hooks}>{children}</SeriesHooksContext>;
}

/** Sem provedor é erro de montagem: repetições de estudo nasceriam sem sessão. */
export function useSeriesHooks(): SeriesModuleHooks {
  const hooks = use(SeriesHooksContext);
  if (hooks === null)
    throw new Error('useSeriesHooks: SeriesHooksProvider ausente na raiz do app.');
  return hooks;
}
