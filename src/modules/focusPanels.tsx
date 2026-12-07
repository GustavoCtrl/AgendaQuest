import type { ComponentType } from 'react';

import type { ModuleType } from '@/core/agenda/types';
import type { FocusPanelProps } from '@/core/modules/types';

import { GeneralFocusPanel } from './general/GeneralFocusPanel';
import { WorkoutFocusPanel } from './health/WorkoutFocusPanel';
import { UpcomingToolsPanel } from './UpcomingToolsPanel';

/** Saúde: treino já tem painel; acompanhamento corporal ganha o seu num passo próprio. */
function HealthFocusPanel(props: FocusPanelProps) {
  return props.event.kind === 'workout' ? (
    <WorkoutFocusPanel {...props} />
  ) : (
    <UpcomingToolsPanel {...props} />
  );
}

/**
 * Ferramentas de cada módulo no Modo Foco (spec 2, Tela 2). A tipagem exige um painel por módulo.
 * Estudo ganha o painel de verdade no Passo 8.
 */
const FOCUS_PANELS: Readonly<Record<ModuleType, ComponentType<FocusPanelProps>>> = {
  general: GeneralFocusPanel,
  health: HealthFocusPanel,
  study: UpcomingToolsPanel,
};

/** Painel do módulo do evento. */
export function ModuleFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const Panel = FOCUS_PANELS[event.moduleType];
  return <Panel event={event} onEventChange={onEventChange} />;
}
