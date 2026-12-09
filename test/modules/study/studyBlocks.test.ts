import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventId } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import { createXpLedgerRepository } from '@/core/gamification/xpLedgerRepository';
import type { EpochMs } from '@/core/types/primitives';
import type { StudyCaptureDraft } from '@/modules/study/studyCapture';
import { EMPTY_CAPTURE } from '@/modules/study/studyCapture';
import type { StudyBlockService } from '@/modules/study/studyBlocks';
import { seriesModuleHooks } from '@/modules/seriesHooks';
import { createStudyBlockService } from '@/modules/study/studyBlocks';
import type { StudySessionRepository } from '@/modules/study/studySessionRepository';
import {
  createStudySessionRepository,
  STUDY_SESSION_COLUMN_NAMES,
} from '@/modules/study/studySessionRepository';
import { STUDY_SESSION_CONTENT_COLUMN_NAMES } from '@/modules/study/studySessionContentRepository';
import { studyXpRewards } from '@/modules/study/studyXp';
import { createStudySubjectRepository } from '@/modules/study/subjectRepository';
import type { StudyTopicRepository } from '@/modules/study/topicRepository';
import { createStudyTopicRepository } from '@/modules/study/topicRepository';
import type { StudySubject, StudyTopic, StudyTopicId } from '@/modules/study/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const HOUR = 3_600_000;

let harness: RepositoryHarness;
let blocks: StudyBlockService;
let sessions: StudySessionRepository;
let events: EventRepository;
let topics: StudyTopicRepository;
let calculus: StudySubject;
let limits: StudyTopic;
let derivatives: StudyTopic;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  // O serviço precisa de transação: usa o banco direto (o gravador só repassa comandos).
  const deps = { ...harness.deps, db: harness.handle.db };
  blocks = createStudyBlockService(deps, seriesModuleHooks);
  sessions = createStudySessionRepository(harness.deps);
  events = createEventRepository(harness.deps);
  topics = createStudyTopicRepository(harness.deps);
  calculus = await createStudySubjectRepository(harness.deps).create({ name: 'Cálculo' });
  limits = await topics.create({ subjectId: calculus.id, title: 'Limites' });
  derivatives = await topics.create({ subjectId: calculus.id, title: 'Derivadas' });
});
afterEach(() => harness.close());

function blockFields(title = 'Cálculo — Limites') {
  const startAt = (harness.clock.now() + HOUR) as EpochMs;
  return { title, notes: null, startAt, endAt: (startAt + HOUR) as EpochMs };
}

async function countRows(table: 'events' | 'study_sessions'): Promise<number> {
  const row = await harness.handle.db.getFirst<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
  return row?.n ?? 0;
}

async function issuesOf(promise: Promise<unknown>) {
  const error = await rejectionOf(promise);
  if (!isAppError(error, 'validation')) throw error;
  return error.issues;
}

it('STUDY_SESSION_COLUMN_NAMES corresponde às colunas de study_sessions no schema (v2)', async () => {
  const columns = await harness.handle.db.getAll<{ name: string }>(
    'PRAGMA table_info(study_sessions)',
  );
  expect(columns.map((column) => column.name)).toEqual([...STUDY_SESSION_COLUMN_NAMES]);
});

describe('create', () => {
  it('cria o evento Estudo · Bloco de estudo e a sessão apontando para o tópico', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    expect(event).toMatchObject({
      moduleType: 'study',
      kind: 'study_block',
      title: 'Cálculo — Limites',
      status: 'scheduled',
    });
    expect(await sessions.getByEventId(event.id)).toMatchObject({
      eventId: event.id,
      topicId: limits.id,
      subjectId: null,
      durationSec: 0,
      selfRating: null,
      studiedAt: null,
      timerStartedAt: null,
      durationIsPlanned: false,
    });
  });

  it('tópico inválido desfaz tudo: nenhum evento fica sem sessão', async () => {
    const issues = await issuesOf(blocks.create(blockFields(), 'sumiu' as StudyTopicId));
    expect(issues).toEqual([{ field: 'topicId', rule: 'invalid' }]);
    expect(await countRows('events')).toBe(0);
    expect(await countRows('study_sessions')).toBe(0);
  });

  it('campos do evento inválidos → ValidationError do evento, nada gravado', async () => {
    const issues = await issuesOf(blocks.create(blockFields('   '), limits.id));
    expect(issues.map((issue) => issue.field)).toEqual(['title']);
    expect(await countRows('events')).toBe(0);
  });
});

