import type { EventPatch, NewEventInput } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, EventId } from '@/core/agenda/types';
import type { SqlDatabase } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { ValidationError } from '@/core/errors';

import { createStudySessionRepository } from './studySessionRepository';
import { createStudySubjectRepository } from './subjectRepository';
import { createStudyTopicRepository } from './topicRepository';
import type { StudySession, StudySubject, StudyTopic, StudyTopicId } from './types';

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
  /** Sessão e alvo do bloco; null = o evento não tem sessão de estudo. */
  details(eventId: EventId): Promise<StudyBlockDetails | null>;
}

export function createStudyBlockService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
): StudyBlockService {
  const { db } = deps;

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

        const sessions = createStudySessionRepository(scoped);
        const session = await sessions.getByEventId(eventId);
        if (session === null || session.topicId === topicId) return updated;
        if ((await sessions.changeTopic(eventId, topicId)) === null) {
          throw new ValidationError([{ field: 'topicId', rule: 'locked' }]);
        }
        return updated;
      });
    },

    async details(eventId) {
      const session = await createStudySessionRepository(deps).getByEventId(eventId);
      if (session === null) return null;
      if (session.topicId === null) return { session, target: null };

      const topic = await createStudyTopicRepository(deps).getById(session.topicId);
      const subject =
        topic === null ? null : await createStudySubjectRepository(deps).getById(topic.subjectId);
      return { session, target: topic === null || subject === null ? null : { subject, topic } };
    },
  };
}
