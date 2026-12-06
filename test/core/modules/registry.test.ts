import type { ModuleType } from '@/core/agenda/types';
import { MODULE_EVENT_KINDS } from '@/core/agenda/types';
import { MODULE_LIST, MODULES, moduleDefinition, moduleKindLabel } from '@/core/modules/registry';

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
