import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CharacterAvatar } from '@/components/gamification/CharacterAvatar';
import { colors, radius, spacing } from '@/components/theme';
import { ATTRIBUTE_TIER_XP } from '@/core/gamification/avatarBody';
import {
  AVATAR_PARTS,
  BODY_TYPE_OPTIONS,
  FRAME_OPTIONS,
  CLOTHING_COLORS,
  DEFAULT_AVATAR,
  HAIR_COLORS,
  SKIN_TONES,
} from '@/core/gamification/avatarCatalog';
import type {
  CharacterCondition,
  CharacterConditionId,
} from '@/core/gamification/characterCondition';
import { conditionText } from '@/core/gamification/characterCondition';
import { simulateCondition, useSimulatedCondition } from '@/core/gamification/simulatedCondition';
import type { HexColor } from '@/core/types/primitives';
import type { AttributeXp, AvatarConfig, BodyType, Silhouette } from '@/core/gamification/types';

/** Força de cada estágio físico (0 e os patamares). */
const STAGES = [0, ...ATTRIBUTE_TIER_XP];
const SILHOUETTES: readonly Silhouette[] = ['male', 'female'];

const xpOf = (strength: number): AttributeXp => ({ strength, intellect: 0, discipline: 0 });

/** Só com a roupa íntima da base. */
const UNDERWEAR_ONLY = { top: null, bottom: null };

const pick = (palette: readonly HexColor[], index: number): HexColor =>
  palette[index % palette.length] ?? DEFAULT_AVATAR.skinTone;

type Parts = Partial<AvatarConfig['parts']>;
type Look = readonly [
  hair: string,
  silhouette: Silhouette,
  bodyType: BodyType,
  face: string,
  extras: Parts,
];

/**
 * Um visual por estilo de cabelo; cada um com tom de pele, cor de cabelo e cores de roupa
 * diferentes, para o catálogo inteiro aparecer na tela. Alguns só de roupa íntima.
 */
const LOOK_SPECS: readonly Look[] = [
  ['short', 'male', 'normal', 'oval', { top: 'tee', bottom: 'jeans' }],
  ['buzz', 'male', 'obese1', 'round', { facialHair: 'beard', top: 'hoodie', bottom: 'joggers' }],
  ['fade', 'male', 'underweight', 'oval', { top: 'tank', bottom: 'sportShorts' }],
  ['sideFade', 'male', 'normal', 'square', { facialHair: 'stubble', top: 'polo', bottom: 'jeans' }],
  [
    'undercut',
    'male',
    'normal',
    'square',
    { facialHair: 'shortBeard', top: 'jacket', bottom: 'jeans' },
  ],
  ['mohawk', 'male', 'underweight', 'square', UNDERWEAR_ONLY],
  [
    'curly',
    'female',
    'overweight',
    'round',
    { eyes: 'dot', glasses: 'square', top: 'hoodie', bottom: 'leggings' },
  ],
  ['afro', 'female', 'underweight', 'oval', { eyes: 'almond', top: 'crop', bottom: 'skirt' }],
  [
    'locs',
    'male',
    'obese3',
    'oval',
    { facialHair: 'goatee', top: 'longSleeve', bottom: 'joggers' },
  ],
  ['pixie', 'female', 'underweight', 'oval', { top: 'tee', bottom: 'shorts' }],
  ['bob', 'female', 'normal', 'oval', { glasses: 'round', top: 'jacket', bottom: 'skirt' }],
  ['bangs', 'female', 'obese1', 'round', { top: 'longSleeve', bottom: 'jeans' }],
  ['wavy', 'female', 'obese2', 'round', { top: 'tank', bottom: 'jeans' }],
  ['long', 'female', 'normal', 'oval', UNDERWEAR_ONLY],
  ['longWavy', 'female', 'normal', 'oval', { eyes: 'almond', top: 'polo', bottom: 'skirt' }],
  ['ponytail', 'female', 'underweight', 'oval', { top: 'crop', bottom: 'leggings' }],
  ['braids', 'female', 'normal', 'round', { top: 'tee', bottom: 'sportShorts' }],
  [
    'bun',
    'male',
    'overweight',
    'square',
    { facialHair: 'goateeMustache', top: 'jacket', bottom: 'jeans' },
  ],
];

