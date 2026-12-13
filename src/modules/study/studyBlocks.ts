import type { EventPatch, EventRepository, NewEventInput } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { SeriesModuleHooks, SeriesScope } from '@/core/agenda/eventSeries';
import { createEventSeriesService } from '@/core/agenda/eventSeries';
import type { RecurrenceRule } from '@/core/agenda/recurrence';
import type { AgendaEvent, EventId, EventStatus } from '@/core/agenda/types';
import type { SqlDatabase } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { ValidationError } from '@/core/errors';
import type { XpChange } from '@/core/gamification/eventXp';
import { NO_XP_CHANGE, settleEventXp } from '@/core/gamification/eventXp';

import type { StudySessionRepository } from './studySessionRepository';
import { attachStudySeries } from './studySeries';
import { createStudySessionRepository } from './studySessionRepository';
import { createStudySubjectRepository } from './subjectRepository';
import type { StudyCaptureDraft } from './studyCapture';
import { captureIssues } from './studyCapture';
import type { StudySessionContentRepository } from './studySessionContentRepository';
import { createStudySessionContentRepository } from './studySessionContentRepository';
import type { ReviewPlan } from './reviewPlanner';
import { NO_REVIEW_PLAN, planNextReview } from './reviewPlanner';
import { studyXpRewards } from './studyXp';
import type { TopicHistory } from './studyTimer';
import { createStudyTopicRepository } from './topicRepository';
import type {
  StudySession,
  StudySessionContent,
  StudySubject,
  StudyTopic,
  StudyTopicId,
} from './types';

/** Disciplina e tópico de um bloco de estudo. */
export interface StudyTarget {
  readonly subject: StudySubject;
  readonly topic: StudyTopic;
}

/** Campos do evento; módulo e tipo são sempre Estudo · Bloco de estudo. */
export type NewStudyBlockEvent = Omit<NewEventInput, 'moduleType' | 'kind'>;

export interface StudyBlockDetails {
  readonly session: StudySession;
  /** null = o tópico (ou a disciplina) foi excluído depois. */
  readonly target: StudyTarget | null;
  /** Sessões concluídas antes no mesmo tópico (null quando não há tópico). */
  readonly history: TopicHistory | null;
}

/** Evento e sessão como ficaram no banco depois de uma ação do Modo Foco. */
export interface StudyBlockState {
  readonly event: AgendaEvent;
  readonly session: StudySession;
  /** XP ganho (Concluir) ou removido (Reabrir) nesta ação. */
  readonly xp: XpChange;
}

interface StatusResult {
  readonly event: AgendaEvent | null;
  readonly xp: XpChange;
}

/** Concluir também marca (ou move) a próxima revisão do tópico. */
export interface ConcludedStudyBlock extends StudyBlockState {
  /** change 'none' = o tópico não tem cards: a tela sugere criar. */
  readonly review: ReviewPlan;
}

export interface StartedStudyBlock extends StudyBlockState {
  /** Títulos dos blocos cujo cronômetro foi pausado para este começar. */
  readonly pausedTitles: readonly string[];
}

