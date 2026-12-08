import { draftToNewEvent, draftToPatch } from '@/core/agenda/eventDraft';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';
import { useEventRepository } from '@/core/agenda/useEventRepository';
import { useEventSeriesService } from '@/core/agenda/useEventSeriesService';
import type { ModuleEventForm } from '@/core/modules/types';

import { occurrenceHasData } from './occurrenceData';
import { useStudyBlockForm } from './study/useStudyBlockForm';

function isStudyBlock({ moduleType, kind }: ModuleKind): boolean {
  return moduleType === 'study' && kind === 'study_block';
}

/** Tipos em que "Repetir" aparece. Bloco de estudo recorrente chega na parte 9c. */
export function acceptsRecurrence(moduleKind: ModuleKind): boolean {
  return !isStudyBlock(moduleKind);
}

/**
 * Parte do formulário de evento que depende do módulo (como focusPanels faz para o Modo Foco).
 * Bloco de estudo: disciplina e tópico, gravados junto com o evento. Os demais tipos não têm campos
 * extras e gravam só o evento.
 *
 * `editing` = evento aberto na edição (null na criação). Todos os hooks rodam sempre (regra dos
 * hooks); o do estudo só carrega algo quando o evento é um bloco de estudo.
 */
export function useModuleEventForm(
  moduleKind: ModuleKind,
  editing: AgendaEvent | null,
): ModuleEventForm {
  const events = useEventRepository();
  const series = useEventSeriesService();
  const studyBlock = isStudyBlock(moduleKind);
  const study = useStudyBlockForm(studyBlock ? editing : null);
  if (studyBlock) return study;

  return {
    status: 'ready',
    retry: () => undefined,
    section: null,
    valid: true,
    titleFallback: null,
    // Com repetição: cria a série e as repetições; devolve a primeira.
    create: (draft) =>
      draft.recurrence === null
        ? events.create(draftToNewEvent(draft, moduleKind))
        : series.create(draftToNewEvent(draft, moduleKind), draft.recurrence),
    // Repetição: só ela vira exceção, ou a série é dividida a partir dela (com a regra do
    // formulário). Evento avulso: edição simples.
    update: (event, draft, scope) =>
      event.occurrence === null
        ? events.update(event.id, draftToPatch(draft))
        : series.updateOccurrence(
            event.id,
            { patch: draftToPatch(draft), rule: draft.recurrence },
            scope,
            occurrenceHasData,
          ),
  };
}