const LOOKS: readonly AvatarConfig[] = LOOK_SPECS.map(
  ([hair, silhouette, bodyType, face, extras], index) => ({
    ...DEFAULT_AVATAR,
    bodyType,
    silhouette,
    skinTone: pick(SKIN_TONES, index),
    hairColor: pick(HAIR_COLORS, index * 7),
    facialHairColor: pick(HAIR_COLORS, index * 7),
    topColor: pick(CLOTHING_COLORS, index),
    bottomColor: pick(CLOTHING_COLORS, index * 3 + 3),
    parts: { ...DEFAULT_AVATAR.parts, hair, face, ...extras },
  }),
);

/** Cor de cada barba: às vezes igual ao cabelo, às vezes outra (ruiva, grisalha, loira). */
const BEARD_COLORS: readonly (HexColor | 'hair')[] = [
  'hair',
  '#8F8F8F',
  '#B4493A',
  'hair',
  '#C0662E',
  '#4A3526',
  'hair',
  '#A07E52',
  '#4A3526',
  'hair',
  '#E4E1DA',
  '#2A211B',
];

/** Os 6 tipos de corpo nas duas silhuetas, de roupa. */
const CLOTHED: readonly AvatarConfig[] = BODY_TYPE_OPTIONS.flatMap((bodyType) =>
  SILHOUETTES.map((silhouette) => ({ ...DEFAULT_AVATAR, bodyType: bodyType.id, silhouette })),
);

/** Cada barba, com a cor própria (às vezes diferente do cabelo: ruiva, grisalha). */
const BEARDS: readonly AvatarConfig[] = AVATAR_PARTS.facialHair.map((option, index) => {
  const hairColor = pick(HAIR_COLORS, index);
  const beardColor = BEARD_COLORS[index] ?? 'hair';
  return {
    ...DEFAULT_AVATAR,
    bodyType: (['normal', 'overweight', 'obese1', 'underweight'] as const)[index % 4] ?? 'normal',
    skinTone: pick(SKIN_TONES, index * 7 + 1),
    hairColor,
    facialHairColor: beardColor === 'hair' ? hairColor : beardColor,
    topColor: pick(CLOTHING_COLORS, index + 2),
    parts: {
      ...DEFAULT_AVATAR.parts,
      hair: (['short', 'buzz', 'sideFade', 'undercut', 'curly', 'bun'] as const)[index % 6] ?? null,
      facialHair: option.id,
      face: (['oval', 'square', 'round'] as const)[index % 3] ?? 'oval',
    },
  };
});

/** Cada peça de cima e de baixo, em cores da paleta, alternando as silhuetas. */
const outfit = (layer: 'top' | 'bottom', id: string, index: number): AvatarConfig => ({
  ...DEFAULT_AVATAR,
  silhouette: index % 2 === 0 ? 'male' : 'female',
  skinTone: pick(SKIN_TONES, index * 3 + 2),
  hairColor: pick(HAIR_COLORS, index * 5),
  topColor: pick(CLOTHING_COLORS, index * 3),
  bottomColor: pick(CLOTHING_COLORS, index * 3 + 5),
  parts: {
    ...DEFAULT_AVATAR.parts,
    hair: index % 2 === 0 ? 'sideFade' : 'ponytail',
    top: layer === 'top' ? id : 'tee',
    bottom: layer === 'bottom' ? id : 'jeans',
  },
});
const TOPS = AVATAR_PARTS.top.map((option, index) => outfit('top', option.id, index));
const BOTTOMS = AVATAR_PARTS.bottom.map((option, index) => outfit('bottom', option.id, index));

