import type { RecurrenceRule } from '../agenda/recurrence';
import { defaultRule, sameRule } from '../agenda/recurrence';
import type { ModuleKind, ModuleType } from '../agenda/types';
import type { EpochMs } from '../types/primitives';
import { MODULE_EVENT_KINDS } from '../agenda/types';
import type { AnyModuleDefinition, ModuleDefinition } from './types';

/**
 * Registro dos módulos: nome, cores pastel e nome de cada tipo de evento. A tipagem exige uma
 * definição para cada módulo de MODULE_EVENT_KINDS: ao adicionar um módulo lá, este arquivo deixa
 * de compilar até ele ser registrado aqui. As ferramentas de cada módulo (componentes) ficam em
 * src/modules/.
 */
export const MODULES: { readonly [M in ModuleType]: ModuleDefinition<M> } = {
  general: {
    type: 'general',
    label: 'Geral',
    appearance: { background: '#E8EEF6', accent: '#7A93B8' },
    kindLabels: { generic: 'Evento' },
  },
  health: {
    type: 'health',
    label: 'Saúde',
    appearance: { background: '#E3F2E6', accent: '#6FA67A' },
    kindLabels: { workout: 'Treino', body_check: 'Medidas corporais' },
  },
  study: {
    type: 'study',
    label: 'Estudo',
    appearance: { background: '#EEE8F7', accent: '#9B87C2' },
    kindLabels: {
      study_block: 'Bloco de estudo',
      review: 'Revisão',
      interleaving: 'Prática mista',
    },
  },
};

/** Módulos na ordem de MODULE_EVENT_KINDS (a mesma das telas). */
export const MODULE_LIST: readonly AnyModuleDefinition[] = (
  Object.keys(MODULE_EVENT_KINDS) as ModuleType[]
).map((type) => MODULES[type]);

export function moduleDefinition<M extends ModuleType>(type: M): ModuleDefinition<M> {
  return MODULES[type];
}

/**
 * Nome curto do módulo e do tipo: "Geral", "Estudo · Revisão".
 * Quando o módulo tem um só tipo, o nome do tipo não acrescenta nada e fica de fora.
 */
export function moduleKindLabel({ moduleType, kind }: ModuleKind): string {
  const definition: AnyModuleDefinition = MODULES[moduleType];
  if (MODULE_EVENT_KINDS[moduleType].length === 1) return definition.label;
  const kinds: Readonly<Record<string, string>> = definition.kindLabels;
  return `${definition.label} · ${kinds[kind]}`;
}

/** Um tipo de evento oferecido em "Novo evento". */
export interface NewEventType {
  /** Chave estável da opção na tela. */
  readonly id: string;
  readonly label: string;
  readonly moduleKind: ModuleKind;
  readonly titlePlaceholder: string;
  /** Repetição já marcada ao escolher o tipo (editável). Ex.: medidas, todo mês. */
  readonly suggestedRecurrence?: RecurrenceRule['frequency'];
}

/**
 * Tipos que "Novo evento" oferece, na ordem dos botões (o primeiro é o padrão). Revisão e prática
 * mista vêm com a repetição espaçada (Fase 2).
 */
export const NEW_EVENT_TYPES: readonly [NewEventType, ...NewEventType[]] = [
  {
    id: 'general',
    label: 'Geral',
    moduleKind: { moduleType: 'general', kind: 'generic' },
    titlePlaceholder: 'Ex.: Consulta, reunião, pagar conta',
  },
  {
    id: 'workout',
    label: 'Treino',
    moduleKind: { moduleType: 'health', kind: 'workout' },
    titlePlaceholder: 'Ex.: Treino A — peito e tríceps',
  },
  {
    id: 'study',
    label: 'Estudo',
    moduleKind: { moduleType: 'study', kind: 'study_block' },
    titlePlaceholder: 'Ex.: Cálculo — derivadas',
  },
  {
    id: 'body_check',
    label: 'Medidas',
    moduleKind: { moduleType: 'health', kind: 'body_check' },
    titlePlaceholder: 'Ex.: Medidas do mês',
    suggestedRecurrence: 'monthly',
  },
];

/**
 * Repetição ao trocar o tipo na criação: o tipo novo com sugestão a marca se nada foi escolhido; ao
 * sair de um tipo com sugestão, ela some se ainda estiver como veio. Escolha da pessoa fica.
 */
export function recurrenceForTypeChange(
  from: NewEventType | undefined,
  to: NewEventType,
  current: RecurrenceRule | null,
  startAt: EpochMs,
): RecurrenceRule | null {
  let rule = current;
  if (
    from?.suggestedRecurrence !== undefined &&
    rule !== null &&
    sameRule(rule, defaultRule(from.suggestedRecurrence, startAt))
  ) {
    rule = null;
  }
  if (to.suggestedRecurrence !== undefined && rule === null) {
    rule = defaultRule(to.suggestedRecurrence, startAt);
  }
  return rule;
}

/** Exemplo no campo de título, conforme o tipo do evento (tipos sem exemplo usam o do Geral). */
export function titlePlaceholder({ moduleType, kind }: ModuleKind): string {
  const match = NEW_EVENT_TYPES.find(
    (type) => type.moduleKind.moduleType === moduleType && type.moduleKind.kind === kind,
  );
  return (match ?? NEW_EVENT_TYPES[0]).titlePlaceholder;
}
