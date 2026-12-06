import {
  DataIntegrityError,
  DuplicateNameError,
  isAppError,
  ValidationError,
} from '@/core/errors';

describe('erros de domínio', () => {
  it('ValidationError lista os campos e regras', () => {
    const error = new ValidationError([
      { field: 'title', rule: 'required' },
      { field: 'endAt', rule: 'after_start' },
    ]);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ValidationError');
    expect(error.message).toBe('Validation failed: title:required, endAt:after_start');
    expect(error.issues).toHaveLength(2);
  });

  it('DuplicateNameError carrega o ID do registro existente', () => {
    const error = new DuplicateNameError('workout_exercise', 'elevacao lateral', 'abc');
    expect(error.existingId).toBe('abc');
    expect(error.message).toContain('elevacao lateral');
  });

  it('DataIntegrityError identifica tabela e linha', () => {
    expect(new DataIntegrityError('events', 'id-1', 'unknown kind "x"').message).toBe(
      'Invalid row in events (id-1): unknown kind "x"',
    );
    expect(new DataIntegrityError('character_stats', null, 'missing').rowId).toBeNull();
  });

  it('isAppError decide pelo code, sem depender de instanceof', () => {
    const duplicate = new DuplicateNameError('study_subject', 'calculo', 'id-2');
    expect(isAppError(duplicate, 'duplicate_name')).toBe(true);
    expect(isAppError(duplicate, 'validation')).toBe(false);
    // Objeto de outro contexto (ex.: serializado), mesmo code: ainda reconhecido.
    expect(isAppError({ code: 'validation', issues: [] }, 'validation')).toBe(true);
    expect(isAppError(new Error('x'), 'validation')).toBe(false);
    expect(isAppError(null, 'validation')).toBe(false);
    expect(isAppError('validation', 'validation')).toBe(false);
  });

  it('isAppError estreita o tipo', () => {
    const error: unknown = new DuplicateNameError('study_subject', 'calculo', 'id-2');
    if (!isAppError(error, 'duplicate_name')) throw new Error('esperava duplicate_name');
    expect(error.existingId).toBe('id-2');
  });
});