export interface StudyBlockService {
  /**
   * Cria o evento e a sessão do bloco numa transação: nunca fica evento de estudo sem sessão.
   * Lança ValidationError (campos do evento; topicId se o tópico não existir mais).
   */
  create(event: NewStudyBlockEvent, topicId: StudyTopicId): Promise<AgendaEvent>;
  /**
   * Atualiza o evento e, se mudou, o tópico, numa transação. null = o evento não existe mais.
   * Lança ValidationError: campos do evento, ou topicId/locked se a sessão já foi concluída.
   */
  update(eventId: EventId, patch: EventPatch, topicId: StudyTopicId): Promise<AgendaEvent | null>;
  /**
   * Bloco recorrente: a série guarda o tópico e cada repetição nasce com a sua sessão. Devolve a
   * primeira repetição. Lança ValidationError (evento, regra, topicId).
   */
  createSeries(
    event: NewStudyBlockEvent,
    rule: RecurrenceRule,
    topicId: StudyTopicId,
  ): Promise<AgendaEvent>;
  /**
   * Edita uma repetição: 'this' muda só ela (tópico incluído); 'following' começa uma série nova
   * a partir dela com `rule` e o tópico escolhido (null = deixa de repetir). null = não existe.
   * Lança ValidationError como update.
   */
  updateOccurrence(
    eventId: EventId,
    patch: EventPatch,
    rule: RecurrenceRule | null,
    topicId: StudyTopicId,
    scope: SeriesScope,
  ): Promise<AgendaEvent | null>;
  /** Sessão e alvo do bloco; null = o evento não tem sessão de estudo. */
  details(eventId: EventId): Promise<StudyBlockDetails | null>;
  /**
   * Iniciar/Retomar: liga o cronômetro, pausa o de outro bloco (um por vez) e passa o evento para
   * "em andamento". null = o evento (ou a sessão) não existe mais. Lança ValidationError
   * (status/locked) se o bloco já foi concluído ou pulado.
   */
  startTimer(eventId: EventId): Promise<StartedStudyBlock | null>;
  /** Pausar: soma o trecho em andamento ao tempo estudado. null = não existe mais. */
  pauseTimer(eventId: EventId): Promise<StudyBlockState | null>;
  /** Pular: pausa o cronômetro (o tempo fica guardado) e marca o evento como pulado. */
  skip(eventId: EventId): Promise<StudyBlockState | null>;
  /**
   * Reabrir um bloco pulado ou concluído: volta a "em andamento" se tem tempo cronometrado, senão a
   * "agendado". Concluído: desfaz a conclusão (a duração planejada sai; os textos ficam).
   */
  reopen(eventId: EventId): Promise<StudyBlockState | null>;
  /** Resumo, Feynman e âncoras gravados (null = nada escrito). Lido só ao abrir o bloco. */
  content(eventId: EventId): Promise<StudySessionContent | null>;
  /**
   * Autosave do rascunho. null = o bloco não existe mais. Lança ValidationError (status/locked) se
   * o bloco já foi concluído: o texto concluído só muda depois de Reabrir.
   */
  saveDraft(eventId: EventId, draft: StudyCaptureDraft): Promise<StudySessionContent | null>;
  /**
   * Concluir numa transação: grava os textos, para o cronômetro, marca a sessão como estudada
   * (sem tempo cronometrado vale a duração planejada do evento), o evento como concluído, dá o XP
   * e marca a próxima revisão do tópico (Passo 13; nada se o tópico não tiver cards).
   * Lança ValidationError: blankSummary/feynmanExplanation required, ou status/locked se o bloco
   * não está aberto.
   */
  conclude(eventId: EventId, draft: StudyCaptureDraft): Promise<ConcludedStudyBlock | null>;
}

