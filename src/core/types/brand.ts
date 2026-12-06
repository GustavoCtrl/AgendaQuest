declare const brandTag: unique symbol;

/**
 * Tipo nominal: `Brand<string, 'EventId'>` é uma string em runtime, mas não aceita
 * uma string qualquer nem um Brand diferente (ex.: StudyTopicId). Evita trocar IDs
 * de entidades distintas. Custo zero em runtime.
 */
export type Brand<T, Name extends string> = T & { readonly [brandTag]: Name };
