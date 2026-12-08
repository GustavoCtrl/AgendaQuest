import { useEffect, useState } from 'react';

import { draftToNewEvent, draftToPatch } from '@/core/agenda/eventDraft';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';
import { ValidationError } from '@/core/errors';
import type { ModuleEventForm } from '@/core/modules/types';

import type { StudyTargetDraft } from './StudyTargetField';
import { EMPTY_STUDY_TARGET, StudyTargetField, studyBlockTitle } from './StudyTargetField';
import { useStudyBlockService } from './useStudyRepositories';

const STUDY_BLOCK: ModuleKind = { moduleType: 'study', kind: 'study_block' };

type Loaded =
  | { readonly status: 'ready'; readonly target: StudyTargetDraft; readonly locked: boolean }
  | { readonly status: 'error' };

const CREATING: Loaded = { status: 'ready', target: EMPTY_STUDY_TARGET, locked: false };

/**
 * Formulário do bloco de estudo: Disciplina e Tópico no topo, título padrão "Disciplina — Tópico"
 * e gravação do evento junto com a sessão. `editing` = bloco aberto na edição; null = criação.
 */
export function useStudyBlockForm(editing: AgendaEvent | null): ModuleEventForm {
  const blocks = useStudyBlockService();
  const [attempt, setAttempt] = useState(0);
  /** O que a pessoa escolheu nesta tela; null = ainda vale o que veio do banco. */
  const [chosen, setChosen] = useState<StudyTargetDraft | null>(null);
  /** Guardado com a chave da carga: chave diferente = ainda carregando. */
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly value: Loaded } | null>(
    null,
  );

  const editingId = editing?.id ?? null;
  const key = `${editingId}#${attempt}`;

  useEffect(() => {
    if (editingId === null) return;
    let active = true;
    blocks.details(editingId).then(
      (details) => {
        if (!active) return;
        setLoaded({
          key,
          value: {
            status: 'ready',
            target: details?.target ?? EMPTY_STUDY_TARGET,
            locked: details !== null && details.session.studiedAt !== null,
          },
        });
      },
      () => {
        if (active) setLoaded({ key, value: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [blocks, editingId, key]);

  const state: Loaded | null =
    editingId === null ? CREATING : loaded?.key === key ? loaded.value : null;
  const ready = state?.status === 'ready' ? state : null;
  const target = chosen ?? ready?.target ?? EMPTY_STUDY_TARGET;

  function topicIdOrThrow() {
    if (target.topic === null) throw new ValidationError([{ field: 'topicId', rule: 'required' }]);
    return target.topic.id;
  }

  return {
    status: state === null ? 'loading' : state.status,
    retry: () => setAttempt((n) => n + 1),
    section:
      ready === null
        ? null
        : (attempted) => (
            <StudyTargetField
              value={target}
              onChange={setChosen}
              showErrors={attempted}
              locked={ready.locked}
            />
          ),
    valid: target.topic !== null,
    // Edição: o tópico escolhido difere do que veio do banco.
    changed: ready !== null && chosen !== null && chosen.topic?.id !== ready.target.topic?.id,
    titleFallback: studyBlockTitle(target),
    // Com repetição: série com o tópico; cada repetição nasce com a sua sessão.
    create: (draft) =>
      draft.recurrence === null
        ? blocks.create(draftToNewEvent(draft, STUDY_BLOCK), topicIdOrThrow())
        : blocks.createSeries(
            draftToNewEvent(draft, STUDY_BLOCK),
            draft.recurrence,
            topicIdOrThrow(),
          ),
    update: (event, draft, scope) =>
      event.occurrence === null
        ? blocks.update(event.id, draftToPatch(draft), topicIdOrThrow())
        : blocks.updateOccurrence(
            event.id,
            draftToPatch(draft),
            draft.recurrence,
            topicIdOrThrow(),
            scope,
          ),
  };
}
