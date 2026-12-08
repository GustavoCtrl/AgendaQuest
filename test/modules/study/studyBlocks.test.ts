import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventId } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';
import type { StudyBlockService } from '@/modules/study/studyBlocks';
import { createStudyBlockService } from '@/modules/study/studyBlocks';
import type { StudySessionRepository } from '@/modules/study/studySessionRepository';
import {
  createStudySessionRepository,
  STUDY_SESSION_COLUMN_NAMES,
} from '@/modules/study/studySessionRepository';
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
  blocks = createStudyBlockService(deps);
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
