import { mix } from '@/core/gamification/avatarColors';

/*
 * Estilo do avatar: vetor editorial com cel-shading limpo. Cada peça tem 2 tons chapados: a cor
 * base e uma faixa de sombra sólida do lado oposto à luz (que vem de cima à esquerda). Contornos
 * finos no tom mais escuro da própria peça, nunca preto.
 */

export const INK = '#2A1A14';
export const WHITE = '#FFFFFF';
/** Base dos contornos (marrom quente) e das sombras (quente, levemente arroxeada). */
export const LINE_DARK = '#2A1712';
export const SHADOW_TONE = '#3B2230';
export const LINE = 0.9;
/** Traço da silhueta: metade fica por baixo do preenchimento, a outra metade é o contorno. */
export const OUTLINE = LINE * 2;

export const lineOf = (color: string) => mix(color, LINE_DARK, 0.48);
export const shadowOf = (color: string, amount = 0.3) => mix(color, SHADOW_TONE, amount);
export const round = (value: number) => Math.round(value * 100) / 100;

/** Referência a um recorte deste desenho (ids únicos por avatar). */
export type Ref = (name: string) => string;
