import type { HexColor } from '../types/primitives';
import type { AvatarConfig, AvatarLayer, BodyType, Frame, Silhouette } from './types';
import { AVATAR_LAYERS, BODY_TYPES, FRAMES, SILHOUETTES } from './types';

/** Uma opção do editor: o id gravado no JSON e o nome mostrado. */
export interface AvatarOption<T extends string = string> {
  readonly id: T;
  readonly label: string;
  /** Texto de apoio no editor (ex.: a faixa de IMC do tipo de corpo). */
  readonly detail?: string;
}

/**
 * Os 6 tipos de corpo pelas faixas de IMC: o volume de gordura, independente da Força (músculo) e
 * do biotipo (estrutura). Assim cabem do físico definido (Normal com Força alta) ao forte e
 * volumoso, estilo powerlifter (Sobrepeso ou Obesidade I com Força alta).
 *
 * Passo 14c ("Refletir minhas medidas"): o IMC sozinho classifica mal quem é muito musculoso.
 * IMC alto com cintura baixa e Força alta indica musculatura, não obesidade: nesse caso sugerir
 * um tipo de corpo mais magro (a Força já desenha o volume muscular), nunca Obesidade.
 */
export const BODY_TYPE_OPTIONS: readonly AvatarOption<BodyType>[] = [
  { id: 'underweight', label: 'Magreza', detail: 'IMC abaixo de 18,5' },
  { id: 'normal', label: 'Normal', detail: 'IMC de 18,5 a 24,9' },
  { id: 'overweight', label: 'Sobrepeso', detail: 'IMC de 25 a 29,9' },
  { id: 'obese1', label: 'Obesidade grau I', detail: 'IMC de 30 a 34,9' },
  { id: 'obese2', label: 'Obesidade grau II', detail: 'IMC de 35 a 39,9' },
  { id: 'obese3', label: 'Obesidade grau III', detail: 'IMC de 40 ou mais' },
];

export const FRAME_OPTIONS: readonly AvatarOption<Frame>[] = [
  { id: 'ectomorph', label: 'Ectomorfo', detail: 'Estrutura naturalmente mais estreita' },
  { id: 'mesomorph', label: 'Mesomorfo', detail: 'Estrutura intermediária' },
  { id: 'endomorph', label: 'Endomorfo', detail: 'Estrutura mais larga' },
];

export const SILHOUETTE_OPTIONS: readonly AvatarOption<Silhouette>[] = [
  { id: 'male', label: 'Masculino' },
  { id: 'female', label: 'Feminino' },
];

/** 12 tons do bem claro ao retinto, com subtons rosados, neutros, quentes e oliva. */
export const SKIN_TONES: readonly HexColor[] = [
  '#FBE4D6', // muito claro, rosado
  '#F4D3BA', // claro neutro
  '#EBC39E', // claro quente
  '#DDB98C', // claro oliva
  '#CF9670', // médio quente
  '#BF9A6A', // médio oliva
  '#B07A52', // moreno
  '#9A6844', // moreno escuro quente
  '#85583D', // marrom neutro
  '#6E4530', // marrom escuro
  '#573628', // escuro
  '#3D261D', // retinto
];

/** 12 cores: as naturais, grisalho, branco e 3 estilizadas. */
export const HAIR_COLORS: readonly HexColor[] = [
  '#2A211B', // preto
  '#4A3326', // castanho escuro
  '#7A5232', // castanho claro
  '#A27A4A', // loiro escuro
  '#D8B36C', // loiro claro
  '#B4493A', // ruivo
  '#C0662E', // acobreado
  '#8F8F8F', // grisalho
  '#E4E1DA', // branco
  '#6E2436', // vinho
  '#2C3E66', // azul escuro
  '#5E3B7A', // roxo
];