describe('update', () => {
  it('atualiza o evento e troca o tópico enquanto não foi concluído', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const updated = await blocks.update(event.id, { title: 'Cálculo — Derivadas' }, derivatives.id);
    expect(updated?.title).toBe('Cálculo — Derivadas');
    expect((await sessions.getByEventId(event.id))?.topicId).toBe(derivatives.id);
  });

  it('mesmo tópico: só o evento muda', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const before = await sessions.getByEventId(event.id);
    harness.clock.advance(1000);
    await blocks.update(event.id, { title: 'Outro' }, limits.id);
    expect(await sessions.getByEventId(event.id)).toEqual(before);
  });

  it('sessão concluída: trocar o tópico é recusado (topicId/locked) e nada muda', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await harness.handle.db.run('UPDATE study_sessions SET studied_at = 1 WHERE event_id = ?', [
      event.id,
    ]);
    const issues = await issuesOf(blocks.update(event.id, { title: 'Novo' }, derivatives.id));
    expect(issues).toEqual([{ field: 'topicId', rule: 'locked' }]);
    expect((await events.getById(event.id))?.title).toBe('Cálculo — Limites');
    expect((await sessions.getByEventId(event.id))?.topicId).toBe(limits.id);
  });

  it('sessão concluída aceita editar o evento mantendo o tópico', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await harness.handle.db.run('UPDATE study_sessions SET studied_at = 1 WHERE event_id = ?', [
      event.id,
    ]);
    expect((await blocks.update(event.id, { title: 'Novo' }, limits.id))?.title).toBe('Novo');
  });

  it('evento excluído → null', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await events.softDelete(event.id);
    expect(await blocks.update(event.id, { title: 'Novo' }, derivatives.id)).toBeNull();
  });

  it('tópico novo inválido → ValidationError e o título não muda', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const issues = await issuesOf(blocks.update(event.id, { title: 'Novo' }, 'x' as StudyTopicId));
    expect(issues).toEqual([{ field: 'topicId', rule: 'invalid' }]);
    expect((await events.getById(event.id))?.title).toBe('Cálculo — Limites');
  });
});

describe('details', () => {
  it('traz a sessão com disciplina e tópico', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const details = await blocks.details(event.id);
    expect(details?.session.topicId).toBe(limits.id);
    expect(details?.target).toEqual({ subject: calculus, topic: limits });
  });

  it('tópico excluído depois → alvo null (a sessão continua)', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [limits.id]);
    const details = await blocks.details(event.id);
    expect(details?.session.eventId).toBe(event.id);
    expect(details?.target).toBeNull();
  });

  it('evento sem sessão de estudo → null', async () => {
    expect(await blocks.details('nao-existe' as EventId)).toBeNull();
  });
});

describe('createForBlock (direto no repositório)', () => {
  it('recusa evento que não é bloco de estudo', async () => {
    const general = await events.create({
      moduleType: 'general',
      kind: 'generic',
      ...blockFields('Geral'),
    });
    const issues = await issuesOf(sessions.createForBlock(general.id, limits.id));
    expect(issues).toEqual([{ field: 'eventId', rule: 'invalid' }]);
  });
});

