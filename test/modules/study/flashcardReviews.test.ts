import { addDays, startOfDay } from '@/core/agenda/calendar';
import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { AgendaEvent, EventId } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';
import { seriesModuleHooks } from '@/modules/seriesHooks';
import {
  ACTIVE_CARD,
  FLASHCARD_COLUMN_NAMES,
  createFlashcardRepository,
  FLASHCARD_PAGE_SIZE,
} from '@/modules/study/flashcardRepository';
import type { FlashcardService } from '@/modules/study/flashcardService';
import { createFlashcardService } from '@/modules/study/flashcardService';
import { REVIEW_DURATION_MS } from '@/modules/study/reviewPlanner';
import type { ReviewService } from '@/modules/study/reviewService';
import { createReviewService, reviewDueBefore } from '@/modules/study/reviewService';
import type { StudyBlockService } from '@/modules/study/studyBlocks';
import { createStudyBlockService } from '@/modules/study/studyBlocks';
import { EMPTY_CAPTURE } from '@/modules/study/studyCapture';
import type { StudySessionRepository } from '@/modules/study/studySessionRepository';
import { createStudySessionRepository } from '@/modules/study/studySessionRepository';
import { createStudySubjectRepository } from '@/modules/study/subjectRepository';
import { createStudyTopicRepository } from '@/modules/study/topicRepository';
import type { Flashcard, ReviewRating, StudyTopic } from '@/modules/study/types';
import { REVIEW_RATING } from '@/modules/study/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const HOUR = 3_600_000;
/** Domingo, 6 de dez. de 2026, 10:00 em São Paulo (o jest roda nesse fuso). */
const START = new Date(2026, 11, 6, 10, 0).getTime() as EpochMs;
const FULL = { ...EMPTY_CAPTURE, blankSummary: 'Resumo.', feynmanExplanation: 'Explicação.' };
const { again, hard, good, easy } = REVIEW_RATING;

let harness: RepositoryHarness;
let blocks: StudyBlockService;
let cards: FlashcardService;
let reviews: ReviewService;
let events: EventRepository;
let sessions: StudySessionRepository;
let limits: StudyTopic;
let derivatives: StudyTopic;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  harness.clock.set(START);
  const deps = { ...harness.deps, db: harness.handle.db };
  blocks = createStudyBlockService(deps, seriesModuleHooks);
  cards = createFlashcardService(deps);
  reviews = createReviewService(deps);
  events = createEventRepository(harness.deps);
  sessions = createStudySessionRepository(harness.deps);
  const topics = createStudyTopicRepository(harness.deps);
  const calculus = await createStudySubjectRepository(harness.deps).create({ name: 'Cálculo' });
  limits = await topics.create({ subjectId: calculus.id, title: 'Limites' });
  derivatives = await topics.create({ subjectId: calculus.id, title: 'Derivadas' });
});
afterEach(() => harness.close());

/** Bloco de estudo hoje às 19:00 (1 h). */
async function block(topic: StudyTopic = limits): Promise<AgendaEvent> {
  const startAt = (startOfDay(harness.clock.now()) + 19 * HOUR) as EpochMs;
  return blocks.create(
    { title: `Estudo: ${topic.title}`, notes: null, startAt, endAt: (startAt + HOUR) as EpochMs },
    topic.id,
  );
}

async function card(front: string, sourceEventId: EventId | null = null, topic = limits) {
  harness.clock.advance(1000); // ordem de criação estável entre cards
  return (await cards.create({ topicId: topic.id, front, back: `${front} (verso)`, sourceEventId }))
    .card;
}

/** Bloco com cards, concluído: devolve a revisão marcada. */
async function studiedWithCards(...fronts: string[]): Promise<AgendaEvent> {
  const studied = await block();
  for (const front of fronts) await card(front, studied.id);
  const concluded = await blocks.conclude(studied.id, FULL);
  if (concluded?.review.event == null) throw new Error('a revisão não foi marcada');
  return concluded.review.event;
}

async function reviewEvents(): Promise<AgendaEvent[]> {
  const rows = await harness.handle.db.getAll<{ id: string }>(
    `SELECT id FROM events WHERE kind = 'review' AND deleted_at IS NULL ORDER BY start_at`,
  );
  const found: AgendaEvent[] = [];
  for (const row of rows) {
    const event = await events.getById(row.id as EventId);
    if (event !== null) found.push(event);
  }
  return found;
}

