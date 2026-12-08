import { defaultRule, withMonthInterval } from '@/core/agenda/recurrence';
import type { ModuleType } from '@/core/agenda/types';
import { MODULE_EVENT_KINDS, parseModuleKind } from '@/core/agenda/types';
import {
  MODULE_LIST,
  MODULES,
  moduleDefinition,
  moduleKindLabel,
  NEW_EVENT_TYPES,
  recurrenceForTypeChange,
  titlePlaceholder,
} from '@/core/modules/registry';

const MODULE_TYPES = Object.keys(MODULE_EVENT_KINDS) as ModuleType[];
const HEX_COLOR = /^#[0-9A-F]{6}$/;

describe('registro de módulos', () => {
  it.each(MODULE_TYPES)('%s está registrado com o próprio tipo', (type) => {
    expect(MODULES[type].type).toBe(type);
    expect(moduleDefinition(type)).toBe(MODULES[type]);
  });

  it('não registra módulo que não existe em MODULE_EVENT_KINDS', () => {
    expect(Object.keys(MODULES).sort()).toEqual([...MODULE_TYPES].sort());
  });

  it.each(MODULE_TYPES)('%s tem nome para cada tipo de evento, e só para eles', (type) => {
    const labels: Readonly<Record<string, string>> = MODULES[type].kindLabels;
    expect(Object.keys(labels).sort()).toEqual([...MODULE_EVENT_KINDS[type]].sort());
    for (const label of Object.values(labels)) expect(label.trim()).not.toBe('');
  });

  it('nomes dos módulos são únicos e não vazios', () => {
    const labels = MODULE_LIST.map((definition) => definition.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
  });

  it.each(MODULE_TYPES)('%s usa cores #RRGGBB', (type) => {
    const { background, accent } = MODULES[type].appearance;
    expect(background).toMatch(HEX_COLOR);
    expect(accent).toMatch(HEX_COLOR);
  });

  it('MODULE_LIST segue a ordem de MODULE_EVENT_KINDS', () => {
    expect(MODULE_LIST.map((definition) => definition.type)).toEqual(MODULE_TYPES);
  });
});

describe('moduleKindLabel', () => {
  it('módulo com um só tipo mostra só o nome do módulo', () => {
    expect(moduleKindLabel({ moduleType: 'general', kind: 'generic' })).toBe('Geral');
  });

  it('módulo com vários tipos mostra módulo e tipo', () => {
    expect(moduleKindLabel({ moduleType: 'study', kind: 'review' })).toBe('Estudo · Revisão');
    expect(moduleKindLabel({ moduleType: 'health', kind: 'workout' })).toBe('Saúde · Treino');
  });
});

describe('NEW_EVENT_TYPES', () => {
  it('Geral é o primeiro (padrão); depois Treino, Estudo e Medidas', () => {
    expect(NEW_EVENT_TYPES.map((type) => [type.id, type.label])).toEqual([
      ['general', 'Geral'],
      ['workout', 'Treino'],
      ['study', 'Estudo'],
      ['body_check', 'Medidas'],
    ]);
  });

  it('cada opção é um par módulo/tipo válido, com id único', () => {
    for (const { moduleKind } of NEW_EVENT_TYPES) {
      expect(parseModuleKind(moduleKind.moduleType, moduleKind.kind)).toEqual(moduleKind);
    }
    const ids = NEW_EVENT_TYPES.map((type) => type.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('exemplo de título conforme o tipo; tipo sem exemplo usa o do Geral', () => {
    expect(titlePlaceholder({ moduleType: 'health', kind: 'workout' })).toBe(
      'Ex.: Treino A — peito e tríceps',
    );
    expect(titlePlaceholder({ moduleType: 'study', kind: 'study_block' })).toBe(
      'Ex.: Cálculo — derivadas',
    );
    expect(titlePlaceholder({ moduleType: 'study', kind: 'review' })).toBe(
      titlePlaceholder({ moduleType: 'general', kind: 'generic' }),
    );
  });
});

describe('recurrenceForTypeChange', () => {
  const START = new Date(2026, 11, 8, 9).getTime();
  const type = (id: string) => NEW_EVENT_TYPES.find((option) => option.id === id)!;
  const monthly = defaultRule('monthly', START);
  const weekly = defaultRule('weekly', START);

  it('Medidas marca Mensal quando nada foi escolhido', () => {
    expect(recurrenceForTypeChange(type('general'), type('body_check'), null, START)).toEqual(
      monthly,
    );
  });

  it('repetição escolhida pela pessoa fica', () => {
    expect(recurrenceForTypeChange(type('general'), type('body_check'), weekly, START)).toBe(
      weekly,
    );
    const quarterly = withMonthInterval(monthly, 3);
    expect(recurrenceForTypeChange(type('body_check'), type('general'), quarterly, START)).toBe(
      quarterly,
    );
  });

  it('sair de Medidas com a sugestão intacta tira a repetição', () => {
    expect(recurrenceForTypeChange(type('body_check'), type('workout'), monthly, START)).toBeNull();
  });

  it('tipos sem sugestão não mexem', () => {
    expect(recurrenceForTypeChange(type('general'), type('study'), null, START)).toBeNull();
  });
});
