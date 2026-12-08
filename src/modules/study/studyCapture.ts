import type { ValidationIssue } from '@/core/errors';

import type { StudySessionContent } from './types';

/** O que o usuário escreve na Captura Ativa (spec 3.2, etapa 1). Campos vazios = "". */
export interface StudyCaptureDraft {
  /** Resumo em Branco: de memória, sem consultar a fonte. */
  readonly blankSummary: string;
  /** Explicação Feynman: simples, com analogias e exemplos. */
  readonly feynmanExplanation: string;
  /** "Com o que isso se parece?" */
  readonly looksLike: string;
  /** "Por que isso existe?" */
  readonly whyExists: string;
  /** "Onde essa regra/conceito quebra?" */
  readonly whereBreaks: string;
}

export const EMPTY_CAPTURE: StudyCaptureDraft = {
  blankSummary: '',
  feynmanExplanation: '',
  looksLike: '',
  whyExists: '',
  whereBreaks: '',
};

/** Dica da spec para o Resumo em Branco: só orienta, não bloqueia. */
export const SUMMARY_HINT_LINES = { min: 5, max: 10 } as const;

/** Linhas com texto (linhas em branco não contam). Uma linha longa que quebra na tela conta 1. */
export function countLines(text: string): number {
  return text.split('\n').filter((line) => line.trim() !== '').length;
}

/** "Nenhuma linha", "1 linha", "6 linhas" + a dica. */
export function summaryCounterText(text: string): string {
  const lines = countLines(text);
  const count = lines === 0 ? 'Nenhuma linha' : lines === 1 ? '1 linha' : `${lines} linhas`;
  return `${count} · dica: ${SUMMARY_HINT_LINES.min} a ${SUMMARY_HINT_LINES.max}`;
}

/** Para Concluir: Resumo em Branco e Explicação Feynman preenchidos. Âncoras são opcionais. */
export function captureIssues(draft: StudyCaptureDraft): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (draft.blankSummary.trim() === '') issues.push({ field: 'blankSummary', rule: 'required' });
  if (draft.feynmanExplanation.trim() === '') {
    issues.push({ field: 'feynmanExplanation', rule: 'required' });
  }
  return issues;
}

/** Rascunho a partir do que está gravado (null = nada gravado ainda). */
export function draftFromContent(content: StudySessionContent | null): StudyCaptureDraft {
  if (content === null) return EMPTY_CAPTURE;
  return {
    blankSummary: content.blankSummary,
    feynmanExplanation: content.feynmanExplanation,
    looksLike: content.anchors.looksLike ?? '',
    whyExists: content.anchors.whyExists ?? '',
    whereBreaks: content.anchors.whereBreaks ?? '',
  };
}