async function rateAll(reviewId: EventId, rating: ReviewRating = good): Promise<Flashcard[]> {
  const details = await reviews.details(reviewId);
  const rated: Flashcard[] = [];
  for (const due of details?.cards ?? []) {
    const result = await reviews.rate(reviewId, due.id, rating, 1500);
    if (result !== null) rated.push(result.card);
  }
  return rated;
}

async function issuesOf(promise: Promise<unknown>) {
  const error = await rejectionOf(promise);
  if (!isAppError(error, 'validation')) throw error;
  return error.issues;
}

function at(day: number, hour: number, minute = 0): number {
  return addDays(startOfDay(START), day) + hour * HOUR + minute * 60_000;
}

it('FLASHCARD_COLUMN_NAMES corresponde às colunas de flashcards no schema', async () => {
  const columns = await harness.handle.db.getAll<{ name: string }>('PRAGMA table_info(flashcards)');
  expect(columns.map((column) => column.name)).toEqual([...FLASHCARD_COLUMN_NAMES]);
});

describe('criar cards', () => {
  it('o card nasce novo, vencendo amanhã, com o bloco como origem', async () => {
    const studied = await block();
    const created = await card('O que é limite?', studied.id);
    expect(created).toMatchObject({
      topicId: limits.id,
      origin: 'manual',
      front: 'O que é limite?',
      back: 'O que é limite? (verso)',
      state: 'new',
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: at(1, 0),
    });
    expect(created.sourceSessionId).toBe((await sessions.getByEventId(studied.id))?.id);
  });

  it('frente e verso são obrigatórios e perdem os espaços das pontas', async () => {
    expect(
      await issuesOf(
        cards.create({ topicId: limits.id, front: ' ', back: '', sourceEventId: null }),
      ),
    ).toEqual([
      { field: 'front', rule: 'required' },
      { field: 'back', rule: 'required' },
    ]);
    const created = await cards.create({
      topicId: limits.id,
      front: '  Frente ',
      back: ' Verso  ',
      sourceEventId: null,
    });
    expect(created.card).toMatchObject({ front: 'Frente', back: 'Verso' });
  });

  it('tópico excluído não recebe card', async () => {
    await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [limits.id]);
    expect(await issuesOf(card('X'))).toEqual([{ field: 'topicId', rule: 'invalid' }]);
  });

  it('dentro de um bloco aberto não marca revisão: ela nasce ao concluir o bloco', async () => {
    const studied = await block();
    const { review } = await cards.create({
      topicId: limits.id,
      front: 'A',
      back: 'B',
      sourceEventId: studied.id,
    });
    expect(review).toEqual({ change: 'none', event: null });
    expect(await reviewEvents()).toEqual([]);
  });

  it('fora de um bloco aberto marca a revisão para amanhã, no horário em que o card foi criado', async () => {
    const { review } = await cards.create({
      topicId: limits.id,
      front: 'A',
      back: 'B',
      sourceEventId: null,
    });
    expect(review.change).toBe('created');
    expect(review.event).toMatchObject({
      startAt: at(1, 10),
      endAt: at(1, 10) + REVIEW_DURATION_MS,
    });
  });

  it('a lista do tópico vem em páginas de 20, do card mais novo para o mais antigo', async () => {
    const fronts = Array.from({ length: 45 }, (_, index) => `Card ${index + 1}`);
    for (const front of fronts) await card(front);
    await card('De outro tópico', null, derivatives);

    const seen: string[] = [];
    let page = await cards.topicPage(limits.id);
    const sizes = [page.cards.length];
    seen.push(...page.cards.map((item) => item.front));
    while (page.next !== null) {
      page = await cards.topicPage(limits.id, page.next);
      sizes.push(page.cards.length);
      seen.push(...page.cards.map((item) => item.front));
    }
    expect(sizes).toEqual([FLASHCARD_PAGE_SIZE, FLASHCARD_PAGE_SIZE, 5]);
    expect(seen).toEqual([...fronts].reverse());
  });

  it('editar troca só o texto; excluir tira o card da lista', async () => {
    const created = await card('Antes');
    const edited = await cards.updateText(created.id, { front: ' Depois ', back: 'Verso' });
    expect(edited).toMatchObject({
      front: 'Depois',
      back: 'Verso',
      nextReviewAt: created.nextReviewAt,
    });
    expect((await cards.remove(created.id)).card).toBe(true);
    expect((await cards.remove(created.id)).card).toBe(false);
    expect(await cards.topicPage(limits.id)).toEqual({ cards: [], next: null });
  });
});

