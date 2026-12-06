import { isAppError } from '@/core/errors';
import { isUuidV7 } from '@/core/ids/uuidv7';
import type { StudySubjectRepository } from '@/modules/study/subjectRepository';
import { createStudySubjectRepository, rowToStudySubject } from '@/modules/study/subjectRepository';
import type { StudySubjectId } from '@/modules/study/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

let harness: RepositoryHarness;
let subjects: StudySubjectRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  subjects = createStudySubjectRepository(harness.deps);
});
afterEach(() => harness.close());

async function storedNameKey(id: string): Promise<string | undefined> {
  const row = await harness.handle.db.getFirst<{ name_key: string }>(
    'SELECT name_key FROM study_subjects WHERE id = ?',
    [id],
  );
  return row?.name_key;
}

async function liveCount(): Promise<number> {
  const row = await harness.handle.db.getFirst<{ n: number }>(
    'SELECT count(*) AS n FROM study_subjects WHERE deleted_at IS NULL',
  );
  return row?.n ?? -1;
}

const MISSING = '0190a000-0000-7000-8000-000000000000' as StudySubjectId;

describe('create', () => {
  it('grava nome limpo para exibição e name_key normalizado', async () => {
    const subject = await subjects.create({ name: '  Cálculo   I ' });

    expect(isUuidV7(subject.id)).toBe(true);
    expect(subject).toMatchObject({
      name: 'Cálculo I',
      isDemo: false,
      createdAt: harness.clock.now(),
      updatedAt: harness.clock.now(),
      deletedAt: null,
    });
    expect(await storedNameKey(subject.id)).toBe('calculo i');
    expect(await subjects.getById(subject.id)).toEqual(subject);
  });

  it('grava isDemo', async () => {
    const subject = await subjects.create({ name: 'Demo', isDemo: true });
    expect(await subjects.getById(subject.id)).toMatchObject({ isDemo: true });
  });

  it('nome repetido (acento/maiúscula/espaços) → DuplicateNameError com o ID existente', async () => {
    const original = await subjects.create({ name: 'Cálculo' });
    const error = await rejectionOf(subjects.create({ name: '  CALCULO ' }));

    if (!isAppError(error, 'duplicate_name')) throw error;
    expect(error).toMatchObject({
      entity: 'study_subject',
      nameKey: 'calculo',
      existingId: original.id,
    });
    expect(await liveCount()).toBe(1);
  });

  it.each(['', '   ', '́'])('nome vazio %p → ValidationError', async (name) => {
    const error = await rejectionOf(subjects.create({ name }));
    expect(error).toMatchObject({
      code: 'validation',
      issues: [{ field: 'name', rule: 'required' }],
    });
    expect(await liveCount()).toBe(0);
  });

  it('toque duplo em "Salvar" (duas criações em paralelo): só uma grava', async () => {
    const results = await Promise.allSettled([
      subjects.create({ name: 'Física' }),
      subjects.create({ name: 'FISICA' }),
    ]);

    const created = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(created).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({
      code: 'duplicate_name',
      existingId: created[0]?.value.id,
    });
    expect(await liveCount()).toBe(1);
    // As duas verificações prévias passaram (a fila as executa antes dos INSERTs): quem barrou
    // foi o índice UNIQUE, convertido pelo plano B, que faz a 3ª consulta por name_key.
    const nameKeyLookups = harness.recorder.queries.filter((q) =>
      q.sql.startsWith('SELECT id FROM study_subjects WHERE name_key'),
    );
    expect(nameKeyLookups).toHaveLength(3);
  });

  it('funciona dentro de uma transação', async () => {
    await harness.handle.db.transaction(async (tx) => {
      const inTx = createStudySubjectRepository({ ...harness.deps, db: tx });
      await inTx.create({ name: 'Química' });
      await expect(inTx.create({ name: 'quimica' })).rejects.toMatchObject({
        code: 'duplicate_name',
      });
    });
    expect(await liveCount()).toBe(1);
  });
});

