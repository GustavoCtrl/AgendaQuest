import { draftToNewEvent, draftToPatch } from '@/core/agenda/eventDraft';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';
import { useEventRepository } from '@/core/agenda/useEventRepository';
import type { ModuleEventForm } from '@/core/modules/types';

import { useStudyBlockForm } from './study/useStudyBlockForm';

function isStudyBlock({ moduleType, kind }: ModuleKind): boolean {
  return moduleType === 'study' && kind === 'study_block';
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
  const studyBlock = isStudyBlock(moduleKind);
  const study = useStudyBlockForm(studyBlock ? editing : null);
  if (studyBlock) return study;

  return {
    status: 'ready',
    retry: () => undefined,
    section: null,
    valid: true,
    titleFallback: null,
    create: (draft) => events.create(draftToNewEvent(draft, moduleKind)),
    update: (eventId, draft) => events.update(eventId, draftToPatch(draft)),
  };
}