/** Um avatar de uma página: o visual, a Força e a legenda. */
interface Item {
  readonly look: AvatarConfig;
  readonly strength: number;
  readonly caption: string;
  /** XP completo (Intelecto e Disciplina); sem ele, só a Força acima. */
  readonly xp?: AttributeXp;
  /** Estado do personagem; sem ele, Tranquilo. */
  readonly condition?: CharacterConditionId;
}

/**
 * Página da galeria: poucos avatares por vez (cada um é um SVG com dezenas de formas e recortes;
 * ~150 de uma vez estouram a memória do app no Android), grandes o bastante para conferir os
 * detalhes. `perRow` define o tamanho de cada figura.
 */
interface Page {
  readonly id: string;
  readonly title: string;
  readonly perRow: number;
  readonly variant?: 'full' | 'portrait';
  readonly items: readonly Item[];
  /** Conteúdo extra: as paletas ou os retratos pequenos (embaixo), ou o simulador (em cima). */
  readonly extra?: 'palettes' | 'small' | 'simulator';
}

const bodyPage = (bodyType: (typeof BODY_TYPE_OPTIONS)[number]): Page => ({
  id: `body-${bodyType.id}`,
  title: `${bodyType.label} (${bodyType.detail}) · masculino e feminino · Força 0 → 7000`,
  perRow: STAGES.length,
  items: SILHOUETTES.flatMap((silhouette) =>
    STAGES.map((strength) => ({
      look: {
        ...DEFAULT_AVATAR,
        bodyType: bodyType.id,
        silhouette,
        parts: { ...DEFAULT_AVATAR.parts, ...UNDERWEAR_ONLY },
      },
      strength,
      caption: `${silhouette === 'female' ? 'feminino' : 'masculino'} ${strength}`,
    })),
  ),
});

const HAIR_PER_PAGE = 6;
const hairPages: Page[] = Array.from(
  { length: Math.ceil(LOOKS.length / HAIR_PER_PAGE) },
  (_, page) => ({
    id: `hair-${page + 1}`,
    title: `Cabelos ${page * HAIR_PER_PAGE + 1}–${Math.min(LOOKS.length, (page + 1) * HAIR_PER_PAGE)} de ${LOOKS.length} · Força 1500`,
    perRow: 3,
    items: LOOKS.slice(page * HAIR_PER_PAGE, (page + 1) * HAIR_PER_PAGE).map((look, index) => ({
      look,
      strength: 1500,
      caption: AVATAR_PARTS.hair[page * HAIR_PER_PAGE + index]?.label ?? '',
    })),
  }),
);

const labelOf = (bodyType: BodyType) =>
  BODY_TYPE_OPTIONS.find((option) => option.id === bodyType)?.label ?? bodyType;

/** Os 3 biotipos nas duas silhuetas, sem treino e com Força 3500 (Normal, só roupa íntima). */
const framesPage: Page = {
  id: 'frames',
  title: 'Biotipo (Ecto, Meso, Endo) · Normal · Força 0 e 3500',
  perRow: 6,
  items: SILHOUETTES.flatMap((silhouette) =>
    FRAME_OPTIONS.flatMap((frame) =>
      [0, 3500].map((strength) => ({
        look: {
          ...DEFAULT_AVATAR,
          silhouette,
          frame: frame.id,
          parts: { ...DEFAULT_AVATAR.parts, ...UNDERWEAR_ONLY },
        },
        strength,
        caption: `${frame.label.slice(0, 4)}. ${strength}`,
      })),
    ),
  ),
};

