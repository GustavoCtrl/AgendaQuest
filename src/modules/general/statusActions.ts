import type { EventStatus } from '@/core/agenda/types';

/**
 * Ações do Modo Foco de um evento Geral. Não há "Iniciar": "em andamento" fica para módulos com
 * timer (Estudo e, talvez, Saúde). Reabrir é o desfazer de Concluir e de Pular.
 */
export type GeneralAction = 'complete' | 'skip' | 'reopen';

/** Situação que cada ação grava. */
export const GENERAL_ACTION_STATUS: Readonly<Record<GeneralAction, EventStatus>> = {
  complete: 'completed',
  skip: 'skipped',
  reopen: 'scheduled',
};

/**
 * Ações disponíveis em cada situação, na ordem dos botões (a principal primeiro).
 * Um evento Geral não chega a "em andamento" pela interface; se chegar (ex.: dado antigo ou
 * importado), ele ainda está aberto e oferece as mesmas ações de "agendado".
 */
export function generalActions(status: EventStatus): readonly GeneralAction[] {
  switch (status) {
    case 'scheduled':
    case 'in_progress':
      return ['complete', 'skip'];
    case 'completed':
    case 'skipped':
      return ['reopen'];
  }
}
