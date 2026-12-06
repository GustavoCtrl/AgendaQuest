import type { ComponentType } from 'react';

import type { ModuleType } from '@/core/agenda/types';
import type { FocusPanelProps } from '@/core/modules/types';

import { GeneralFocusPanel } from './general/GeneralFocusPanel';
import { UpcomingToolsPanel } from './UpcomingToolsPanel';

/**
 * Ferramentas de cada módulo no Modo Foco (spec 2, Tela 2). A tipagem exige um painel por módulo.
 * Saúde e Estudo ganham os painéis de verdade nos Passos 7 e 8.
 */
const FOCUS_PANELS: Readonly<Record<ModuleType, ComponentType<FocusPanelProps>>> = {
  general: GeneralFocusPanel,
  health: UpcomingToolsPanel,
  study: UpcomingToolsPanel,
};

/** Painel do módulo do evento. */
export function ModuleFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const Panel = FOCUS_PANELS[event.moduleType];
  return <Panel event={event} onEventChange={onEventChange} />;
}