/** Gordura e Força independentes: do físico definido ao forte e volumoso (powerlifter). */
const STRENGTH_TYPES: readonly BodyType[] = ['normal', 'overweight', 'obese1'];
const SHORT_LABEL: Partial<Record<BodyType, string>> = {
  normal: 'Norm.',
  overweight: 'Sobr.',
  obese1: 'Ob. I',
};
const strengthPage: Page = {
  id: 'strength',
  title: 'Gordura × Força: Normal, Sobrepeso e Obesidade I · Força 0 e 7000',
  perRow: 6,
  items: SILHOUETTES.flatMap((silhouette) =>
    STRENGTH_TYPES.flatMap((bodyType) =>
      [0, 7000].map((strength) => ({
        look: {
          ...DEFAULT_AVATAR,
          bodyType,
          silhouette,
          parts: { ...DEFAULT_AVATAR.parts, ...UNDERWEAR_ONLY },
        },
        strength,
        caption: `${SHORT_LABEL[bodyType]} ${strength}`,
      })),
    ),
  ),
};

/**
 * Intelecto (aura) e Disciplina (postura e equipamento) nos patamares 0 → 7000 (Passo 14c), de roupa
 * e sem roupa, e os dois juntos nos retratos.
 */
const ATTRIBUTE_TIERS = STAGES;
const LONG_HAIR_FEMALE: AvatarConfig = {
  ...DEFAULT_AVATAR,
  silhouette: 'female',
  parts: { ...DEFAULT_AVATAR.parts, hair: 'long', top: 'tee', bottom: 'skirt' },
};
const attributesPage: Page = {
  id: 'attributes',
  title: 'Intelecto (masc.) · Disciplina (masc. e fem. sem roupa) · 0 → 7000',
  perRow: 5,
  items: [
    ...ATTRIBUTE_TIERS.map((intellect) => ({
      look: DEFAULT_AVATAR,
      strength: 0,
      xp: { strength: 1500, intellect, discipline: 0 },
      caption: `Int. ${intellect}`,
    })),
    ...ATTRIBUTE_TIERS.map((discipline) => ({
      look: DEFAULT_AVATAR,
      strength: 0,
      xp: { strength: 1500, intellect: 0, discipline },
      caption: `Disc. ${discipline}`,
    })),
    ...ATTRIBUTE_TIERS.map((discipline) => ({
      look: {
        ...DEFAULT_AVATAR,
        silhouette: 'female' as const,
        bodyType: 'overweight' as const,
        parts: { ...DEFAULT_AVATAR.parts, ...UNDERWEAR_ONLY, hair: 'ponytail' },
      },
      strength: 0,
      xp: { strength: 1500, intellect: 0, discipline },
      caption: `Disc. ${discipline}`,
    })),
  ],
};
const attributePortraitsPage: Page = {
  id: 'attributes-portraits',
  title: 'Intelecto e Disciplina juntos · retratos (e 64/32 px)',
  perRow: 5,
  variant: 'portrait',
  items: [DEFAULT_AVATAR, LONG_HAIR_FEMALE].flatMap((look) =>
    ATTRIBUTE_TIERS.map((value) => ({
      look,
      strength: 0,
      xp: { strength: 1500, intellect: value, discipline: value },
      caption: `${value}`,
    })),
  ),
  extra: 'small',
};
const attributesMaxPage: Page = {
  id: 'attributes-max',
  title: 'Tudo no máximo (7000) · roupas e corpos variados',
  perRow: 3,
  items: [
    DEFAULT_AVATAR,
    LONG_HAIR_FEMALE,
    {
      ...DEFAULT_AVATAR,
      bodyType: 'obese2' as const,
      parts: { ...DEFAULT_AVATAR.parts, top: 'hoodie' },
    },
    {
      ...DEFAULT_AVATAR,
      silhouette: 'female' as const,
      parts: { ...DEFAULT_AVATAR.parts, hair: 'afro', top: 'jacket', bottom: 'joggers' },
    },
    { ...DEFAULT_AVATAR, frame: 'ectomorph' as const, bodyType: 'underweight' as const },
    { ...DEFAULT_AVATAR, parts: { ...DEFAULT_AVATAR.parts, ...UNDERWEAR_ONLY, hair: 'longWavy' } },
  ].map((look) => ({
    look,
    strength: 0,
    xp: { strength: 7000, intellect: 7000, discipline: 7000 },
    caption: labelOf(look.bodyType),
  })),
};