export function createStudyBlockService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
  seriesHooks: SeriesModuleHooks,
): StudyBlockService {
  const { db } = deps;
  const series = createEventSeriesService(deps, seriesHooks);

  /**
   * Troca o tópico da sessão do bloco, se mudou. Devolve se trocou. Lança ValidationError
   * (topicId/locked) se a sessão já foi concluída.
   */
  async function changeTopic(
    scoped: RepositoryDependencies,
    eventId: EventId,
    topicId: StudyTopicId,
  ): Promise<boolean> {
    const sessions = createStudySessionRepository(scoped);
    const session = await sessions.getByEventId(eventId);
    if (session === null || session.topicId === topicId) return false;
    if ((await sessions.changeTopic(eventId, topicId)) === null) {
      throw new ValidationError([{ field: 'topicId', rule: 'locked' }]);
    }
    return true;
  }

  /** Roda `work` numa transação com o evento e a sessão atuais; null se algum não existe. */
  function withBlock<T>(
    eventId: EventId,
    work: (block: {
      readonly event: AgendaEvent;
      readonly session: StudySession;
      readonly events: EventRepository;
      readonly sessions: StudySessionRepository;
      readonly contents: StudySessionContentRepository;
      /** Dependências da transação, para o que não está acima. */
      readonly scoped: RepositoryDependencies;
      /** Muda a situação e acerta o XP na mesma transação. */
      readonly setStatus: (status: EventStatus) => Promise<StatusResult>;
    }) => Promise<T>,
  ): Promise<T | null> {
    return db.transaction(async (tx) => {
      const scoped = { ...deps, db: tx };
      const events = createEventRepository(scoped);
      const sessions = createStudySessionRepository(scoped);
      const event = await events.getById(eventId);
      const session = event === null ? null : await sessions.getByEventId(eventId);
      if (event === null || session === null) return null;
      const contents = createStudySessionContentRepository(scoped);
      const setStatus = async (status: EventStatus): Promise<StatusResult> => {
        const changed = await events.setStatus(eventId, status);
        if (changed === null) return { event: null, xp: NO_XP_CHANGE };
        return { event: changed, xp: await settleEventXp(scoped, changed, studyXpRewards) };
      };
      return work({ event, session, events, sessions, contents, scoped, setStatus });
    });
  }

  /** Estado final lido de volta; null se sumiu no meio (não acontece dentro da transação). */
  function state(changed: StatusResult, session: StudySession | null): StudyBlockState | null {
    const { event, xp } = changed;
    return event === null || session === null ? null : { event, session, xp };
  }

  return {
    create(event, topicId) {
      return db.transaction(async (tx) => {
        const scoped = { ...deps, db: tx };
        const created = await createEventRepository(scoped).create({
          ...event,
          moduleType: 'study',
          kind: 'study_block',
        });
        await createStudySessionRepository(scoped).createForBlock(created.id, topicId);
        return created;
      });
    },

    update(eventId, patch, topicId) {
      return db.transaction(async (tx) => {
        const scoped = { ...deps, db: tx };
        const updated = await createEventRepository(scoped).update(eventId, patch);
        if (updated === null) return null;
        await changeTopic(scoped, eventId, topicId);
        return updated;
      });
    },

    createSeries(event, rule, topicId) {
      return series.create(
        { ...event, moduleType: 'study', kind: 'study_block' },
        rule,
        (scoped, created) => attachStudySeries(scoped, created.id, topicId),
      );
    },

    updateOccurrence(eventId, patch, rule, topicId, scope) {
      return series.updateOccurrence(
        eventId,
        {
          patch,
          rule,
          moduleUpdate: (scoped, id) => changeTopic(scoped, id, topicId),
          attach: (scoped, created) => attachStudySeries(scoped, created.id, topicId),
        },
        scope,
      );
    },

    async details(eventId) {
      const session = await createStudySessionRepository(deps).getByEventId(eventId);
      if (session === null) return null;
      if (session.topicId === null) return { session, target: null, history: null };

      const topic = await createStudyTopicRepository(deps).getById(session.topicId);
      const subject =
        topic === null ? null : await createStudySubjectRepository(deps).getById(topic.subjectId);
      const target = topic === null || subject === null ? null : { subject, topic };
      const history =
        target === null
          ? null
          : await createStudySessionRepository(deps).topicHistory(target.topic.id, eventId);
      return { session, target, history };
    },

    startTimer(eventId) {
      return withBlock(eventId, async ({ event, session, sessions, setStatus }) => {
        const closed = event.status === 'completed' || event.status === 'skipped';
        if (closed || session.studiedAt !== null) {
          throw new ValidationError([{ field: 'status', rule: 'locked' }]);
        }
        const pausedTitles = await sessions.pauseOtherTimers(eventId);
        const started = await sessions.startTimer(eventId);
        const result = state(await setStatus('in_progress'), started);
        return result === null ? null : { ...result, pausedTitles };
      });
    },

    pauseTimer(eventId) {
      return withBlock(eventId, async ({ event, sessions }) =>
        state({ event, xp: NO_XP_CHANGE }, await sessions.pauseTimer(eventId)),
      );
    },

    skip(eventId) {
      return withBlock(eventId, async ({ sessions, setStatus }) => {
        const paused = await sessions.pauseTimer(eventId);
        return state(await setStatus('skipped'), paused);
      });
    },

    reopen(eventId) {
      return withBlock(eventId, async ({ session, sessions, setStatus }) => {
        const current = session.studiedAt === null ? session : await sessions.unconclude(eventId);
        if (current === null) return null;
        const status = current.durationSec > 0 ? 'in_progress' : 'scheduled';
        return state(await setStatus(status), current);
      });
    },

    async content(eventId) {
      const session = await createStudySessionRepository(deps).getByEventId(eventId);
      return session === null ? null : createStudySessionContentRepository(deps).get(session.id);
    },

    saveDraft(eventId, draft) {
      return withBlock(eventId, async ({ session, contents }) => {
        if (session.studiedAt !== null) {
          throw new ValidationError([{ field: 'status', rule: 'locked' }]);
        }
        return contents.save(session.id, draft);
      });
    },

    conclude(eventId, draft) {
      return withBlock(
        eventId,
        async ({ event, session, sessions, contents, scoped, setStatus }) => {
          const open = event.status === 'scheduled' || event.status === 'in_progress';
          if (!open || session.studiedAt !== null) {
            throw new ValidationError([{ field: 'status', rule: 'locked' }]);
          }
          const issues = captureIssues(draft);
          if (issues.length > 0) throw new ValidationError(issues);

          await contents.save(session.id, draft);
          await sessions.pauseTimer(eventId);
          const plannedSec = (event.endAt - event.startAt) / 1000;
          const concluded = await sessions.conclude(eventId, plannedSec);
          const result = state(await setStatus('completed'), concluded);
          if (result === null) return null;
          const review =
            session.topicId === null
              ? NO_REVIEW_PLAN
              : await planNextReview(scoped, session.topicId, {
                  anchorAt: event.startAt,
                  isDemo: event.isDemo,
                  createIfMissing: true,
                });
          return { ...result, review };
        },
      );
    },
  };
}
