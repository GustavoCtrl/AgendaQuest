import { addDays, startOfDay } from '@/core/agenda/calendar';
import { formatDayTitle, formatTime } from '@/core/agenda/format';
import type { EpochMs } from '@/core/types/primitives';

import type { ReviewPlan } from './reviewPlanner';
import type { Flashcard } from './types';

/** Limite de cada lado do card: um card é uma pergunta e uma resposta curtas. */
export const MAX_CARD_TEXT = 2_000;

/** Aviso discreto ao concluir um bloco cujo tópico não tem cards (Passo 13, decisão 3). */
export const NO_CARDS_HINT = 'Crie cards para ganhar revisões automáticas deste tópico.';

/** Dica da seção enquanto o bloco está aberto: a revisão nasce ao concluir. */
export const OPEN_BLOCK_HINT =
  'Uma pergunta na frente, a resposta no verso. Ao concluir o bloco, a revisão destes cards entra na agenda.';

/** "hoje", "amanhã" ou "seg., 21 de dez." */
export function relativeDayText(instant: EpochMs, now: EpochMs): string {
  const day = startOfDay(instant);
  const today = startOfDay(now);
  if (day === today) return 'hoje';
  if (day === addDays(today, 1)) return 'amanhã';
  return formatDayTitle(day);
}

/** "amanhã, 19:00" */
export function dayAndTimeText(instant: EpochMs, now: EpochMs): string {
  return `${relativeDayText(instant, now)}, ${formatTime(instant)}`;
}

/** Quando o card volta: "Revisa amanhã", "Revisa em seg., 21 de dez.", "Dominado". */
export function cardScheduleText(card: Flashcard, now: EpochMs): string {
  if (card.state === 'mastered') return 'Dominado';
  if (card.state === 'archived') return 'Arquivado';
  if (card.nextReviewAt === null) return 'Sem revisão marcada';
  if (startOfDay(card.nextReviewAt) <= startOfDay(now)) return 'Revisa hoje';
  const day = relativeDayText(card.nextReviewAt, now);
  return day === 'amanhã' ? 'Revisa amanhã' : `Revisa em ${day}`;
}

/** O que aconteceu com a revisão do tópico; null = nada a dizer. */
export function reviewPlanText(plan: ReviewPlan, now: EpochMs): string | null {
  if (plan.event === null) return null;
  const when = dayAndTimeText(plan.event.startAt, now);
  switch (plan.change) {
    case 'created':
      return `Revisão marcada para ${when}.`;
    case 'moved':
      return `Revisão movida para ${when}.`;
    case 'kept':
      return `Próxima revisão: ${when}.`;
    case 'none':
      return null;
  }
}