describe('cronômetro', () => {
  it('Iniciar liga o cronômetro e passa o evento para "em andamento"', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const started = await blocks.startTimer(event.id);
    expect(started?.event.status).toBe('in_progress');
    expect(started?.session).toMatchObject({
      timerStartedAt: harness.clock.now(),
      durationSec: 0,
    });
    expect(started?.pausedTitles).toEqual([]);
  });

  it('Pausar soma o trecho em segundos inteiros; Retomar continua do acumulado', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(90_700);
    const paused = await blocks.pauseTimer(event.id);
    expect(paused?.session).toMatchObject({ timerStartedAt: null, durationSec: 90 });
    expect(paused?.event.status).toBe('in_progress');

    harness.clock.advance(600_000); // pausado não conta
    await blocks.startTimer(event.id);
    harness.clock.advance(30_000);
    expect((await blocks.pauseTimer(event.id))?.session.durationSec).toBe(120);
  });

  it('o tempo vem do instante gravado: outra instância (app reaberto) pausa certo', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(45_000);
    const reopened = createStudyBlockService(
      { ...harness.deps, db: harness.handle.db },
      seriesModuleHooks,
    );
    expect((await reopened.pauseTimer(event.id))?.session.durationSec).toBe(45);
  });

  it('Iniciar com o cronômetro já rodando não reinicia o trecho', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const first = await blocks.startTimer(event.id);
    harness.clock.advance(10_000);
    const again = await blocks.startTimer(event.id);
    expect(again?.session.timerStartedAt).toBe(first?.session.timerStartedAt);
  });

  it('relógio que voltou: pausar não desconta tempo', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(60_000);
    await blocks.pauseTimer(event.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(-120_000);
    expect((await blocks.pauseTimer(event.id))?.session.durationSec).toBe(60);
  });

  it('um cronômetro por vez: iniciar outro bloco pausa o primeiro e avisa o título', async () => {
    const first = await blocks.create(blockFields('Cálculo — Limites'), limits.id);
    const second = await blocks.create(blockFields('Cálculo — Derivadas'), derivatives.id);
    await blocks.startTimer(first.id);
    harness.clock.advance(20_000);
    const started = await blocks.startTimer(second.id);
    expect(started?.pausedTitles).toEqual(['Cálculo — Limites']);
    expect(await sessions.getByEventId(first.id)).toMatchObject({
      timerStartedAt: null,
      durationSec: 20,
    });
    expect((await events.getById(first.id))?.status).toBe('in_progress');
  });

  it('cronômetro de bloco excluído é parado sem aviso', async () => {
    const first = await blocks.create(blockFields('Cálculo — Limites'), limits.id);
    const second = await blocks.create(blockFields('Cálculo — Derivadas'), derivatives.id);
    await blocks.startTimer(first.id);
    await events.softDelete(first.id);
    expect((await blocks.startTimer(second.id))?.pausedTitles).toEqual([]);
    expect((await sessions.getByEventId(first.id))?.timerStartedAt).toBeNull();
  });

  it('bloco pulado ou concluído não inicia (status/locked) e nada muda', async () => {
    const skipped = await blocks.create(blockFields(), limits.id);
    await blocks.skip(skipped.id);
    expect(await issuesOf(blocks.startTimer(skipped.id))).toEqual([
      { field: 'status', rule: 'locked' },
    ]);
    expect((await sessions.getByEventId(skipped.id))?.timerStartedAt).toBeNull();

    const concluded = await blocks.create(blockFields(), derivatives.id);
    await harness.handle.db.run('UPDATE study_sessions SET studied_at = 1 WHERE event_id = ?', [
      concluded.id,
    ]);
    expect(await issuesOf(blocks.startTimer(concluded.id))).toEqual([
      { field: 'status', rule: 'locked' },
    ]);
  });

  it('evento excluído → null', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await events.softDelete(event.id);
    expect(await blocks.startTimer(event.id)).toBeNull();
    expect(await blocks.pauseTimer(event.id)).toBeNull();
    expect(await blocks.skip(event.id)).toBeNull();
    expect(await blocks.reopen(event.id)).toBeNull();
  });
});

describe('Pular e Reabrir', () => {
  it('Pular com o cronômetro rodando guarda o tempo e marca pulado', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(15_000);
    const skipped = await blocks.skip(event.id);
    expect(skipped?.event.status).toBe('skipped');
    expect(skipped?.session).toMatchObject({ timerStartedAt: null, durationSec: 15 });
  });

  it('Reabrir sem tempo estudado volta a "agendado"', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.skip(event.id);
    expect((await blocks.reopen(event.id))?.event.status).toBe('scheduled');
  });

  it('Reabrir com tempo estudado volta a "em andamento", com o cronômetro parado', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(15_000);
    await blocks.skip(event.id);
    const reopened = await blocks.reopen(event.id);
    expect(reopened?.event.status).toBe('in_progress');
    expect(reopened?.session).toMatchObject({ timerStartedAt: null, durationSec: 15 });
  });
});

