import { canCreateName, searchByName } from '@/core/text/nameSearch';

const catalog = [
  { id: 'a', name: 'Agachamento livre' },
  { id: 'b', name: 'Elevação lateral' },
  { id: 'c', name: 'Supino reto' },
];
const nameOf = (item: { name: string }) => item.name;
const names = (items: readonly { name: string }[]) => items.map(nameOf);

describe('searchByName', () => {
  it('busca vazia devolve todos, na ordem recebida', () => {
    expect(names(searchByName(catalog, '  ', nameOf))).toEqual([
      'Agachamento livre',
      'Elevação lateral',
      'Supino reto',
    ]);
  });

  it('ignora acento, maiúscula e espaços sobrando; acha no meio do nome', () => {
    expect(names(searchByName(catalog, ' ELEV ', nameOf))).toEqual(['Elevação lateral']);
    expect(names(searchByName(catalog, 'elevacao   lat', nameOf))).toEqual(['Elevação lateral']);
    expect(names(searchByName(catalog, 'reto', nameOf))).toEqual(['Supino reto']);
    expect(searchByName(catalog, 'terra', nameOf)).toEqual([]);
  });

  it('usa o campo que nameOf indica (ex.: título de tópico)', () => {
    const topics = [{ title: 'Derivadas' }, { title: 'Integrais' }];
    expect(searchByName(topics, 'deriv', (topic) => topic.title)).toEqual([{ title: 'Derivadas' }]);
  });
});

describe('canCreateName', () => {
  it('oferece criar só com texto e sem nome igual (normalizado) na lista', () => {
    expect(canCreateName(catalog, '', nameOf)).toBe(false);
    expect(canCreateName(catalog, '   ', nameOf)).toBe(false);
    expect(canCreateName(catalog, 'elevacao LATERAL', nameOf)).toBe(false);
    expect(canCreateName(catalog, 'Elevação', nameOf)).toBe(true);
    expect(canCreateName(catalog, 'Levantamento terra', nameOf)).toBe(true);
    expect(canCreateName([], 'Supino', nameOf)).toBe(true);
  });
});
