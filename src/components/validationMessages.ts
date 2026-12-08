import type { ValidationIssue } from '@/core/errors';

/** Texto em pt-BR para cada regra de validação (campo:regra). Regras sem texto caem no genérico. */
const MESSAGES: Readonly<Record<string, string>> = {
  'title:required': 'Dê um título ao evento.',
  'name:required': 'Informe um nome.',
  'kind:invalid': 'Tipo de evento inválido.',
  'startAt:invalid': 'Horário de início inválido.',
  'endAt:invalid': 'Horário de fim inválido.',
  'endAt:after_start': 'O fim precisa ser depois do início.',
  'endAt:max_span': 'Um evento pode durar no máximo 7 dias.',
  'status:invalid': 'Status inválido.',
  'recurrence:invalid': 'Repetição inválida.',
  'recurrenceWeekdays:required': 'Escolha ao menos um dia da semana.',
  'recurrenceCount:invalid': 'Informe de 1 a 500 vezes.',
  'recurrenceUntil:before_start': 'O último dia precisa ser depois do início.',
  'recurrenceUntil:no_occurrence': 'Nenhuma repetição cai até esse dia.',
};

export const GENERIC_VALIDATION_MESSAGE = 'Valor inválido.';

export function validationMessage(issue: ValidationIssue): string {
  return MESSAGES[`${issue.field}:${issue.rule}`] ?? GENERIC_VALIDATION_MESSAGE;
}

/** Primeira mensagem de cada campo, para mostrar embaixo dele. */
export function messagesByField(
  issues: readonly ValidationIssue[],
): Readonly<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const issue of issues) {
    result[issue.field] ??= validationMessage(issue);
  }
  return result;
}