describe('histórico do tópico', () => {
  async function conclude(eventId: EventId, studiedAt: number) {
    await harness.handle.db.run('UPDATE study_sessions SET studied_at = ? WHERE event_id = ?', [
      studiedAt,
      eventId,
    ]);
  }

  it('conta só sessões concluídas do mesmo tópico, em eventos vivos, sem este bloco', async () => {
    const current = await blocks.create(blockFields(), limits.id);
    expect((await blocks.details(current.id))?.history).toEqual({
      count: 0,
      lastStudiedAt: null,
    });

    const a = await blocks.create(blockFields(), limits.id);
    const b = await blocks.create(blockFields(), limits.id);
    const deleted = await blocks.create(blockFields(), limits.id);
    const otherTopic = await blocks.create(blockFields(), derivatives.id);
    await blocks.create(blockFields(), limits.id); // planejado, não concluído
    await conclude(a.id, 1000);
    await conclude(b.id, 5000);
    await conclude(deleted.id, 9000);
    await events.softDelete(deleted.id);
    await conclude(otherTopic.id, 9000);
    await conclude(current.id, 7000);

    expect((await blocks.details(current.id))?.history).toEqual({
      count: 2,
      lastStudiedAt: 5000,
    });
  });

  it('sem tópico (excluído) → sem histórico', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [limits.id]);
    expect((await blocks.details(event.id))?.history).toBeNull();
  });
});