describe('concluir o bloco de estudo', () => {
  it('marca "Revisão: ‹tópico›" para amanhã, no horário do bloco, com 15 min', async () => {
    const studied = await block();
    await card('A', studied.id);
    const concluded = await blocks.conclude(studied.id, FULL);

    expect(concluded?.review.change).toBe('created');
    const review = concluded?.review.event;
    expect(review).toMatchObject({
      moduleType: 'study',
      kind: 'review',
      title: 'Revisão: Limites',
      status: 'scheduled',
      startAt: at(1, 19),
      endAt: at(1, 19) + REVIEW_DURATION_MS,
      isDemo: false,
    });
    expect(await sessions.getByEventId(review?.id as EventId)).toMatchObject({
      topicId: limits.id,
      studiedAt: null,
    });
    // O XP do bloco não muda por causa da revisão.
    expect(concluded?.xp.granted.map((entry) => entry.amount)).toEqual([5, 15, 10, 10]);
  });

  it('tópico sem cards não ganha revisão (a tela sugere criar)', async () => {
    const studied = await block();
    const concluded = await blocks.conclude(studied.id, FULL);
    expect(concluded?.review).toEqual({ change: 'none', event: null });
    expect(await reviewEvents()).toEqual([]);
  });

  it('o histórico do tópico conta só os blocos de estudo, não as revisões', async () => {
    const review = await studiedWithCards('A');
    harness.clock.set(at(1, 19, 5));
    await rateAll(review.id);
    await reviews.conclude(review.id);
    const later = await block();
    expect((await blocks.details(later.id))?.history?.count).toBe(1);
  });

  it('concluir outro bloco do tópico não cria uma segunda revisão', async () => {
    await studiedWithCards('A');
    const second = await block();
    expect((await blocks.conclude(second.id, FULL))?.review.change).toBe('kept');
    expect(await reviewEvents()).toHaveLength(1);
  });
});

