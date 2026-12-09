import type { AgendaEvent } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { XpAward } from '@/core/gamification/xpRules';
import { XP_AMOUNTS } from '@/core/gamification/xpRules';

import { createStudySessionContentRepository } from './studySessionContentRepository';
import { createStudySessionRepository } from './studySessionRepository';

/**
 * XP de Intelecto ao concluir um bloco de estudo (Passo 11): o estudo, o Resumo em Branco e a
 * explicação Feynman. Hoje os dois textos são obrigatórios para concluir; a conferência fica para
 * dados antigos ou importados.
 */
export async function studyXpRewards(
  deps: RepositoryDependencies,
  event: AgendaEvent,
): Promise<XpAward[]> {
  if (event.moduleType !== 'study' || event.kind !== 'study_block') return [];
  const session = await createStudySessionRepository(deps).getByEventId(event.id);
  if (session === null || session.studiedAt === null) return [];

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
