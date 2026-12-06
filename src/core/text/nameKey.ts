import type { Brand } from '../types/brand';

/** Nome normalizado para unicidade (colunas `name_key`). Só se obtém via toNameKey. */
export type NameKey = Brand<string, 'NameKey'>;

/**
 * Bloco Unicode "Combining Diacritical Marks": cobre todos os acentos do português (´ ` ^ ~ ¨ ¸).
 * Faixa explícita em vez de \p{M}: não depende de suporte a property escapes no Hermes.
 */
const COMBINING_MARKS = /[̀-ͯ]/g;
/** \s inclui espaço não separável (NBSP), tabulação e quebras de linha. */
const WHITESPACE_RUN = /\s+/g;

/**
 * "  Elevação   Lateral " → "elevacao lateral".
 *
 * Ordem importa: minúsculas ANTES da decomposição, porque toLowerCase('İ') gera 'i' + U+0307,
 * e a marca só é removida se a decomposição/remoção vier depois.
 * Pontuação e hífen são mantidos: "Pull-up" ≠ "Pull up" (regra simples e previsível).
 * toLowerCase (e não toLocaleLowerCase) para o resultado não depender do idioma do aparelho.
 *
 * O NFC final recompõe o que o NFD separou fora da faixa removida (ex.: sílabas coreanas),
 * para a chave sair igual com entrada em NFC ou NFD.
 *
 * Retorna '' para nome só com espaços: quem chama valida "nome obrigatório" antes.
 */
export function toNameKey(name: string): NameKey {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .normalize('NFC')
    .replace(WHITESPACE_RUN, ' ')
    .trim() as NameKey;
}
