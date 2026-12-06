import type { ValidationIssue } from '../errors';
import type { EpochMs } from '../types/primitives';
import { MAX_EVENT_SPAN_MS, parseModuleKind } from './types';

/** Campos editáveis de um evento, já com os valores finais (após aplicar um patch). */
export interface EventFieldsToValidate {
  readonly moduleType: string;
  readonly kind: string;
  readonly title: string;
  readonly startAt: EpochMs;
  readonly endAt: EpochMs;
}

/**
 * Regras (estáveis, para a tela traduzir):
 * - kind / invalid      → par module_type/kind fora do manifesto
 * - title / required    → título vazio ou só espaços
 * - startAt|endAt / invalid → não é um instante inteiro >= 0
 * - endAt / after_start → fim igual ou anterior ao início
 * - endAt / max_span    → duração acima de 7 dias (MAX_EVENT_SPAN_MS)
 *
 * Espelha os CHECKs de `events`: aqui o erro chega à tela com o campo certo; o banco é a última barreira.
 * Pode ser usada pela tela antes de salvar. Retorna [] quando está tudo certo.
 */
export function validateEventFields(fields: EventFieldsToValidate): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (parseModuleKind(fields.moduleType, fields.kind) === null) {
    issues.push({ field: 'kind', rule: 'invalid' });
  }
  if (fields.title.trim().length === 0) {
    issues.push({ field: 'title', rule: 'required' });
  }

  const startValid = isInstant(fields.startAt);
  const endValid = isInstant(fields.endAt);
  if (!startValid) issues.push({ field: 'startAt', rule: 'invalid' });
  if (!endValid) issues.push({ field: 'endAt', rule: 'invalid' });
  if (startValid && endValid) {
    if (fields.endAt <= fields.startAt) {
      issues.push({ field: 'endAt', rule: 'after_start' });
    } else if (fields.endAt - fields.startAt > MAX_EVENT_SPAN_MS) {
      issues.push({ field: 'endAt', rule: 'max_span' });
    }
  }

  return issues;
}

function isInstant(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