/** 10 cores de roupa (de cima e de baixo, escolhidas à parte). */
export const CLOTHING_COLORS: readonly HexColor[] = [
  '#2B2D33', // preto
  '#F1EEE7', // branco
  '#8A8E96', // cinza
  '#2F3D5C', // azul-marinho
  '#4F86B8', // azul
  '#6B7550', // verde-oliva
  '#7A2E3A', // vinho
  '#CDB894', // bege
  '#C99A2E', // mostarda
  '#8E74B0', // lilás
];

/**
 * Peças de cada camada, na ordem do editor. Uma camada que aceita "nenhuma" (null) diz isso em
 * OPTIONAL_LAYERS. `accessory` ainda não tem peças: os acessórios de evolução são calculados pelo
 * nível (Passo 14c), não escolhidos.
 */
export const AVATAR_PARTS: Readonly<Record<AvatarLayer, readonly AvatarOption[]>> = {
  face: [
    { id: 'oval', label: 'Oval' },
    { id: 'round', label: 'Redondo' },
    { id: 'square', label: 'Quadrado' },
  ],
  hair: [
    { id: 'short', label: 'Curto' },
    { id: 'buzz', label: 'Raspado' },
    { id: 'fade', label: 'Crespo curto (degradê)' },
    { id: 'sideFade', label: 'Degradê lateral' },
    { id: 'undercut', label: 'Topete' },
    { id: 'mohawk', label: 'Moicano' },
    { id: 'curly', label: 'Cacheado' },
    { id: 'afro', label: 'Black power' },
    { id: 'locs', label: 'Dreads' },
    { id: 'pixie', label: 'Pixie' },
    { id: 'bob', label: 'Chanel' },
    { id: 'bangs', label: 'Franja reta' },
    { id: 'wavy', label: 'Ondulado médio' },
    { id: 'long', label: 'Longo liso' },
    { id: 'longWavy', label: 'Longo ondulado' },
    { id: 'ponytail', label: 'Rabo de cavalo' },
    { id: 'braids', label: 'Tranças' },
    { id: 'bun', label: 'Coque' },
  ],
  facialHair: [
    { id: 'stubble', label: 'Por fazer' },
    { id: 'mustache', label: 'Bigode fino' },
    { id: 'fullMustache', label: 'Bigode cheio' },
    { id: 'goatee', label: 'Cavanhaque' },
    { id: 'goateeMustache', label: 'Cavanhaque com bigode' },
    { id: 'anchor', label: 'Âncora' },
    { id: 'chinstrap', label: 'Barba desenhada' },
    { id: 'shortBeard', label: 'Barba curta' },
    { id: 'mediumBeard', label: 'Barba média' },
    { id: 'beard', label: 'Barba cheia' },
    { id: 'longBeard', label: 'Barba longa' },
    { id: 'sideburns', label: 'Costeletas marcadas' },
  ],
  eyes: [
    { id: 'dot', label: 'Pontos' },
    { id: 'round', label: 'Redondos' },
    { id: 'almond', label: 'Amendoados' },
  ],
  glasses: [
    { id: 'round', label: 'Redondos' },
    { id: 'square', label: 'Quadrados' },
  ],
  accessory: [],
  // Roupas por cima do corpo base (roupa íntima, que segue a silhueta): null = sem a peça.
  top: [
    { id: 'tee', label: 'Camiseta' },
    { id: 'tank', label: 'Regata' },
    { id: 'crop', label: 'Cropped' },
    { id: 'polo', label: 'Polo' },
    { id: 'longSleeve', label: 'Manga longa' },
    { id: 'hoodie', label: 'Moletom' },
    { id: 'jacket', label: 'Jaqueta' },
  ],
  bottom: [
    { id: 'jeans', label: 'Calça jeans' },
    { id: 'joggers', label: 'Jogger' },
    { id: 'leggings', label: 'Legging' },
    { id: 'shorts', label: 'Bermuda' },
    { id: 'sportShorts', label: 'Short esportivo' },
    { id: 'skirt', label: 'Saia' },
  ],
};

/**
 * Camadas que podem ficar vazias (sem cabelo, sem barba, sem óculos, sem acessório, sem roupa de
 * cima ou de baixo: aí aparece só a roupa íntima da base).
 */