describe('findByName', () => {
  it('acha pelo nome normalizado; vazio ou inexistente → null', async () => {
    const subject = await subjects.create({ name: 'Cálculo' });
    expect(await subjects.findByName('calculo')).toEqual(subject);
    expect(await subjects.findByName('   ')).toBeNull();
    expect(await subjects.findByName('Física')).toBeNull();
  });
});

describe('list', () => {
  it('ordem alfabética sem considerar acento ou maiúscula; ignora excluídas', async () => {
    await subjects.create({ name: 'Química' });
    const deleted = await subjects.create({ name: 'Artes' });
    await subjects.create({ name: 'Álgebra' });
    await subjects.create({ name: 'biologia' });
    await subjects.softDelete(deleted.id);

    expect((await subjects.list()).map((s) => s.name)).toEqual(['Álgebra', 'biologia', 'Química']);
  });
});

describe('rename', () => {
  it('troca nome e name_key e avança updatedAt', async () => {
    const subject = await subjects.create({ name: 'Calculo' });
    harness.clock.advance(1_000);

    const renamed = await subjects.rename(subject.id, 'Cálculo Diferencial');
    expect(renamed).toEqual({
      ...subject,
      name: 'Cálculo Diferencial',
      updatedAt: harness.clock.now(),
    });
    expect(await storedNameKey(subject.id)).toBe('calculo diferencial');
  });

  it('corrigir só acento/maiúscula do próprio nome não conflita consigo mesmo', async () => {
    const subject = await subjects.create({ name: 'calculo' });
    expect(await subjects.rename(subject.id, 'Cálculo')).toMatchObject({ name: 'Cálculo' });
  });

  it('nome de outra disciplina → DuplicateNameError e nada muda', async () => {
    const fisica = await subjects.create({ name: 'Física' });
    const quimica = await subjects.create({ name: 'Química' });

    await expect(subjects.rename(quimica.id, 'fisica')).rejects.toMatchObject({
      code: 'duplicate_name',
      existingId: fisica.id,
    });
    expect(await subjects.getById(quimica.id)).toEqual(quimica);
  });

  it('mesmo nome → nada é gravado', async () => {
    const subject = await subjects.create({ name: 'Física' });
    const before = harness.recorder.queries.length;
    expect(await subjects.rename(subject.id, '  Física ')).toEqual(subject);
    expect(harness.recorder.queries.slice(before).some((q) => q.sql.includes('UPDATE'))).toBe(
      false,
    );
  });

  it('nome vazio → ValidationError; inexistente ou excluída → null', async () => {
    const subject = await subjects.create({ name: 'Física' });
    await expect(subjects.rename(subject.id, ' ')).rejects.toMatchObject({ code: 'validation' });
    expect(await subjects.rename(MISSING, 'x')).toBeNull();
    await subjects.softDelete(subject.id);
    expect(await subjects.rename(subject.id, 'x')).toBeNull();
  });
});

describe('softDelete', () => {
  it('some das leituras, libera o nome para reuso e mantém a linha física', async () => {
    const original = await subjects.create({ name: 'Cálculo' });

    expect(await subjects.softDelete(original.id)).toBe(true);
    expect(await subjects.softDelete(original.id)).toBe(false);
    expect(await subjects.getById(original.id)).toBeNull();
    expect(await subjects.findByName('Cálculo')).toBeNull();

    const recreated = await subjects.create({ name: 'Cálculo' });
    expect(recreated.id).not.toBe(original.id);
    expect(await storedNameKey(original.id)).toBe('calculo');
  });
});

describe('rowToStudySubject', () => {
  it('is_demo fora de 0/1 → DataIntegrityError', () => {
    expect(() =>
      rowToStudySubject({
        id: 's1',
        name: 'x',
        name_key: 'x',
        is_demo: 2,
        created_at: 0,
        updated_at: 0,
        deleted_at: null,
      }),
    ).toThrow(expect.objectContaining({ code: 'data_integrity', table: 'study_subjects' }));
  });
});