describe('a revisão', () => {
  it('mostra os cards que vencem até o dia dela, e não os de outro tópico', async () => {
    const review = await studiedWithCards('A', 'B');
    await card('Outro', null, derivatives);
    const details = await reviews.details(review.id);
    expect(details?.topic?.id).toBe(limits.id);
    expect(details?.cards.map((due) => due.front)).toEqual(['A', 'B']);
    expect(details?.tally).toEqual({ answered: 0, remembered: 0 });
  });

  it('responder grava o histórico, reagenda o card e põe a revisão em andamento', async () => {
    const review = await studiedWithCards('A', 'B');
    harness.clock.set(at(1, 19, 2));
    const [first] = (await reviews.details(review.id))?.cards ?? [];
    if (first === undefined) throw new Error('sem cards');

    const rated = await reviews.rate(review.id, first.id, easy, 2400.4);
    expect(rated?.event.status).toBe('in_progress');
    expect(rated?.card).toMatchObject({
      state: 'review',
      intervalDays: 4,
      repetitions: 1,
      easeFactor: 2.65,
      nextReviewAt: at(5, 0),
      lastReviewedAt: at(1, 19, 2),
    });
    const logs = await harness.handle.db.getAll('SELECT * FROM review_logs');
    expect(logs).toEqual([
      expect.objectContaining({
        flashcard_id: first.id,
        session_id: (await sessions.getByEventId(review.id))?.id,
        rating: easy,
        reviewed_at: at(1, 19, 2),
        due_at: at(1, 0),
        prev_interval_days: 0,
        new_interval_days: 4,
        prev_ease_factor: 2.5,
        new_ease_factor: 2.65,
        response_ms: 2400,
      }),
    ]);
    // Retomar: o card respondido sai da lista desta revisão.
    const resumed = await reviews.details(review.id);
    expect(resumed?.cards.map((due) => due.front)).toEqual(['B']);
    expect(resumed?.tally).toEqual({ answered: 1, remembered: 1 });
  });

  it('rever no fim um card errado conta só a primeira resposta', async () => {
    const review = await studiedWithCards('A', 'B');
    harness.clock.set(at(1, 19, 2));
    const [a, b] = (await reviews.details(review.id))?.cards ?? [];
    if (a === undefined || b === undefined) throw new Error('sem cards');
    await reviews.rate(review.id, a.id, again, null);
    await reviews.rate(review.id, b.id, good, null);
    // Retomar: o errado volta no fim da fila, separado dos que faltam.
    const resumed = await reviews.details(review.id);
    expect(resumed?.cards).toEqual([]);
    expect(resumed?.retry.map((due) => due.front)).toEqual(['A']);

    harness.clock.set(at(1, 19, 3));
    await reviews.rate(review.id, a.id, again, null);
    expect((await reviews.details(review.id))?.retry.map((due) => due.front)).toEqual(['A']);
    harness.clock.set(at(1, 19, 4));
    const retried = await reviews.rate(review.id, a.id, good, null);
    expect(retried?.card.nextReviewAt).toBe(at(2, 0));
    const done = await reviews.details(review.id);
    expect(done?.retry).toEqual([]);
    expect(done?.tally).toEqual({ answered: 2, remembered: 1 });
  });

  it('conta numa consulta os cards por responder de cada revisão', async () => {
    const review = await studiedWithCards('A', 'B');
    harness.clock.set(at(1, 19, 2));
    const repository = createFlashcardRepository(harness.deps);
    const dueBefore = reviewDueBefore(review.startAt, harness.clock.now());
    const ask = () =>
      repository.dueCounts([
        { eventId: review.id, dueBefore },
        { eventId: 'sumiu' as EventId, dueBefore },
      ]);
    expect([...(await ask())]).toEqual([[review.id, 2]]);

    const [a, b] = (await reviews.details(review.id))?.cards ?? [];
    if (a === undefined || b === undefined) throw new Error('sem cards');
    await reviews.rate(review.id, a.id, again, null);
    expect([...(await ask())]).toEqual([[review.id, 2]]); // o errado ainda falta rever
    await reviews.rate(review.id, b.id, good, null);
    expect([...(await ask())]).toEqual([[review.id, 1]]);
    harness.clock.set(at(1, 19, 3));
    await reviews.rate(review.id, a.id, good, null);
    expect((await ask()).size).toBe(0);
    expect((await repository.dueCounts([])).size).toBe(0);
  });

  it('concluir no dia: +10 Intelecto e a próxima revisão no dia do card que vence primeiro', async () => {
    const review = await studiedWithCards('A', 'B');
    harness.clock.set(at(1, 19, 10));
    const [a, b] = (await reviews.details(review.id))?.cards ?? [];
    if (a === undefined || b === undefined) throw new Error('sem cards');
    await reviews.rate(review.id, a.id, easy, null); // 4 dias
    await reviews.rate(review.id, b.id, hard, null); // 1 dia

    const concluded = await reviews.conclude(review.id);
    expect(concluded?.event.status).toBe('completed');
    expect(
      concluded?.xp.granted.map(({ attribute, amount, sourceType }) => [
        attribute,
        amount,
        sourceType,
      ]),
    ).toEqual([
      ['discipline', 5, 'event_completed'],
      ['intellect', 10, 'review_on_time'],
    ]);
    expect(concluded?.review.change).toBe('created');
    expect(concluded?.review.event).toMatchObject({
      title: 'Revisão: Limites',
      startAt: at(2, 19),
    });
    expect(await reviews.details(concluded?.review.event?.id as EventId)).toMatchObject({
      cards: [expect.objectContaining({ front: 'B' })],
    });
  });

  it('concluir antes do dia marcado conta como em dia: +10 Intelecto e +5 Disciplina', async () => {
    const review = await studiedWithCards('A');
    expect(review.startAt).toBe(at(1, 19));
    harness.clock.set(at(0, 22));
    await rateAll(review.id);
    const early = await reviews.conclude(review.id);
    expect(early?.xp.granted.map((entry) => [entry.sourceType, entry.amount])).toEqual([
      ['event_completed', 5],
      ['review_on_time', 10],
    ]);
  });

  it('concluir depois do dia: +5 Intelecto; sem nenhum card respondido: só a Disciplina', async () => {
    const review = await studiedWithCards('A');
    harness.clock.set(at(2, 9));
    await rateAll(review.id);
    const late = await reviews.conclude(review.id);
    expect(late?.xp.granted.map((entry) => [entry.sourceType, entry.amount])).toEqual([
      ['event_completed', 2],
      ['review_late', 5],
    ]);

    const next = late?.review.event;
    if (next == null) throw new Error('sem próxima revisão');
    harness.clock.set(next.startAt + 60_000);
    const empty = await reviews.conclude(next.id);
    expect(empty?.xp.granted.map((entry) => entry.sourceType)).toEqual(['event_completed']);
  });

  it('cards errados voltam amanhã; os dominados saem das revisões', async () => {
    const review = await studiedWithCards('A');
    harness.clock.set(at(1, 19));
    const [rated] = await rateAll(review.id, again);
    expect(rated).toMatchObject({ state: 'learning', nextReviewAt: at(2, 0) });

    await harness.handle.db.run(`UPDATE flashcards SET state = 'mastered'`);
    expect((await reviews.conclude(review.id))?.review).toEqual({ change: 'none', event: null });
  });

  it('concluída ou pulada, não recebe mais respostas nem pode ser concluída de novo', async () => {
    const review = await studiedWithCards('A');
    const [due] = (await reviews.details(review.id))?.cards ?? [];
    if (due === undefined) throw new Error('sem cards');
    await reviews.conclude(review.id);
    expect(await issuesOf(reviews.rate(review.id, due.id, good, null))).toEqual([
      { field: 'status', rule: 'locked' },
    ]);
    expect(await issuesOf(reviews.conclude(review.id))).toEqual([
      { field: 'status', rule: 'locked' },
    ]);
    expect(await issuesOf(reviews.skip(review.id))).toEqual([{ field: 'status', rule: 'locked' }]);
  });

  it('card de outro tópico, excluído ou arquivado não é respondido aqui', async () => {
    const review = await studiedWithCards('A');
    const other = await card('Outro', null, derivatives);
    const removed = await card('Excluído');
    await cards.remove(removed.id);
    const archived = await card('Arquivado');
    await harness.handle.db.run(`UPDATE flashcards SET state = 'archived' WHERE id = ?`, [
      archived.id,
    ]);
    for (const id of [other.id, removed.id, archived.id]) {
      expect(await issuesOf(reviews.rate(review.id, id, good, null))).toEqual([
        { field: 'cardId', rule: 'invalid' },
      ]);
    }
  });

  it('pular: os cards continuam vencidos e a próxima revisão vai para amanhã', async () => {
    const review = await studiedWithCards('A');
    harness.clock.set(at(1, 20));
    const skipped = await reviews.skip(review.id);
    expect(skipped?.event.status).toBe('skipped');
    expect(skipped?.xp).toEqual({ granted: [], revoked: [] });
    expect(skipped?.review.change).toBe('created');
    expect(skipped?.review.event).toMatchObject({ startAt: at(2, 19) });
  });

  it('reabrir tira o XP, mantém as respostas e não duplica a próxima revisão', async () => {
    const review = await studiedWithCards('A');
    harness.clock.set(at(1, 19, 10));
    await rateAll(review.id);
    const concluded = await reviews.conclude(review.id);

    const reopened = await reviews.reopen(review.id);
    expect(reopened?.event.status).toBe('in_progress');
    expect(reopened?.xp.revoked.map((entry) => entry.sourceType).sort()).toEqual([
      'event_completed',
      'review_on_time',
    ]);
    const left = await harness.handle.db.getFirst<{ n: number }>(
      'SELECT count(*) AS n FROM xp_ledger WHERE source_id = ?',
      [review.id],
    );
    expect(left?.n).toBe(0);
    expect((await reviews.details(review.id))?.tally.answered).toBe(1);

    const concludedAgain = await reviews.conclude(review.id);
    expect(concludedAgain?.review).toMatchObject({
      change: 'kept',
      event: { id: concluded?.review.event?.id },
    });
    expect(await reviewEvents()).toHaveLength(2);
  });

  it('evento que não é revisão não é tratado aqui', async () => {
    const studied = await block();
    expect(await reviews.details(studied.id)).toBeNull();
    expect(await reviews.conclude(studied.id)).toBeNull();
  });
});

