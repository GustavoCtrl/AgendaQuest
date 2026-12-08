import {
  captureIssues,
  countLines,
  draftFromContent,
  EMPTY_CAPTURE,
  summaryCounterText,
} from '@/modules/study/studyCapture';
import type { StudySessionContent, StudySessionId } from '@/modules/study/types';

describe('countLines', () => {
  it.each([
    ['', 0],
    ['   ', 0],
    ['uma', 1],
    ['uma\nduas', 2],
    ['uma\n\n  \nduas\n', 2],
  ])('%j → %d', (text, lines) => {
    expect(countLines(text)).toBe(lines);
  });
});

it('contador do Resumo em Branco com a dica de 5 a 10', () => {
  expect(summaryCounterText('')).toBe('Nenhuma linha · dica: 5 a 10');
  expect(summaryCounterText('a')).toBe('1 linha · dica: 5 a 10');
  expect(summaryCounterText('a\nb\nc')).toBe('3 linhas · dica: 5 a 10');
});

describe('captureIssues', () => {
  it('Resumo em Branco e Feynman são obrigatórios (só espaços não vale)', () => {
    expect(captureIssues({ ...EMPTY_CAPTURE, blankSummary: '  ' })).toEqual([
      { field: 'blankSummary', rule: 'required' },
      { field: 'feynmanExplanation', rule: 'required' },
    ]);
  });

  it('âncoras são opcionais; 1 linha já basta (5 a 10 é só dica)', () => {
    expect(captureIssues({ ...EMPTY_CAPTURE, blankSummary: 'a', feynmanExplanation: 'b' })).toEqual(
      [],
    );
  });
});

it('draftFromContent: nada gravado → vazio; âncora null → ""', () => {
  expect(draftFromContent(null)).toEqual(EMPTY_CAPTURE);
  const content: StudySessionContent = {
    sessionId: 's' as StudySessionId,
    blankSummary: 'resumo',
    feynmanExplanation: 'feynman',
    anchors: { looksLike: 'parece', whyExists: null, whereBreaks: null },
    updatedAt: 1,
  };
  expect(draftFromContent(content)).toEqual({
    blankSummary: 'resumo',
    feynmanExplanation: 'feynman',
    looksLike: 'parece',
    whyExists: '',
    whereBreaks: '',
  });
});
