import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventId } from '@/core/agenda/types';
import type { SqlDatabase } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import type { ValidationIssue } from '@/core/errors';
import { ValidationError } from '@/core/errors';

import type { FlashcardCursor, FlashcardPage } from './flashcardRepository';
import { createFlashcardRepository } from './flashcardRepository';
import type { ReviewPlan } from './reviewPlanner';
import { planNextReview } from './reviewPlanner';
import { createStudySessionRepository } from './studySessionRepository';
import { createStudyTopicRepository } from './topicRepository';
import type { Flashcard, FlashcardId, StudyTopicId } from './types';

export interface FlashcardText {
  readonly front: string;
  readonly back: string;
}

export interface NewFlashcard extends FlashcardText {
  readonly topicId: StudyTopicId;
  /**
   * Evento de Estudo em que o card foi criado (bloco ou revisão): vira a origem do card e dá o
   * horário da revisão que for marcada. null = criado fora de um evento.
   */
  readonly sourceEventId: EventId | null;
}

export interface FlashcardChange<T> {
  readonly card: T;
  /** A próxima revisão do tópico depois da mudança. */
  readonly review: ReviewPlan;
}

export interface FlashcardService {
  /**
   * Cria o card (vence amanhã) e, na mesma transação, acerta a próxima revisão do tópico: dentro de
   * um bloco ainda aberto só move a pendente (a revisão nasce ao concluir o bloco); nos outros
   * casos, também cria. Lança ValidationError (front/back required; topicId invalid).
   */
  create(input: NewFlashcard): Promise<FlashcardChange<Flashcard>>;
  /** Troca frente e verso; o agendamento não muda. null = não existe. Lança ValidationError. */
  updateText(id: FlashcardId, text: FlashcardText): Promise<Flashcard | null>;
  /** Exclui o card e move a revisão pendente se ela era por causa dele. false = não existia. */
  remove(id: FlashcardId): Promise<FlashcardChange<boolean>>;
  /** Uma página (20) dos cards vivos do tópico, do mais novo para o mais antigo. */
  topicPage(topicId: StudyTopicId, after?: FlashcardCursor | null): Promise<FlashcardPage>;
}

/** Frente e verso sem espaços nas pontas; os dois são obrigatórios. */
export function normalizeFlashcardText(text: FlashcardText): FlashcardText {
  const front = text.front.trim();
  const back = text.back.trim();
  const issues: ValidationIssue[] = [];
  if (front === '') issues.push({ field: 'front', rule: 'required' });
  if (back === '') issues.push({ field: 'back', rule: 'required' });
  if (issues.length > 0) throw new ValidationError(issues);
  return { front, back };
}

export function createFlashcardService(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
): FlashcardService {
  return {
    async create(input) {
      const text = normalizeFlashcardText(input);
      return deps.db.transaction(async (tx) => {
        const scoped = { ...deps, db: tx };
        const topic = await createStudyTopicRepository(scoped).getById(input.topicId);
        if (topic === null) throw new ValidationError([{ field: 'topicId', rule: 'invalid' }]);

        const source =
          input.sourceEventId === null
            ? null
            : await createEventRepository(scoped).getById(input.sourceEventId);
        const session =
          source === null
            ? null
            : await createStudySessionRepository(scoped).getByEventId(source.id);
        const card = await createFlashcardRepository(scoped).create({
          topicId: topic.id,
          sourceSessionId: session?.id ?? null,
          ...text,
        });

        const openBlock =
          source !== null &&
          source.kind === 'study_block' &&
          (source.status === 'scheduled' || source.status === 'in_progress');
        const review = await planNextReview(scoped, topic.id, {
          anchorAt: source?.startAt ?? deps.clock.now(),
          isDemo: source?.isDemo ?? false,
          createIfMissing: !openBlock,
        });
        return { card, review };
      });
    },

    async updateText(id, text) {
      const { front, back } = normalizeFlashcardText(text);
      return createFlashcardRepository(deps).updateText(id, front, back);
    },

    remove(id) {
      return deps.db.transaction(async (tx) => {
        const scoped = { ...deps, db: tx };
        const cards = createFlashcardRepository(scoped);
        const card = await cards.getById(id);
        if (card === null || !(await cards.softDelete(id))) {
          return { card: false, review: { change: 'none', event: null } };
        }
        const review = await planNextReview(scoped, card.topicId, {
          anchorAt: deps.clock.now(),
          isDemo: false,
          createIfMissing: false,
        });
        return { card: true, review };
      });
    },

    topicPage(topicId, after) {
      return createFlashcardRepository(deps).topicPage(topicId, after);
    },
  };
}
