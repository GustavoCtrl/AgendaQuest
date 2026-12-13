import { startOfDay } from '@/core/agenda/calendar';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent } from '@/core/agenda/types';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { EpochMs } from '@/core/types/primitives';

import { createFlashcardRepository } from './flashcardRepository';
import { dueDay } from './spacedRepetition';
import { createStudySessionRepository } from './studySessionRepository';
import { createStudyTopicRepository } from './topicRepository';
import type { StudyTopicId } from './types';

/** Duração do evento de revisão (spec 3.2: micro-eventos de 10 a 15 minutos). */
export const REVIEW_DURATION_MS = 15 * 60 * 1000;

/** Título do evento de revisão marcado pelo app. */
export function reviewTitle(topicTitle: string): string {
  return `Revisão: ${topicTitle}`;
}

/**
 * O que aconteceu com a próxima revisão do tópico:
 * - created: o app marcou uma revisão nova;
 * - moved: a revisão pendente foi para a data do card que vence primeiro;
 * - kept: já havia revisão pendente e ela ficou onde estava (você a moveu, ela é de hoje ou de
 *   antes, ou já está na data certa);
 * - none: o tópico não tem card para revisar (ou foi excluído), ou criar não era permitido.
 */
export type ReviewPlanChange = 'created' | 'moved' | 'kept' | 'none';

export interface ReviewPlan {
  readonly change: ReviewPlanChange;
  /** A revisão pendente do tópico depois do plano; null = nenhuma. */
  readonly event: AgendaEvent | null;
}

export const NO_REVIEW_PLAN: ReviewPlan = { change: 'none', event: null };

export interface ReviewPlanOptions {
  /** Instante cujo horário a revisão nova recebe (o do bloco de estudo, ou o da revisão anterior). */
  readonly anchorAt: EpochMs;
  /** A revisão nova é dado de demonstração (como o evento que a originou). */
  readonly isDemo: boolean;
  /**
   * false = só move a revisão pendente, nunca cria (ex.: card criado num bloco ainda aberto: a
   * revisão nasce quando o bloco for concluído).
   */
  readonly createIfMissing: boolean;
}

/** Horário (desde a meia-noite local) de `instant` aplicado ao dia `day`. */
function atTimeOf(day: EpochMs, instant: EpochMs): EpochMs {
  return day + (instant - startOfDay(instant));
}

/**
 * Deixa o tópico com uma revisão pendente na data do card que vence primeiro (Passo 13, decisão 2).
 * Nunca antes de amanhã: quem acabou de estudar, revisar ou pular revisa no dia seguinte.
 * - Sem revisão pendente: cria "Revisão: ‹tópico›", 15 min, no horário de `anchorAt`.
 * - Com revisão pendente marcada pelo app e ainda num dia futuro: move para a data certa,
 *   mantendo o horário e a duração dela.
 * - Revisão que você moveu (o início não é mais o que o app deu), ou de hoje ou de antes: fica.
 * Roda dentro da transação de quem chama (concluir, pular, criar card...).
 */
export async function planNextReview(
  deps: RepositoryDependencies,
  topicId: StudyTopicId,
  options: ReviewPlanOptions,
): Promise<ReviewPlan> {
  const topic = await createStudyTopicRepository(deps).getById(topicId);
  if (topic === null) return NO_REVIEW_PLAN;
  const earliest = await createFlashcardRepository(deps).earliestDue(topicId);
  const events = createEventRepository(deps);
  const sessions = createStudySessionRepository(deps);
  const pending = await sessions.pendingReview(topicId);
  const pendingEvent = pending === null ? null : await events.getById(pending.eventId);
  if (earliest === null) {
    return { change: pendingEvent === null ? 'none' : 'kept', event: pendingEvent };
  }

  const now = deps.clock.now();
  const tomorrow = dueDay(now, 1);
  const targetDay = Math.max(startOfDay(earliest), tomorrow);

  if (pending !== null && pendingEvent !== null) {
    const pendingDay = startOfDay(pendingEvent.startAt);
    const movable =
      pending.plannedAt === pendingEvent.startAt &&
      pendingDay > startOfDay(now) &&
      pendingDay !== targetDay;
    if (!movable) return { change: 'kept', event: pendingEvent };

    const startAt = atTimeOf(targetDay, pendingEvent.startAt);
    const moved = await events.update(pendingEvent.id, {
      startAt,
      endAt: startAt + (pendingEvent.endAt - pendingEvent.startAt),
    });
    await sessions.setReviewPlannedAt(pendingEvent.id, startAt);
    return { change: 'moved', event: moved };
  }
  if (!options.createIfMissing) return NO_REVIEW_PLAN;

  const startAt = atTimeOf(targetDay, options.anchorAt);
  const created = await events.create({
    moduleType: 'study',
    kind: 'review',
    title: reviewTitle(topic.title),
    startAt,
    endAt: startAt + REVIEW_DURATION_MS,
    isDemo: options.isDemo,
  });
  await sessions.createForReview(created.id, topicId, startAt);
  return { change: 'created', event: created };
}
