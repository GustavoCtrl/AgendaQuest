import type { EventStatus } from '@/core/agenda/types';

/** Nome de cada situação do evento, como aparece no cartão e no Modo Foco. */
export const EVENT_STATUS_LABEL: Readonly<Record<EventStatus, string>> = {
  scheduled: 'Agendado',
  in_progress: 'Em andamento',
  completed: 'Concluído',
  skipped: 'Pulado',
};
