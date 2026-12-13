import { useMemo } from 'react';

import { useSeriesHooks } from '@/core/agenda/SeriesHooksProvider';
import { useDeviceDependencies } from '@/core/database/useDeviceDependencies';

import type { FlashcardService } from './flashcardService';
import { createFlashcardService } from './flashcardService';
import type { ReviewService } from './reviewService';
import { createReviewService } from './reviewService';
import type { StudyBlockService } from './studyBlocks';
import { createStudyBlockService } from './studyBlocks';
import type { StudySubjectRepository } from './subjectRepository';
import { createStudySubjectRepository } from './subjectRepository';
import type { StudyTopicRepository } from './topicRepository';
import { createStudyTopicRepository } from './topicRepository';

/** Disciplinas ligadas ao banco do aparelho. */
export function useStudySubjectRepository(): StudySubjectRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createStudySubjectRepository(deps), [deps]);
}

/** Tópicos ligados ao banco do aparelho. */
export function useStudyTopicRepository(): StudyTopicRepository {
  const deps = useDeviceDependencies();
  return useMemo(() => createStudyTopicRepository(deps), [deps]);
}

/** Criação e edição de blocos de estudo (evento + sessão) ligadas ao banco do aparelho. */
export function useStudyBlockService(): StudyBlockService {
  const deps = useDeviceDependencies();
  const seriesHooks = useSeriesHooks();
  return useMemo(() => createStudyBlockService(deps, seriesHooks), [deps, seriesHooks]);
}

/** Flashcards (criar, editar, excluir, listar) ligados ao banco do aparelho. */
export function useFlashcardService(): FlashcardService {
  const deps = useDeviceDependencies();
  return useMemo(() => createFlashcardService(deps), [deps]);
}

/** A revisão de flashcards (responder, concluir, pular, reabrir) ligada ao banco do aparelho. */
export function useReviewService(): ReviewService {
  const deps = useDeviceDependencies();
  return useMemo(() => createReviewService(deps), [deps]);
}
