import { toNameKey } from './nameKey';

/**
 * Itens cujo nome contém a busca, sem acento nem maiúscula ("elev" acha "Elevação lateral").
 * Busca vazia devolve todos, na ordem recebida.
 */
export function searchByName<T>(
  items: readonly T[],
  query: string,
  nameOf: (item: T) => string,
): T[] {
  const key = toNameKey(query);
  if (key === '') return [...items];
  return items.filter((item) => toNameKey(nameOf(item)).includes(key));
}

/**
 * Oferecer "Criar 'X'": a busca tem texto e nenhum item tem exatamente esse nome normalizado
 * (criar "elevacao lateral" com "Elevação lateral" na lista daria nome repetido).
 */
export function canCreateName<T>(
  items: readonly T[],
  query: string,
  nameOf: (item: T) => string,
): boolean {
  const key = toNameKey(query);
  return key !== '' && !items.some((item) => toNameKey(nameOf(item)) === key);
}
