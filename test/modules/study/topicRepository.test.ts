import { isAppError } from '@/core/errors';
import type { StudySubjectRepository } from '@/modules/study/subjectRepository';
import { createStudySubjectRepository } from '@/modules/study/subjectRepository';
import type { StudyTopicRepository } from '@/modules/study/topicRepository';
import { createStudyTopicRepository } from '@/modules/study/topicRepository';
import type { StudySubject, StudySubjectId, StudyTopicId } from '@/modules/study/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

let harness: RepositoryHarness;
let subjects: StudySubjectRepository;
let topics: StudyTopicRepository;
let calculus: StudySubject;
let physics: StudySubject;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  subjects = createStudySubjectRepository(harness.deps);
  topics = createStudyTopicRepository(harness.deps);
  calculus = await subjects.create({ name: 'Cálculo' });
  physics = await subjects.create({ name: 'Física' });
});
afterEach(() => harness.close());

it('cria um tópico ativo, com o título limpo, e o devolve pelo id', async () => {
  const topic = await topics.create({ subjectId: calculus.id, title: '  Derivadas   parciais ' });
  expect(topic).toMatchObject({
    subjectId: calculus.id,
    title: 'Derivadas parciais',
    status: 'active',
    masteredAt: null,
    deletedAt: null,
  });
  expect(await topics.getById(topic.id)).toEqual(topic);
});

it('lista os tópicos da disciplina em ordem alfabética sem acento', async () => {
  await topics.create({ subjectId: calculus.id, title: 'Limites' });
  await topics.create({ subjectId: calculus.id, title: 'Área sob a curva' });
  await topics.create({ subjectId: calculus.id, title: 'derivadas' });
  await topics.create({ subjectId: physics.id, title: 'Cinemática' });

  expect((await topics.listBySubject(calculus.id)).map((topic) => topic.title)).toEqual([
    'Área sob a curva',
    'derivadas',
    'Limites',
  ]);
  expect((await topics.listBySubject(physics.id)).map((topic) => topic.title)).toEqual([
    'Cinemática',
  ]);
});

it('não lista nem devolve tópicos excluídos', async () => {
  const topic = await topics.create({ subjectId: calculus.id, title: 'Limites' });
  await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [topic.id]);
  expect(await topics.listBySubject(calculus.id)).toEqual([]);
  expect(await topics.getById(topic.id)).toBeNull();
});

it('título vazio (ou só acentos soltos) → ValidationError title/required', async () => {
  for (const title of ['', '   ', '́']) {
    const error = await rejectionOf(topics.create({ subjectId: calculus.id, title }));
    expect(isAppError(error, 'validation') && error.issues).toEqual([
      { field: 'title', rule: 'required' },
    ]);
  }
});

it('disciplina inexistente ou excluída → ValidationError subjectId/invalid', async () => {
  await subjects.softDelete(physics.id);
  for (const subjectId of [physics.id, 'nao-existe' as StudySubjectId]) {
    const error = await rejectionOf(topics.create({ subjectId, title: 'Cinemática' }));
    expect(isAppError(error, 'validation') && error.issues).toEqual([
      { field: 'subjectId', rule: 'invalid' },
    ]);
  }
});

it('mesmo título normalizado na mesma disciplina → DuplicateNameError com o id existente', async () => {
  const existing = await topics.create({ subjectId: calculus.id, title: 'Integração' });
  const error = await rejectionOf(topics.create({ subjectId: calculus.id, title: 'integracao' }));
  expect(isAppError(error, 'duplicate_name') && error.existingId).toBe(existing.id);
});

it('o mesmo título pode existir em disciplinas diferentes', async () => {
  await topics.create({ subjectId: calculus.id, title: 'Vetores' });
  await expect(topics.create({ subjectId: physics.id, title: 'Vetores' })).resolves.toMatchObject({
    subjectId: physics.id,
  });
});

it('título de tópico excluído pode ser reutilizado', async () => {
  const old = await topics.create({ subjectId: calculus.id, title: 'Limites' });
  await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [old.id]);
  await expect(topics.create({ subjectId: calculus.id, title: 'Limites' })).resolves.toBeDefined();
});

it('getById de id desconhecido → null', async () => {
  expect(await topics.getById('nao-existe' as StudyTopicId)).toBeNull();
});
