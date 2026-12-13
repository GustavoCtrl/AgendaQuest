import { addDays, startOfDay } from '@/core/agenda/calendar';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, EventId, EventStatus } from '@/core/agenda/types';
import type { SqlDatabase } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { ValidationError } from '@/core/errors';
import type { XpChange } from '@/core/gamification/eventXp';
import type { EpochMs } from '@/core/types/primitives';
import { NO_XP_CHANGE, settleEventXp } from '@/core/gamification/eventXp';

import { createFlashcardRepository } from './flashcardRepository';
import type { ReviewTally } from './reviewLogRepository';
import { createReviewLogRepository } from './reviewLogRepository';
import type { ReviewPlan } from './reviewPlanner';
import { NO_REVIEW_PLAN, planNextReview } from './reviewPlanner';
import { schedule } from './spacedRepetition';
import type { StudySessionRepository } from './studySessionRepository';
import { createStudySessionRepository } from './studySessionRepository';
import { studyXpRewards } from './studyXp';
import { createStudyTopicRepository } from './topicRepository';
import type { Flashcard, FlashcardId, ReviewRating, StudySession, StudyTopic } from './types';
import { REVIEW_RATING } from './types';

export interface ReviewDetails {
  readonly event: AgendaEvent;
  readonly session: StudySession;
  /** null = o tópico foi excluído depois. */
  readonly topic: StudyTopic | null;
  /** Cards ainda por responder nesta revisão, do vencimento mais antigo ao mais novo. */
  readonly cards: readonly Flashcard[];
  /** Cards errados nesta revisão e ainda não acertados: voltam no fim da fila ao retomar. */
  readonly retry: readonly Flashcard[];
  /** Respostas já dadas nesta revisão (a tela retoma de onde parou). */
  readonly tally: ReviewTally;
}

export interface RatedCard {
  readonly card: Flashcard;
  /** O evento como ficou: a primeira resposta o passa para "em andamento". */
  readonly event: AgendaEvent;
}

export interface ReviewState {
  readonly event: AgendaEvent;
  readonly session: StudySession;
  /** XP ganho (Concluir) ou removido (Reabrir) nesta ação. */
  readonly xp: XpChange;
  /** A próxima revisão do tópico (Concluir e Pular); NO_REVIEW_PLAN nas outras ações. */
  readonly review: ReviewPlan;
}

export interface ReviewService {
  /** Evento, tópico e cards da revisão. null = o evento não é uma revisão com sessão. */
  details(eventId: EventId): Promise<ReviewDetails | null>;
  /**
   * Responde um card numa transação: grava a resposta no histórico e o novo agendamento do card.
   * null = a revisão não existe mais. Lança ValidationError: status/locked se a revisão já foi
   * concluída ou pulada; cardId/invalid se o card não existe, é de outro tópico ou está arquivado.
   */
  rate(
    eventId: EventId,
    cardId: FlashcardId,
    rating: ReviewRating,
    responseMs: number | null,
  ): Promise<RatedCard | null>;
  /**
   * Concluir numa transação: marca a sessão como feita, o evento como concluído, dá o XP e marca a
   * próxima revisão do tópico. Lança ValidationError (status/locked) se a revisão não está aberta.
   */
  conclude(eventId: EventId): Promise<ReviewState | null>;
  /**
   * Pular: os cards continuam vencidos e a próxima revisão vai para amanhã (ou depois). Lança
   * ValidationError (status/locked) se a revisão não está aberta.
   */
  skip(eventId: EventId): Promise<ReviewState | null>;
  /**
   * Reabrir uma revisão concluída ou pulada: o XP sai; as respostas ficam (o histórico não se
   * apaga). Volta a "em andamento" se já tem respostas, senão a "agendado".
   */
  reopen(eventId: EventId): Promise<ReviewState | null>;
}

/**
 * Até quando (exclusivo) um card precisa vencer para entrar na revisão: o fim do dia dela, ou o fim
 * de hoje se ela ficou para trás.
 */
export function reviewDueBefore(startAt: EpochMs, now: EpochMs): EpochMs {
  return addDays(startOfDay(Math.max(startAt, now)), 1);
}

function isOpen(event: AgendaEvent, session: StudySession): boolean {
  const open = event.status === 'scheduled' || event.status === 'in_progress';
  return open && session.studiedAt === null;
}