/** Os 5 estados com dados de exemplo (o texto que a Evolução mostraria). */
const CONDITIONS: readonly CharacterCondition[] = [
  { id: 'calm' },
  { id: 'rhythm', activeDays: 5, focus: 'both' },
  { id: 'slack', idleDays: 6 },
  { id: 'rusty', idleDays: 16 },
  { id: 'resting' },
];
const inEveryCondition = (look: AvatarConfig, level: number): Item[] =>
  CONDITIONS.map((condition) => ({
    look,
    strength: 0,
    xp: { strength: 1500, intellect: level, discipline: level },
    condition: condition.id,
    caption: conditionText(condition).label,
  }));

/** Estados (Passo 14d): sem equipamento, nas duas silhuetas, com o simulador em cima. */
const conditionsPage: Page = {
  id: 'states',
  title: 'Estados · sem equipamento',
  perRow: 5,
  items: [...inEveryCondition(DEFAULT_AVATAR, 0), ...inEveryCondition(LONG_HAIR_FEMALE, 0)],
  extra: 'simulator',
};
const conditionsGearPage: Page = {
  id: 'states-gear',
  title: 'Estados · Intelecto e Disciplina em 1500 e 7000 (ferrugem e aura apagada)',
  perRow: 5,
  items: [
    ...inEveryCondition(DEFAULT_AVATAR, 1500),
    ...inEveryCondition(DEFAULT_AVATAR, 7000),
    ...inEveryCondition(LONG_HAIR_FEMALE, 7000),
  ],
};
/** Rostos que mudam a leitura da expressão: óculos, barba, olhos de ponto e amendoados. */
const conditionPortraitsPage: Page = {
  id: 'states-portraits',
  title: 'Estados · retratos (e 64/32 px, como na Agenda)',
  perRow: 5,
  variant: 'portrait',
  items: [
    ...inEveryCondition(DEFAULT_AVATAR, 0),
    ...inEveryCondition(
      {
        ...DEFAULT_AVATAR,
        skinTone: pick(SKIN_TONES, 1),
        parts: {
          ...DEFAULT_AVATAR.parts,
          hair: 'undercut',
          facialHair: 'beard',
          glasses: 'square',
        },
      },
      7000,
    ),
    ...inEveryCondition(
      {
        ...LONG_HAIR_FEMALE,
        skinTone: pick(SKIN_TONES, 9),
        parts: { ...LONG_HAIR_FEMALE.parts, hair: 'afro', eyes: 'almond', face: 'round' },
      },
      500,
    ),
    ...inEveryCondition(
      {
        ...DEFAULT_AVATAR,
        skinTone: pick(SKIN_TONES, 3),
        parts: { ...DEFAULT_AVATAR.parts, eyes: 'dot', facialHair: 'goateeMustache' },
      },
      0,
    ),
  ],
  extra: 'small',
};