describe('uma revisão pendente por tópico, que se move sozinha', () => {
  /** Revisão de amanhã feita com Fácil: a próxima fica 4 dias depois. */
  async function pendingInFourDays(): Promise<AgendaEvent> {
    const review = await studiedWithCards('A');
    harness.clock.set(at(1, 19, 5));
    await rateAll(review.id, easy);
    const next = (await reviews.conclude(review.id))?.review.event;
    if (next == null) throw new Error('sem próxima revisão');
    expect(next.startAt).toBe(at(5, 19));
    return next;
  }

  it('card novo que vence antes adianta a revisão marcada pelo app (horário e duração ficam)', async () => {
    const pending = await pendingInFourDays();
    await events.update(pending.id, { endAt: pending.startAt + 30 * 60_000 }); // só a duração
    harness.clock.set(at(2, 8));
    const { review } = await cards.create({
      topicId: limits.id,
      front: 'Novo',
      back: 'Verso',
      sourceEventId: null,
    });
    expect(review.change).toBe('moved');
    expect(review.event).toMatchObject({
      id: pending.id,
      startAt: at(3, 19),
      endAt: at(3, 19) + 30 * 60_000,
    });
    expect(await reviewEvents()).toHaveLength(2); // a concluída e a pendente
  });

  it('revisão que você moveu fica onde você pôs', async () => {
    const pending = await pendingInFourDays();
    await events.update(pending.id, { startAt: at(6, 7), endAt: at(6, 7) + REVIEW_DURATION_MS });
    harness.clock.set(at(2, 8));
    const { review } = await cards.create({
      topicId: limits.id,
      front: 'Novo',
      back: 'Verso',
      sourceEventId: null,
    });
    expect(review).toMatchObject({ change: 'kept', event: { id: pending.id, startAt: at(6, 7) } });
  });

  it('revisão de hoje ou atrasada não é movida', async () => {
    const pending = await pendingInFourDays();
    harness.clock.set(at(5, 8)); // o dia da revisão
    const { review } = await cards.create({
      topicId: limits.id,
      front: 'Novo',
      back: 'Verso',
      sourceEventId: null,
    });
    expect(review).toMatchObject({ change: 'kept', event: { id: pending.id, startAt: at(5, 19) } });
  });

  it('excluir o card que adiantou a revisão a devolve para a data do próximo card', async () => {
    const pending = await pendingInFourDays();
    harness.clock.set(at(2, 8));
    const added = await cards.create({
      topicId: limits.id,
      front: 'Novo',
      back: 'Verso',
      sourceEventId: null,
    });
    expect(added.review.event?.startAt).toBe(at(3, 19));
    const removed = await cards.remove(added.card.id);
    expect(removed.review).toMatchObject({
      change: 'moved',
      event: { id: pending.id, startAt: at(5, 19) },
    });
  });

  it('excluir a revisão: só volta outra ao criar card ou concluir bloco do tópico', async () => {
    const pending = await pendingInFourDays();
    await events.softDelete(pending.id);
    harness.clock.set(at(2, 8));
    const { review } = await cards.create({
      topicId: limits.id,
      front: 'Novo',
      back: 'Verso',
      sourceEventId: null,
    });
    expect(review.change).toBe('created');
    expect(review.event?.startAt).toBe(at(3, 8));
  });
});

