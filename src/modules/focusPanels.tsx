import type { ComponentType } from 'react';

import type { ModuleType } from '@/core/agenda/types';
import type { FocusPanelProps } from '@/core/modules/types';

import { GeneralFocusPanel } from './general/GeneralFocusPanel';
import { BodyCheckFocusPanel } from './health/BodyCheckFocusPanel';
import { WorkoutFocusPanel } from './health/WorkoutFocusPanel';
import { ReviewFocusPanel } from './study/ReviewFocusPanel';
import { StudyFocusPanel } from './study/StudyFocusPanel';
import { UpcomingToolsPanel } from './UpcomingToolsPanel';

/** Saúde: treino e medidas corporais. */
function HealthFocusPanel(props: FocusPanelProps) {
  return props.event.kind === 'workout' ? (
    <WorkoutFocusPanel {...props} />
  ) : (
    <BodyCheckFocusPanel {...props} />
  );
}

/** Estudo: bloco de estudo e revisão de flashcards; a Prática Mista ainda não tem painel. */
function StudyPanel(props: FocusPanelProps) {
  switch (props.event.kind) {
    case 'study_block':
      return <StudyFocusPanel {...props} />;
    case 'review':
      return <ReviewFocusPanel {...props} />;
    default:
      return <UpcomingToolsPanel {...props} />;
  }
}

/** Ferramentas de cada módulo no Modo Foco (spec 2, Tela 2). A tipagem exige um painel por módulo. */
const FOCUS_PANELS: Readonly<Record<ModuleType, ComponentType<FocusPanelProps>>> = {
  general: GeneralFocusPanel,
  health: HealthFocusPanel,
  study: StudyPanel,
};

/** Painel do módulo do evento. */
export function ModuleFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const Panel = FOCUS_PANELS[event.moduleType];
  return <Panel event={event} onEventChange={onEventChange} />;
}
