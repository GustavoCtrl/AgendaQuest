import { isAppError } from '@/core/errors';
import type { WorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import type { WorkoutExerciseId } from '@/modules/health/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

let harness: RepositoryHarness;
let exercises: WorkoutExerciseRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  exercises = createWorkoutExerciseRepository(harness.deps);
});
afterEach(() => harness.close());

async function storedNameKey(id: string): Promise<string | undefined> {
  const row = await harness.handle.db.getFirst<{ name_key: string }>(
    'SELECT name_key FROM workout_exercises WHERE id = ?',
    [id],
  );
  return row?.name_key;
}

function sqlSince(index: number): string[] {
  return harness.recorder.queries.slice(index).map((q) => q.sql);
}

const MISSING = '0190a000-0000-7000-8000-000000000000' as WorkoutExerciseId;

describe('create', () => {
  it('grava nome, name_key e grupo muscular limpos', async () => {
    const exercise = await exercises.create({ name: 'Elevação  lateral', muscleGroup: ' Ombros ' });

    expect(exercise).toMatchObject({ name: 'Elevação lateral', muscleGroup: 'Ombros' });
    expect(await storedNameKey(exercise.id)).toBe('elevacao lateral');
    expect(await exercises.getById(exercise.id)).toEqual(exercise);
  });

  it('grupo muscular vazio ou ausente vira null', async () => {
    expect(await exercises.create({ name: 'Supino', muscleGroup: '  ' })).toMatchObject({
      muscleGroup: null,
    });
    expect(await exercises.create({ name: 'Remada' })).toMatchObject({ muscleGroup: null });
  });

  it('"Elevação lateral" e "elevacao  LATERAL" são o mesmo exercício', async () => {
    const original = await exercises.create({ name: 'Elevação lateral' });
    const error = await rejectionOf(exercises.create({ name: 'elevacao  LATERAL' }));
    if (!isAppError(error, 'duplicate_name')) throw error;
    expect(error).toMatchObject({ entity: 'workout_exercise', existingId: original.id });
  });

  it('"Pull-up" e "Pull up" convivem (pontuação é mantida)', async () => {
    await exercises.create({ name: 'Pull-up' });
    await expect(exercises.create({ name: 'Pull up' })).resolves.toMatchObject({ name: 'Pull up' });
  });

  it('nome vazio → ValidationError', async () => {
    await expect(exercises.create({ name: '  ' })).rejects.toMatchObject({
      code: 'validation',
      issues: [{ field: 'name', rule: 'required' }],
    });
  });
});

describe('findByName e list', () => {
  it('acha pelo nome normalizado e lista em ordem alfabética sem acento', async () => {
    const elevacao = await exercises.create({ name: 'Elevação lateral' });
    await exercises.create({ name: 'Supino reto' });
    await exercises.create({ name: 'agachamento' });

    expect(await exercises.findByName('ELEVACAO LATERAL')).toEqual(elevacao);
    expect(await exercises.findByName('')).toBeNull();
    expect((await exercises.list()).map((e) => e.name)).toEqual([
      'agachamento',
      'Elevação lateral',
      'Supino reto',
    ]);
  });
});

describe('update', () => {
  it('muda só o grupo muscular: grava só essa coluna e não consulta o name_key', async () => {
    const exercise = await exercises.create({ name: 'Supino', muscleGroup: 'Peito' });
    harness.clock.advance(1_000);
    const before = harness.recorder.queries.length;

    expect(await exercises.update(exercise.id, { muscleGroup: 'Peitoral' })).toEqual({
      ...exercise,
      muscleGroup: 'Peitoral',
      updatedAt: harness.clock.now(),
    });
    const sql = sqlSince(before);
    expect(sql.filter((s) => s.includes('UPDATE'))).toEqual([
      expect.stringMatching(/SET muscle_group = \?, updated_at = \?/),
    ]);
    expect(sql.some((s) => s.includes('name_key = ?') && s.includes('SELECT'))).toBe(false);
  });

  it('renomeia (nome + name_key) e permite corrigir só acento do próprio nome', async () => {
    const exercise = await exercises.create({ name: 'Elevacao lateral' });
    expect(await exercises.update(exercise.id, { name: 'Elevação lateral' })).toMatchObject({
      name: 'Elevação lateral',
    });
    expect(await exercises.update(exercise.id, { name: 'Elevação frontal' })).toMatchObject({
      name: 'Elevação frontal',
    });
    expect(await storedNameKey(exercise.id)).toBe('elevacao frontal');
  });

  it('nome de outro exercício → DuplicateNameError e nada muda', async () => {
    const supino = await exercises.create({ name: 'Supino' });
    const remada = await exercises.create({ name: 'Remada', muscleGroup: 'Costas' });

    await expect(
      exercises.update(remada.id, { name: 'SUPINO', muscleGroup: 'Peito' }),
    ).rejects.toMatchObject({ code: 'duplicate_name', existingId: supino.id });
    expect(await exercises.getById(remada.id)).toEqual(remada);
  });

  it('muscleGroup: null apaga; patch sem mudança não grava nada', async () => {
    const exercise = await exercises.create({ name: 'Supino', muscleGroup: 'Peito' });
    const cleared = await exercises.update(exercise.id, { muscleGroup: null });
    expect(cleared).toMatchObject({ muscleGroup: null });

    const before = harness.recorder.queries.length;
    expect(await exercises.update(exercise.id, { name: ' Supino ', muscleGroup: '' })).toEqual(
      cleared,
    );
    expect(sqlSince(before).some((s) => s.includes('UPDATE'))).toBe(false);
  });

  it('nome vazio → ValidationError; inexistente ou excluído → null', async () => {
    const exercise = await exercises.create({ name: 'Supino' });
    await expect(exercises.update(exercise.id, { name: '' })).rejects.toMatchObject({
      code: 'validation',
    });
    expect(await exercises.update(MISSING, { muscleGroup: 'x' })).toBeNull();
    await exercises.softDelete(exercise.id);
    expect(await exercises.update(exercise.id, { muscleGroup: 'x' })).toBeNull();
  });
});

describe('softDelete', () => {
  it('some das leituras e libera o nome para reuso', async () => {
    const original = await exercises.create({ name: 'Supino' });
    expect(await exercises.softDelete(original.id)).toBe(true);
    expect(await exercises.softDelete(original.id)).toBe(false);
    expect(await exercises.list()).toEqual([]);

    const recreated = await exercises.create({ name: 'supino' });
    expect(recreated.id).not.toBe(original.id);
  });
});
