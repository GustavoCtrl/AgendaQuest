import { DEFAULT_AVATAR } from './avatarCatalog';
import { ATTRIBUTE_TIER_XP, attributeProgress } from './avatarBody';
import type { AvatarConfig } from './types';

/*
 * Cache do avatar em PNG ("assar", Passo 14b). O desenho em SVG é recalculado só no Editor e quando
 * algo que muda a imagem muda; o resto do app mostra dois PNGs leves guardados no aparelho. Cada
 * imagem é função de uma CHAVE: mudou a chave, assa de novo numa pasta nova (o nome da pasta é a
 * chave, então a imagem antiga nunca fica presa no cache de imagens do Android).
 */

/**
 * Versão da ARTE do avatar. Aumente sempre que o desenho mudar (peças, cores, proporções): todos
 * os PNGs já assados ficam velhos e são refeitos na próxima vez que o avatar aparecer.
 */
export const AVATAR_ART_VERSION = 1;

/**
 * A Força muda o corpo aos poucos (attributeProgress, 0–1). Para não assar de novo a cada ponto de
 * XP, a imagem usa o progresso arredondado PARA BAIXO em degraus de 1/20 (5%): o PNG nunca mostra
 * um físico que ainda não foi conquistado.
 */
export const STRENGTH_STEPS = 20;

/** Altura do corpo inteiro e lado do retrato, em dp, nos PNGs (multiplicados pela densidade). */
export const BAKED_FULL_HEIGHT = 200;
export const BAKED_PORTRAIT_SIZE = 64;

export const AVATAR_FULL_FILE = 'avatar_full.png';
export const AVATAR_PORTRAIT_FILE = 'avatar_portrait.png';

/** Degrau 0..STRENGTH_STEPS do físico para um XP de Força. */
export function strengthStep(strengthXp: number): number {
  return Math.floor(attributeProgress(strengthXp) * STRENGTH_STEPS + 1e-9);
}

/** XP de Força do começo de um degrau: o inverso de attributeProgress, para desenhar o PNG. */
export function strengthXpAtStep(step: number): number {
  const tiers = ATTRIBUTE_TIER_XP.length;
  const clamped = Math.min(STRENGTH_STEPS, Math.max(0, Math.floor(step)));
  const scaled = (clamped / STRENGTH_STEPS) * tiers;
  const tier = Math.floor(scaled);
  if (tier >= tiers) return ATTRIBUTE_TIER_XP[tiers - 1] as number;
  const start = tier === 0 ? 0 : (ATTRIBUTE_TIER_XP[tier - 1] as number);
  const end = ATTRIBUTE_TIER_XP[tier] as number;
  return start + (scaled - tier) * (end - start);
}

/** JSON com as chaves em ordem: a mesma configuração dá o mesmo texto, venha de onde vier. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** FNV-1a de 32 bits em hexadecimal: curto e estável (não é segurança, só identifica a imagem). */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** O que define as duas imagens. `avatar` null = ainda não personalizado (desenha o padrão). */
export interface AvatarBakeInput {
  readonly avatar: AvatarConfig | null;
  readonly strengthXp: number;
  /** PixelRatio.get(): a mesma figura em outra densidade de tela é outro PNG. */
  readonly pixelRatio: number;
}

/** Tudo o que o assador precisa para desenhar, já resolvido a partir da entrada. */
export interface AvatarBakeJob {
  /** Nome da pasta dos PNGs: só letras, números e hífen. */
  readonly key: string;
  readonly avatar: AvatarConfig;
  /** XP de Força do degrau (strengthXpAtStep), não o XP exato. */
  readonly strengthXp: number;
}

export function avatarBakeJob({ avatar, strengthXp, pixelRatio }: AvatarBakeInput): AvatarBakeJob {
  const resolved = avatar ?? DEFAULT_AVATAR;
  const step = strengthStep(strengthXp);
  const hash = fnv1a(
    stableStringify({
      avatar: resolved,
      step,
      pixelRatio,
      full: BAKED_FULL_HEIGHT,
      portrait: BAKED_PORTRAIT_SIZE,
    }),
  );
  return {
    key: `v${AVATAR_ART_VERSION}-${hash}`,
    avatar: resolved,
    strengthXp: strengthXpAtStep(step),
  };
}

/**
 * Pastas de PNG que podem ser apagadas depois de assar `baked`: todas, menos a recém-assada e as
 * que alguma tela ainda está mostrando (`inUse`). Uma tela com dados antigos (ex.: a Agenda em
 * outra aba, antes de recarregar) não perde a imagem dela; sem essa reserva, os dois bakes se
 * apagariam um ao outro sem parar.
 */
export function staleBakeFolders(
  folders: readonly string[],
  baked: string,
  inUse: ReadonlySet<string>,
): readonly string[] {
  return folders.filter((name) => name !== baked && !inUse.has(name));
}
