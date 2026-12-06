import {
  findLiveIdByNameKey,
  normalizeDisplayName,
  validateName,
  writeWithUniqueName,
} from '@/core/database/uniqueName';
import { toNameKey } from '@/core/text/nameKey';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

describe('normalizeDisplayName', () => {
  it.each([
    ['  Cálculo   I ', 'Cálculo I'],
    ['Elevação lateral', 'Elevação lateral'],
    ['Pull-up', 'Pull-up'],
  ])('%p → %p (mantém acentos e maiúsculas)', (input, expected) => {
    expect(normalizeDisplayName(input)).toBe(expected);
  });
});

describe('validateName', () => {
  it.each(['', '   ', '́', ' ́̃ '])('%p é vazio para o name_key', (name) => {
    expect(validateName('name', name)).toEqual([{ field: 'name', rule: 'required' }]);
  });

  it('aceita nome com conteúdo', () => {
    expect(validateName('name', 'É')).toEqual([]);
  });
});

describe('writeWithUniqueName', () => {
  let harness: RepositoryHarness;
  const TARGET = { table: 'study_subjects', entity: 'study_subject' };

  beforeEach(async () => {
    harness = await createRepositoryHarness();
  });
  afterEach(() => harness.close());

  function insert(id: string, name: string) {
    return harness.handle.db.run(
      `INSERT INTO study_subjects (id, name, name_key, created_at, updated_at) VALUES (?, ?, ?, 0, 0)`,
      [id, name, toNameKey(name)],
    );
  }

  it('recusa nome de tabela que não seja um identificador simples', async () => {
    await expect(
      findLiveIdByNameKey(harness.handle.db, 'study_subjects; DROP TABLE events', toNameKey('x')),
    ).rejects.toThrow('Invalid table name');
  });

  it('erro que não é violação do name_key passa adiante sem conversão', async () => {
    const boom = new Error('disk I/O error');
    const error = await rejectionOf(
      writeWithUniqueName(harness.handle.db, TARGET, toNameKey('x'), null, () =>
        Promise.reject(boom),
      ),
    );
    expect(error).toBe(boom);
  });

  it('corrida: concorrente grava entre a verificação e a escrita → DuplicateNameError', async () => {
    // A verificação prévia vê a tabela vazia; o concorrente entra antes da nossa escrita.
    const error = await rejectionOf(
      writeWithUniqueName(harness.handle.db, TARGET, toNameKey('FÍSICA'), null, async () => {
        await insert('concorrente', 'Física');
        return insert('nosso', 'FÍSICA');
      }),
    );
    expect(error).toMatchObject({
      code: 'duplicate_name',
      entity: 'study_subject',
      existingId: 'concorrente',
    });
  });

  it('violação do UNIQUE sem registro vivo com a chave esperada: relança o erro original', async () => {
    await insert('existente', 'Física');
    // Chave informada ≠ chave gravada (bug de quem chama): não inventa um DuplicateNameError.
    const error = await rejectionOf(
      writeWithUniqueName(harness.handle.db, TARGET, toNameKey('outra'), null, () =>
        insert('novo', 'FÍSICA'),
      ),
    );
    expect(error).toMatchObject({
      message: expect.stringContaining('UNIQUE constraint failed: study_subjects.name_key'),
    });
    expect(error).not.toMatchObject({ code: 'duplicate_name' });
  });
});
