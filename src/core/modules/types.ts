import type { ReactNode } from 'react';

import type { EventDraft } from '../agenda/eventDraft';
import type { SeriesScope } from '../agenda/eventSeries';
import type { AgendaEvent, EventKindOf, ModuleType } from '../agenda/types';

/** Cores pastel do módulo (spec 2: módulos diferenciados por cores suaves). */
export interface ModuleAppearance {
  /** Fundo pastel do cartão do evento. */
  readonly background: string;
  /** Faixa lateral e detalhes (mais saturado que o fundo). */
  readonly accent: string;
}

/**
 * Identidade de um módulo na interface: nome, cores e nomes dos tipos de evento. Só dados, para
 * que core/ e components/ possam usá-la (eles não podem importar modules/).
 */
export interface ModuleDefinition<M extends ModuleType> {
  readonly type: M;
  readonly label: string;
  readonly appearance: ModuleAppearance;
  /** Nome de cada tipo de evento do módulo; a tipagem exige todos os de MODULE_EVENT_KINDS. */
  readonly kindLabels: Readonly<Record<EventKindOf<M>, string>>;
}

/** Definição de qualquer módulo (união das definições específicas). */
export type AnyModuleDefinition = { readonly [M in ModuleType]: ModuleDefinition<M> }[ModuleType];

/** O que o Modo Foco entrega ao painel de ferramentas de cada módulo (src/modules/focusPanels). */
export interface FocusPanelProps {
  readonly event: AgendaEvent;
  /**
   * O painel gravou uma mudança no evento: a tela passa a mostrar `event` (o que o repositório
   * devolveu). null = o evento não existe mais (ex.: excluído em outra tela).
   */
  readonly onEventChange: (event: AgendaEvent | null) => void;
}

/**
 * A parte do formulário de evento que depende do módulo (src/modules/eventForms): campos extras e
 * como gravar. Ex.: o bloco de estudo pede disciplina e tópico e grava evento + sessão juntos.
 */
export interface ModuleEventForm {
  /** Dados do módulo para a edição. Na criação é sempre 'ready'. */
  readonly status: 'loading' | 'error' | 'ready';
  readonly retry: () => void;
  /** Campos extras no topo do formulário. `attempted` = já tentou salvar (mostrar os erros). */
  readonly section: ((attempted: boolean) => ReactNode) | null;
  /** false = os campos extras ainda não deixam salvar. */
  readonly valid: boolean;
  /** Na edição: os campos extras mudaram (ex.: outro tópico). Conta como alteração a salvar. */
  readonly changed: boolean;
  /** Título usado se o campo ficar vazio (aparece como exemplo no campo). null = obrigatório. */
  readonly titleFallback: string | null;
  /** Grava o evento novo. Lança ValidationError se o banco recusar. */
  create(draft: EventDraft): Promise<AgendaEvent>;
  /**
   * Grava a edição. `scope`: só este evento ou também os próximos da série (evento avulso: sempre
   * 'this'). null = o evento não existe mais.
   */
  update(event: AgendaEvent, draft: EventDraft, scope: SeriesScope): Promise<AgendaEvent | null>;
}