export function createReviewService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
): ReviewService {
  const { db } = deps;

  /** Roda `work` numa transação com a revisão; null se o evento não é uma revisão com sessão. */
  function withReview<T>(
    eventId: EventId,
    work: (review: {
      readonly event: AgendaEvent;
      readonly session: StudySession;
      readonly sessions: StudySessionRepository;
      readonly scoped: RepositoryDependencies;
      /** Muda a situação e acerta o XP na mesma transação. */
      readonly setStatus: (
        status: EventStatus,
      ) => Promise<{ event: AgendaEvent | null; xp: XpChange }>;
    }) => Promise<T>,
  ): Promise<T | null> {
    return db.transaction(async (tx) => {
      const scoped = { ...deps, db: tx };
      const events = createEventRepository(scoped);
      const sessions = createStudySessionRepository(scoped);
      const event = await events.getById(eventId);
      if (event === null || event.moduleType !== 'study' || event.kind !== 'review') return null;
      const session = await sessions.getByEventId(eventId);
      if (session === null) return null;
      const setStatus = async (status: EventStatus) => {
        const changed = await events.setStatus(eventId, status);
        if (changed === null) return { event: null, xp: NO_XP_CHANGE };
        return { event: changed, xp: await settleEventXp(scoped, changed, studyXpRewards) };
      };
      return work({ event, session, sessions, scoped, setStatus });
    });
  }

  /** A próxima revisão do tópico, no horário desta. */
  function planAfter(scoped: RepositoryDependencies, event: AgendaEvent, session: StudySession) {
    if (session.topicId === null) return Promise.resolve(NO_REVIEW_PLAN);
    return planNextReview(scoped, session.topicId, {
      anchorAt: event.startAt,
      isDemo: event.isDemo,
      createIfMissing: true,
    });
  }

  return {
    async details(eventId) {
      const event = await createEventRepository(deps).getById(eventId);
      if (event === null || event.moduleType !== 'study' || event.kind !== 'review') return null;
      const session = await createStudySessionRepository(deps).getByEventId(eventId);
      if (session === null) return null;
      const tally = await createReviewLogRepository(deps).tally(session.id);
      if (session.topicId === null) {
        return { event, session, topic: null, cards: [], retry: [], tally };
      }

      const topic = await createStudyTopicRepository(deps).getById(session.topicId);
      if (topic === null) return { event, session, topic, cards: [], retry: [], tally };
      const flashcards = createFlashcardRepository(deps);
      const cards = await flashcards.dueForReview(
        topic.id,
        reviewDueBefore(event.startAt, deps.clock.now()),
        session.id,
      );
      const retry = await flashcards.retryForReview(session.id);
      return { event, session, topic, cards, retry, tally };
    },

    rate(eventId, cardId, rating, responseMs) {
      if (!Object.values(REVIEW_RATING).includes(rating)) {
        throw new ValidationError([{ field: 'rating', rule: 'invalid' }]);
      }
      return withReview(eventId, async ({ event, session, scoped, setStatus }) => {
        if (!isOpen(event, session)) {
          throw new ValidationError([{ field: 'status', rule: 'locked' }]);
        }
        const cards = createFlashcardRepository(scoped);
        const card = await cards.getById(cardId);
        if (card === null || card.topicId !== session.topicId || card.state === 'archived') {
          throw new ValidationError([{ field: 'cardId', rule: 'invalid' }]);
        }

        const now = deps.clock.now();
        const next = schedule(card, rating, now);
        await createReviewLogRepository(scoped).append({
          flashcardId: card.id,
          sessionId: session.id,
          rating,
          reviewedAt: now,
          dueAt: card.nextReviewAt,
          prevIntervalDays: card.intervalDays,
          newIntervalDays: next.intervalDays,
          prevEaseFactor: card.easeFactor,
          newEaseFactor: next.easeFactor,
          responseMs: responseMs === null ? null : Math.max(0, Math.round(responseMs)),
        });
        const updated = await cards.applySchedule(card.id, next);
        const changed = event.status === 'scheduled' ? await setStatus('in_progress') : { event };
        if (updated === null || changed.event === null) return null;
        return { card: updated, event: changed.event };
      });
    },

    conclude(eventId) {
      return withReview(eventId, async ({ event, session, sessions, scoped, setStatus }) => {
        if (!isOpen(event, session)) {
          throw new ValidationError([{ field: 'status', rule: 'locked' }]);
        }
        const concluded = await sessions.conclude(eventId, (event.endAt - event.startAt) / 1000);
        const { event: changed, xp } = await setStatus('completed');
        if (concluded === null || changed === null) return null;
        return {
          event: changed,
          session: concluded,
          xp,
          review: await planAfter(scoped, event, session),
        };
      });
    },

    skip(eventId) {
      return withReview(eventId, async ({ event, session, scoped, setStatus }) => {
        if (!isOpen(event, session)) {
          throw new ValidationError([{ field: 'status', rule: 'locked' }]);
        }
        const { event: changed, xp } = await setStatus('skipped');
        if (changed === null) return null;
        return { event: changed, session, xp, review: await planAfter(scoped, event, session) };
      });
    },

    reopen(eventId) {
      return withReview(eventId, async ({ session, sessions, scoped, setStatus }) => {
        const current = session.studiedAt === null ? session : await sessions.unconclude(eventId);
        if (current === null) return null;
        const { answered } = await createReviewLogRepository(scoped).tally(current.id);
        const { event: changed, xp } = await setStatus(answered > 0 ? 'in_progress' : 'scheduled');
        if (changed === null) return null;
        return { event: changed, session: current, xp, review: NO_REVIEW_PLAN };
      });
    },
  };
}