export const OPTIONAL_LAYERS: ReadonlySet<AvatarLayer> = new Set([
  'hair',
  'facialHair',
  'glasses',
  'accessory',
  'top',
  'bottom',
]);

/** O personagem antes de ser personalizado: neutro, sem barba nem óculos. */
export const DEFAULT_AVATAR: AvatarConfig = {
  version: 1,
  bodyType: 'normal',
  silhouette: 'male',
  frame: 'mesomorph',
  skinTone: '#CF9670',
  hairColor: '#2A211B',
  facialHairColor: '#2A211B',
  topColor: '#4F86B8',
  bottomColor: '#2F3D5C',
  parts: {
    face: 'oval',
    hair: 'short',
    facialHair: null,
    eyes: 'round',
    glasses: null,
    accessory: null,
    top: 'tee',
    bottom: 'jeans',
  },
  reflectMeasurements: false,
};

const HEX = /^#[0-9A-Fa-f]{6}$/;

function isHexColor(value: unknown): value is HexColor {
  return typeof value === 'string' && HEX.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find((option) => option === value) ?? null;
}

/** A peça gravada, se ainda existir no catálogo; senão a padrão da camada. */
function partOrDefault(layer: AvatarLayer, value: unknown): string | null {
  if (value === null && OPTIONAL_LAYERS.has(layer)) return null;
  if (typeof value === 'string' && AVATAR_PARTS[layer].some((option) => option.id === value)) {
    return value;
  }
  return DEFAULT_AVATAR.parts[layer];
}

/** Nomes antigos das silhuetas (antes de Masculino e Feminino). */
const LEGACY_SILHOUETTES: Readonly<Record<string, Silhouette>> = {
  straight: 'male',
  curvy: 'female',
};

/**
 * Lê o JSON de character_stats.avatar_config. null (nunca personalizado), JSON quebrado ou de
 * versão desconhecida = null: o app mostra o avatar padrão e convida a personalizar. Uma cor ou
 * peça que não existe mais volta à padrão daquela camada, sem perder o resto. Sem cor de barba
 * válida (gravação antiga), a barba fica na cor do cabelo e passa a ter cor própria dali em diante.
 */
export function parseAvatarConfig(json: string | null): AvatarConfig | null {
  if (json === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.version !== 1) return null;
  const parts = isRecord(value.parts) ? value.parts : {};
  const entries = AVATAR_LAYERS.map((layer) => [layer, partOrDefault(layer, parts[layer])]);
  const hairColor = isHexColor(value.hairColor) ? value.hairColor : DEFAULT_AVATAR.hairColor;
  return {
    version: 1,
    bodyType: oneOf(BODY_TYPES, value.bodyType) ?? DEFAULT_AVATAR.bodyType,
    silhouette:
      oneOf(SILHOUETTES, value.silhouette) ??
      LEGACY_SILHOUETTES[String(value.silhouette)] ??
      DEFAULT_AVATAR.silhouette,
    frame: oneOf(FRAMES, value.frame) ?? DEFAULT_AVATAR.frame,
    skinTone: isHexColor(value.skinTone) ? value.skinTone : DEFAULT_AVATAR.skinTone,
    hairColor,
    facialHairColor: isHexColor(value.facialHairColor) ? value.facialHairColor : hairColor,
    topColor: isHexColor(value.topColor) ? value.topColor : DEFAULT_AVATAR.topColor,
    bottomColor: isHexColor(value.bottomColor) ? value.bottomColor : DEFAULT_AVATAR.bottomColor,
    parts: Object.fromEntries(entries) as AvatarConfig['parts'],
    reflectMeasurements: value.reflectMeasurements === true,
  };
}

/** O JSON a gravar: só os campos conhecidos, já conferidos pelo parse. */
export function serializeAvatarConfig(config: AvatarConfig): string {
  const checked = parseAvatarConfig(JSON.stringify(config)) ?? DEFAULT_AVATAR;
  return JSON.stringify(checked);
}