describe('consultas', () => {
  it('a próxima data e os cards da revisão usam o índice parcial do tópico por vencimento', async () => {
    const plans: [string, (string | number)[]][] = [
      [
        `SELECT min(next_review_at) AS due FROM flashcards WHERE topic_id = ? AND ${ACTIVE_CARD}`,
        [limits.id],
      ],
      [
        `SELECT id FROM flashcards WHERE topic_id = ? AND ${ACTIVE_CARD} AND next_review_at < ?`,
        [limits.id, START],
      ],
    ];
    for (const [sql, params] of plans) {
      const plan = await harness.handle.db.getAll<{ detail: string }>(
        `EXPLAIN QUERY PLAN ${sql}`,
        params,
      );
      expect(plan.map((row) => row.detail).join(' | ')).toContain('idx_flashcards_topic_due');
    }
  });

  it('a contagem do cartão da agenda usa o mesmo índice', async () => {
    const review = await studiedWithCards('A');
    const spy = jest.spyOn(harness.handle.db, 'getAll');
    await createFlashcardRepository(harness.deps).dueCounts([
      { eventId: review.id, dueBefore: reviewDueBefore(review.startAt, harness.clock.now()) },
    ]);
    const [sql, params] = spy.mock.calls[0] ?? [];
    spy.mockRestore();
    if (sql === undefined) throw new Error('sem consulta');
    const plan = await harness.handle.db.getAll<{ detail: string }>(
      `EXPLAIN QUERY PLAN ${sql}`,
      params,
    );
    expect(plan.map((row) => row.detail).join(' | ')).toContain('idx_flashcards_topic_due');
  });
});