describe('Captura Ativa e Concluir', () => {
  const FULL: StudyCaptureDraft = {
    blankSummary: 'Limite é o valor de que f se aproxima.\nNão precisa ser f(a).',
    feynmanExplanation: 'É como chegar cada vez mais perto de uma porta sem atravessar.',
    looksLike: 'Aproximação sucessiva',
    whyExists: '   ',
    whereBreaks: '',
  };

  it('STUDY_SESSION_CONTENT_COLUMN_NAMES corresponde ao schema', async () => {
    const columns = await harness.handle.db.getAll<{ name: string }>(
      'PRAGMA table_info(study_session_contents)',
    );
    expect(columns.map((column) => column.name)).toEqual([...STUDY_SESSION_CONTENT_COLUMN_NAMES]);
  });

  it('rascunho: nada escrito → null; salvar cria e depois substitui, texto como digitado', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    expect(await blocks.content(event.id)).toBeNull();

    await blocks.saveDraft(event.id, { ...EMPTY_CAPTURE, blankSummary: ' primeira ' });
    harness.clock.advance(1000);
    const saved = await blocks.saveDraft(event.id, FULL);
    expect(saved).toMatchObject({
      blankSummary: FULL.blankSummary,
      feynmanExplanation: FULL.feynmanExplanation,
      // Âncora vazia ou só com espaços = não respondida.
      anchors: { looksLike: 'Aproximação sucessiva', whyExists: null, whereBreaks: null },
      updatedAt: harness.clock.now(),
    });
    expect(await blocks.content(event.id)).toEqual(saved);
  });

  it('rascunho de evento excluído → null', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await events.softDelete(event.id);
    expect(await blocks.saveDraft(event.id, FULL)).toBeNull();
  });

  it('Concluir sem cronômetro grava a duração planejada marcada (planejado)', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const done = await blocks.conclude(event.id, FULL);
    expect(done?.event.status).toBe('completed');
    expect(done?.session).toMatchObject({
      studiedAt: harness.clock.now(),
      durationSec: 3600,
      durationIsPlanned: true,
      timerStartedAt: null,
    });
    expect((await blocks.content(event.id))?.blankSummary).toBe(FULL.blankSummary);
  });

  it('Concluir dá Intelecto (estudo, Resumo, Feynman) e Disciplina; Reabrir tira tudo', async () => {
    const ledger = createXpLedgerRepository(harness.deps);
    const event = await blocks.create(blockFields(), limits.id);

    const done = await blocks.conclude(event.id, FULL);
    expect(done?.xp.granted.map((entry) => [entry.sourceType, entry.amount])).toEqual([
      ['event_completed', 5],
      ['study_completed', 15],
      ['blank_summary', 10],
      ['feynman_explanation', 10],
    ]);
    expect(await ledger.totals()).toEqual({ strength: 0, intellect: 35, discipline: 5 });

    const reopened = await blocks.reopen(event.id);
    expect(reopened?.xp.revoked).toHaveLength(4);
    expect(await ledger.totals()).toEqual({ strength: 0, intellect: 0, discipline: 0 });
  });

  it('Iniciar, pausar e pular não dão XP', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    await blocks.pauseTimer(event.id);
    const skipped = await blocks.skip(event.id);
    expect(skipped?.xp).toEqual({ granted: [], revoked: [] });
    expect(await createXpLedgerRepository(harness.deps).ledgerTotals()).toEqual({
      strength: 0,
      intellect: 0,
      discipline: 0,
    });
  });

  it('studyXpRewards: bloco ainda não concluído não rende Intelecto', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    expect(await studyXpRewards(harness.deps, event)).toEqual([]);
  });

  it('Concluir com o cronômetro rodando para e grava o tempo medido', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(25 * 60_000);
    const done = await blocks.conclude(event.id, FULL);
    expect(done?.session).toMatchObject({
      durationSec: 1500,
      durationIsPlanned: false,
      timerStartedAt: null,
    });
  });

  it('Concluir sem Resumo ou Feynman é recusado e nada muda', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    const issues = await issuesOf(blocks.conclude(event.id, { ...FULL, feynmanExplanation: ' ' }));
    expect(issues).toEqual([{ field: 'feynmanExplanation', rule: 'required' }]);
    expect((await events.getById(event.id))?.status).toBe('scheduled');
    expect(await blocks.content(event.id)).toBeNull();
  });

  it('bloco concluído: não conclui de novo, não muda o rascunho, não inicia', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.conclude(event.id, FULL);
    const locked = [{ field: 'status', rule: 'locked' }];
    expect(await issuesOf(blocks.conclude(event.id, FULL))).toEqual(locked);
    expect(await issuesOf(blocks.saveDraft(event.id, EMPTY_CAPTURE))).toEqual(locked);
    expect(await issuesOf(blocks.startTimer(event.id))).toEqual(locked);
    expect((await blocks.content(event.id))?.blankSummary).toBe(FULL.blankSummary);
  });

  it('bloco pulado não conclui', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.skip(event.id);
    expect(await issuesOf(blocks.conclude(event.id, FULL))).toEqual([
      { field: 'status', rule: 'locked' },
    ]);
  });

  it('Reabrir concluído sem cronômetro: tira a duração planejada, volta a agendado, textos ficam', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.conclude(event.id, FULL);
    const reopened = await blocks.reopen(event.id);
    expect(reopened?.event.status).toBe('scheduled');
    expect(reopened?.session).toMatchObject({
      studiedAt: null,
      durationSec: 0,
      durationIsPlanned: false,
    });
    expect((await blocks.content(event.id))?.feynmanExplanation).toBe(FULL.feynmanExplanation);
    // Volta a ser editável: rascunho e tópico.
    await blocks.saveDraft(event.id, { ...FULL, blankSummary: 'corrigido' });
    await blocks.update(event.id, {}, derivatives.id);
    expect((await sessions.getByEventId(event.id))?.topicId).toBe(derivatives.id);
  });

  it('Reabrir concluído com tempo medido: mantém o tempo e volta a em andamento', async () => {
    const event = await blocks.create(blockFields(), limits.id);
    await blocks.startTimer(event.id);
    harness.clock.advance(60_000);
    await blocks.conclude(event.id, FULL);
    const reopened = await blocks.reopen(event.id);
    expect(reopened?.event.status).toBe('in_progress');
    expect(reopened?.session).toMatchObject({ studiedAt: null, durationSec: 60 });
  });

  it('concluir entra no histórico do tópico de outro bloco; reabrir tira', async () => {
    const first = await blocks.create(blockFields(), limits.id);
    const second = await blocks.create(blockFields(), limits.id);
    await blocks.conclude(first.id, FULL);
    expect((await blocks.details(second.id))?.history).toEqual({
      count: 1,
      lastStudiedAt: harness.clock.now(),
    });
    await blocks.reopen(first.id);
    expect((await blocks.details(second.id))?.history?.count).toBe(0);
  });
});