/** Todas as páginas, na ordem de navegação. O id é o que vai no link (?page=). */
export const GALLERY_PAGES: readonly Page[] = [
  ...BODY_TYPE_OPTIONS.map(bodyPage),
  framesPage,
  strengthPage,
  attributesPage,
  attributePortraitsPage,
  attributesMaxPage,
  conditionsPage,
  conditionsGearPage,
  conditionPortraitsPage,
  {
    id: 'clothed',
    title: 'De roupa (camiseta e calça) · Força 3500',
    perRow: 4,
    items: CLOTHED.map((look) => ({
      look,
      strength: 3500,
      caption: `${labelOf(look.bodyType)}${look.silhouette === 'female' ? ' · fem.' : ' · masc.'}`,
    })),
  },
  ...hairPages,
  {
    id: 'beards',
    title: `Barbas (${AVATAR_PARTS.facialHair.length}) com cor própria · retratos`,
    perRow: 3,
    variant: 'portrait',
    items: BEARDS.map((look, index) => ({
      look,
      strength: 0,
      caption: AVATAR_PARTS.facialHair[index]?.label ?? '',
    })),
    extra: 'small',
  },
  {
    id: 'beards-body',
    title: 'Barbas no corpo inteiro · e as paletas',
    perRow: 4,
    items: BEARDS.map((look, index) => ({
      look,
      strength: 1500,
      caption: AVATAR_PARTS.facialHair[index]?.label ?? '',
    })),
    extra: 'palettes',
  },
  {
    id: 'tops',
    title: `Roupas de cima (${AVATAR_PARTS.top.length})`,
    perRow: 4,
    items: TOPS.map((look, index) => ({
      look,
      strength: 1500,
      caption: AVATAR_PARTS.top[index]?.label ?? '',
    })),
  },
  {
    id: 'bottoms',
    title: `Roupas de baixo (${AVATAR_PARTS.bottom.length})`,
    perRow: 3,
    items: BOTTOMS.map((look, index) => ({
      look,
      strength: 1500,
      caption: AVATAR_PARTS.bottom[index]?.label ?? '',
    })),
  },
  {
    id: 'portraits',
    title: 'Retratos da Agenda (como na barra: 64 px)',
    perRow: 6,
    variant: 'portrait',
    items: LOOKS.map((look, index) => ({
      look,
      strength: 1500,
      caption: AVATAR_PARTS.hair[index]?.label ?? '',
    })),
  },
];

/**
 * Galeria de desenvolvimento (Passo 14), uma página por vez: os tipos de corpo em cada estágio de
 * Força (só de roupa íntima, para ver o corpo), de roupa, os atributos, os estados (com o simulador,
 * que vale no app inteiro), os cabelos, barbas, roupas, paletas e os retratos da Agenda. A página vem do link (?page=body-normal, hair-2...), então dá para abrir
 * qualquer uma direto, e as setas e os atalhos navegam entre elas. Só em desenvolvimento.
 */
