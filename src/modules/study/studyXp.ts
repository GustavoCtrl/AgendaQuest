import { isSameDay } from '@/core/agenda/calendar';
import type { AgendaEvent } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { XpAward } from '@/core/gamification/xpRules';
import { XP_AMOUNTS } from '@/core/gamification/xpRules';

import { createReviewLogRepository } from './reviewLogRepository';
import { createStudySessionContentRepository } from './studySessionContentRepository';
import { createStudySessionRepository } from './studySessionRepository';

/**
 * XP de Intelecto ao concluir um evento de Estudo.
 * - Bloco de estudo (Passo 11): o estudo, o Resumo em Branco e a explicação Feynman. Hoje os dois
 *   textos são obrigatórios para concluir; a conferência fica para dados antigos ou importados.
 * - Revisão (Passo 13): +10 concluída no dia marcado, +5 depois, desde que tenha pelo menos 1 card
 *   respondido.
 */
export async function studyXpRewards(
  deps: RepositoryDependencies,
  event: AgendaEvent,
): Promise<XpAward[]> {
  if (event.moduleType !== 'study' || event.status !== 'completed') return [];
  if (event.kind !== 'study_block' && event.kind !== 'review') return [];
  const session = await createStudySessionRepository(deps).getByEventId(event.id);
  if (session === null || session.studiedAt === null) return [];

  if (event.kind === 'review') {
    const { answered } = await createReviewLogRepository(deps).tally(session.id);
    if (answered === 0) return [];
    return isSameDay(event.startAt, event.completedAt)
      ? [{ attribute: 'intellect', amount: XP_AMOUNTS.reviewOnTime, sourceType: 'review_on_time' }]
      : [{ attribute: 'intellect', amount: XP_AMOUNTS.reviewLate, sourceType: 'review_late' }];
  }

  const awards: XpAward[] = [
    { attribute: 'intellect', amount: XP_AMOUNTS.studyCompleted, sourceType: 'study_completed' },
  ];
  const content = await createStudySessionContentRepository(deps).get(session.id);
  if (content !== null && content.blankSummary.trim() !== '') {
    awards.push({
      attribute: 'intellect',
      amount: XP_AMOUNTS.blankSummary,
      sourceType: 'blank_summary',
    });
  }
  if (content !== null && content.feynmanExplanation.trim() !== '') {
    awards.push({
      attribute: 'intellect',
      amount: XP_AMOUNTS.feynmanExplanation,
      sourceType: 'feynman_explanation',
    });
  }
  return awards;
}
