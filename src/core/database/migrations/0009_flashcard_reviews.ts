import type { Migration } from './migration';

/**
 * Schema v9 (Passo 13a). IMUTÁVEL após publicado.
 *
 * review_planned_at: início que o app deu ao evento de revisão ao marcá-lo ou movê-lo. Se o
 * início do evento for diferente, a pessoa o mudou e o app não o move mais. NULL fora das
 * revisões.
 *
 * idx_flashcards_topic_due: cards de um tópico que ainda entram nas revisões, por vencimento. A
 * próxima data do tópico é um só passo no índice, e os cards de uma revisão são uma faixa dele. A
 * condição precisa ser escrita igual nas consultas (ACTIVE_CARD em flashcardRepository).
 */
export const migration0009FlashcardReviews: Migration = {
  version: 9,
  name: 'flashcard_reviews',
  sql: `
ALTER TABLE study_sessions ADD COLUMN review_planned_at INTEGER;
CREATE INDEX idx_flashcards_topic_due
  ON flashcards (topic_id, next_review_at)
  WHERE deleted_at IS NULL AND state IN ('new', 'learning', 'review', 'relearning');
`,
};
