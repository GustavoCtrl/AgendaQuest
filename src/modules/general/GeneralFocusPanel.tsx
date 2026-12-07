import { StatusActions } from '@/components/agenda/StatusActions';
import type { FocusPanelProps } from '@/core/modules/types';

/** Painel do módulo Geral no Modo Foco: só a situação do evento (Concluir, Pular, Reabrir). */
export function GeneralFocusPanel({ event, onEventChange }: FocusPanelProps) {
  return <StatusActions event={event} onEventChange={onEventChange} />;
}
