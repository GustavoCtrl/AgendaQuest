import type { ModuleKind, ModuleType } from '../agenda/types';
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
