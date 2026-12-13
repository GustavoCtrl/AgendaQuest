import { addDays, startOfDay } from '@/core/agenda/calendar';
import { formatDayTitle, formatTime } from '@/core/agenda/format';
import type { EpochMs } from '@/core/types/primitives';

import type { ReviewTally } from './reviewLogRepository';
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

/** "1 card", "5 cards": o que a revisão tem por responder (cartão da agenda). */
export function cardCountText(count: number): string {
  return count === 1 ? '1 card' : `${count} cards`;
}

const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;

/** Quando o card volta, no botão da nota: "1 d", "25 d", "2 meses", "1 ano". */
export function intervalText(days: number): string {
  if (days < 2 * DAYS_PER_MONTH) return `${days} d`;
  if (days < DAYS_PER_YEAR) return `${Math.round(days / DAYS_PER_MONTH)} meses`;
  const years = Math.round(days / DAYS_PER_YEAR);
  return years === 1 ? '1 ano' : `${years} anos`;
}

/** "Lembrou 6 de 7" (cada card conta pela primeira resposta); null = nada respondido. */
export function rememberedText(tally: ReviewTally): string | null {
  if (tally.answered === 0) return null;
  return `Lembrou ${tally.remembered} de ${tally.answered}`;
}
