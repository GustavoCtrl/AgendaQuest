import type { EventStatus } from './types';

/**
 * Ações de situação no Modo Foco (Geral e Treino). Não há "Iniciar": "em andamento" fica para
 * módulos com timer (Estudo). Reabrir é o desfazer de Concluir e de Pular.
 */
export type StatusAction = 'complete' | 'skip' | 'reopen';

/** Situação que cada ação grava. */
export const STATUS_ACTION_TARGET: Readonly<Record<StatusAction, EventStatus>> = {
  complete: 'completed',
  skip: 'skipped',
  reopen: 'scheduled',
};

/**
 * Ações disponíveis em cada situação, na ordem dos botões (a principal primeiro).
 * Esses eventos não chegam a "em andamento" pela interface; se chegar (ex.: dado antigo ou
 * importado), ele ainda está aberto e oferece as mesmas ações de "agendado".
 */
export function statusActions(status: EventStatus): readonly StatusAction[] {
  switch (status) {
    case 'scheduled':
    case 'in_progress':
      return ['complete', 'skip'];
    case 'completed':
    case 'skipped':
      return ['reopen'];
  }
}