export function AvatarGallery({
  pageId,
  onNavigate,
}: {
  readonly pageId: string | undefined;
  readonly onNavigate: (pageId: string) => void;
}) {
  const { width } = useWindowDimensions();
  const index = Math.max(
    0,
    GALLERY_PAGES.findIndex((page) => page.id === pageId),
  );
  const page = GALLERY_PAGES[index] as Page;
  const previous = GALLERY_PAGES[index - 1];
  const next = GALLERY_PAGES[index + 1];
  const gap = spacing.xs;
  const cellWidth = (width - spacing.md * 2 - gap * (page.perRow - 1)) / page.perRow;
  const portrait = page.variant === 'portrait';
  // Altura do desenho: o corpo inteiro tem metade da largura da altura; o retrato é quadrado.
  const size = Math.floor(portrait ? cellWidth - 8 : (cellWidth - 4) * 2);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.pager}>
        <PagerButton
          label="‹ Anterior"
          disabled={previous === undefined}
          onPress={() => previous && onNavigate(previous.id)}
        />
        <Text style={styles.counter}>
          {index + 1} / {GALLERY_PAGES.length}
        </Text>
        <PagerButton
          label="Próxima ›"
          disabled={next === undefined}
          onPress={() => next && onNavigate(next.id)}
        />
      </View>
      <View style={styles.chips}>
        {GALLERY_PAGES.map((option) => {
          const selected = option.id === page.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => onNavigate(option.id)}
              style={[styles.chip, selected && styles.chipSelected]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {option.id}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {page.extra === 'simulator' ? <ConditionSimulator /> : null}
      <Text style={styles.title}>{page.title}</Text>
      <View style={[styles.grid, { gap }]}>
        {page.items.map((item, itemIndex) => (
          <View key={`${page.id}-${itemIndex}`} style={[styles.cell, { width: cellWidth }]}>
            <View style={portrait ? [styles.portrait, { width: size, height: size }] : null}>
              <CharacterAvatar
                config={item.look}
                xp={item.xp ?? xpOf(item.strength)}
                condition={item.condition}
                size={size}
                variant={page.variant}
              />
            </View>
            <Text style={styles.caption} numberOfLines={1}>
              {item.caption}
            </Text>
          </View>
        ))}
      </View>
      {page.extra === 'palettes' ? <Palettes /> : null}
      {page.extra === 'small' ? <SmallPortraits items={page.items} /> : null}
    </ScrollView>
  );
}

/**
 * Força um estado no app inteiro (Agenda, Evolução e o PNG), só em memória: nada é gravado, e
 * "Estado real" ou fechar o app desfaz.
 */
function ConditionSimulator() {
  const simulated = useSimulatedCondition();
  const choices: readonly (CharacterCondition | null)[] = [null, ...CONDITIONS];
  return (
    <View style={styles.simulator}>
      <Text style={styles.title}>Simular estado no app</Text>
      <View style={styles.chips}>
        {choices.map((choice) => {
          const selected = choice?.id === simulated?.id;
          return (
            <Pressable
              key={choice?.id ?? 'real'}
              onPress={() => simulateCondition(choice)}
              style={[styles.simulatorChip, selected && styles.chipSelected]}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
            >
              <Text style={[styles.simulatorText, selected && styles.chipTextSelected]}>
                {choice === null ? 'Estado real' : conditionText(choice).label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.simulatorHint}>
        Vale na Agenda e na Evolução até voltar para &quot;Estado real&quot; ou fechar o app. Nada é
        gravado.
      </Text>
    </View>
  );
}

function PagerButton({
  label,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.pagerButton, disabled && styles.disabled]}
      accessibilityRole="button"
    >
      <Text style={styles.pagerText}>{label}</Text>
    </Pressable>
  );
}

/** Os retratos nos tamanhos da Agenda: 64 px (barra) e 32 px (lista). */
function SmallPortraits({ items }: { readonly items: readonly Item[] }): ReactNode {
  return (
    <View style={styles.section}>
      {[64, 32].map((size) => (
        <View key={size} style={styles.section}>
          <Text style={styles.title}>{size} px</Text>
          <View style={[styles.grid, { gap: 6 }]}>
            {items.map((item, index) => (
              <View key={index} style={[styles.portrait, { width: size, height: size }]}>
                <CharacterAvatar
                  config={item.look}
                  xp={item.xp ?? xpOf(item.strength)}
                  condition={item.condition}
                  size={size}
                  variant="portrait"
                />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function Palettes(): ReactNode {
  return (
    <View style={styles.section}>
      <Text style={styles.title}>
        Paletas ({SKIN_TONES.length} peles, {HAIR_COLORS.length} cabelos, {CLOTHING_COLORS.length}{' '}
        roupas)
      </Text>
      {[SKIN_TONES, HAIR_COLORS, CLOTHING_COLORS].map((palette, row) => (
        <View key={row} style={styles.swatches}>
          {palette.map((color) => (
            <View key={color} style={[styles.swatch, { backgroundColor: color }]} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pagerButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  pagerText: {
    fontSize: 15,
    color: colors.text,
  },
  disabled: {
    opacity: 0.35,
  },
  counter: {
    fontSize: 14,
    color: colors.textMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  chip: {
    paddingVertical: 3,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.text,
  },
  chipText: {
    fontSize: 11,
    color: colors.text,
  },
  chipTextSelected: {
    color: colors.background,
  },
  simulator: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  simulatorChip: {
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  simulatorText: {
    fontSize: 14,
    color: colors.text,
  },
  simulatorHint: {
    fontSize: 12,
    color: colors.textMuted,
  },
  section: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  caption: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
  },
  swatches: {
    flexDirection: 'row',
    gap: 4,
  },
  swatch: {
    flex: 1,
    height: 22,
    borderRadius: 11,
  },
  portrait: {
    overflow: 'hidden',
    borderRadius: 999,
    backgroundColor: colors.background,
  },
});
