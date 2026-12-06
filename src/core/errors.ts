/**
 * Erros de domínio. Cada um tem um `code` estável: a UI e os testes podem decidir pelo código
 * (isAppError) em vez de depender de `instanceof`, que falha quando o erro cruza contextos
 * (ex.: sandbox do Jest) ou quando o Babel transpila `extends Error`.
 * Mensagens em inglês: vão para logs; o texto para o usuário é montado na UI a partir dos dados.
 */
export type AppErrorCode = 'validation' | 'duplicate_name' | 'data_integrity';

export abstract class AppError extends Error {
  abstract readonly code: AppErrorCode;
}

export function isAppError<C extends AppErrorCode>(
  error: unknown,
  code: C,
): error is Extract<KnownAppError, { code: C }> {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === code
  );
}

/** Um problema por campo, para a tela marcar o campo certo. `rule` é estável (ex.: 'required'). */
export interface ValidationIssue {
  readonly field: string;
  readonly rule: string;
}

/** Entrada inválida, detectada no TypeScript antes de chegar aos CHECKs do banco. */
export class ValidationError extends AppError {
  readonly code = 'validation';
  readonly issues: readonly ValidationIssue[];

  constructor(issues: readonly ValidationIssue[]) {
    super(`Validation failed: ${issues.map((issue) => `${issue.field}:${issue.rule}`).join(', ')}`);
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

/**
 * Já existe um registro vivo com o mesmo name_key ("Elevação" = "elevacao").
 * `existingId` permite à tela oferecer "usar o existente".
 */
export class DuplicateNameError extends AppError {
  readonly code = 'duplicate_name';
  readonly entity: string;
  readonly nameKey: string;
  readonly existingId: string;

  constructor(entity: string, nameKey: string, existingId: string) {
    super(`${entity} with name_key "${nameKey}" already exists (${existingId}).`);
    this.name = 'DuplicateNameError';
    this.entity = entity;
    this.nameKey = nameKey;
    this.existingId = existingId;
  }
}

/**
 * Linha do banco que não corresponde ao domínio (ex.: `kind` desconhecido). Indica bug ou dado
 * corrompido: falha alto em vez de esconder o registro em silêncio.
 */
export class DataIntegrityError extends AppError {
  readonly code = 'data_integrity';
  readonly table: string;
  readonly rowId: string | null;

  constructor(table: string, rowId: string | null, detail: string) {
    super(`Invalid row in ${table}${rowId === null ? '' : ` (${rowId})`}: ${detail}`);
    this.name = 'DataIntegrityError';
    this.table = table;
    this.rowId = rowId;
  }
}

type KnownAppError = ValidationError | DuplicateNameError | DataIntegrityError;
