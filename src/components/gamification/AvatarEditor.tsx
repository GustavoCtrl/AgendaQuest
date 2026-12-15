import { router, Stack, usePreventRemove } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { SegmentedOption } from '@/components/SegmentedControl';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useDeviceDependencies } from '@/core/database/useDeviceDependencies';
import { avatarBakeJob } from '@/core/gamification/avatarBake';
import type { AvatarOption } from '@/core/gamification/avatarCatalog';
import {
  BODY_TYPE_OPTIONS,
  CLOTHING_COLORS,
  DEFAULT_AVATAR,
  FRAME_OPTIONS,
  HAIR_COLORS,
  SILHOUETTE_OPTIONS,
  SKIN_TONES,
} from '@/core/gamification/avatarCatalog';
import type { AvatarEditorTab } from '@/core/gamification/avatarEditor';
import {
  AVATAR_EDITOR_TABS,
  PEAK_STRENGTH_XP,
  partChoices,
  sameAvatar,
  withPart,
} from '@/core/gamification/avatarEditor';
import { createCharacterRepository } from '@/core/gamification/characterRepository';
import type { AttributeXp, AvatarConfig, AvatarLayer } from '@/core/gamification/types';
import type { HexColor } from '@/core/types/primitives';

import { HeaderTextButton } from '../HeaderTextButton';
import { colors, spacing } from '../theme';
import { useAvatarBaker } from './AvatarBakeProvider';
import { CharacterAvatar } from './CharacterAvatar';

/** Altura da prévia de corpo inteiro (a mesma do card da Evolução; a largura é a metade). */
const PREVIEW_HEIGHT = 200;
/** Largura da área da prévia: o corpo inteiro com folga, e o lado do retrato. */
const PREVIEW_WIDTH = 110;
/** Quanto o Salvar espera o PNG ficar pronto antes de fechar (depois ele termina sozinho). */
const BAKE_WAIT_MS = 4000;

type PreviewFrame = 'full' | 'portrait';
type PreviewStrength = 'today' | 'peak';

const FRAME_CHOICES: readonly SegmentedOption<PreviewFrame>[] = [
  { value: 'full', label: 'Corpo inteiro' },
  { value: 'portrait', label: 'Retrato' },
];
const STRENGTH_CHOICES: readonly SegmentedOption<PreviewStrength>[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'peak', label: 'Força máxima' },
];

/**
 * Editor do Avatar (Passo 14b): prévia ao vivo em SVG e as escolhas por aba. Nada é gravado até
 * "Salvar", que grava a configuração e assa os PNGs (avatarBake.ts) usados no resto do app. A
 * prévia "Força máxima" só mostra o físico no último patamar; a Força real vem do XP.
 */
export function AvatarEditor({
  initial,
  xp,
}: {
  readonly initial: AvatarConfig | null;
  readonly xp: AttributeXp;
}) {
  const deps = useDeviceDependencies();
  const baker = useAvatarBaker();
  const start = initial ?? DEFAULT_AVATAR;
  const [draft, setDraft] = useState(start);
  const [tab, setTab] = useState<AvatarEditorTab>('body');
  const [frame, setFrame] = useState<PreviewFrame>('full');
  const [strength, setStrength] = useState<PreviewStrength>('today');
  const [saving, setSaving] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const savingRef = useRef(false);
  // Avatar nunca personalizado: salvar mesmo sem mexer grava o padrão (deixa de ser "não criado").
  const dirty = initial === null || !sameAvatar(draft, start);

  // Sair (voltar, fechar o modal) com alteração por salvar pede confirmação.
  const [leaving, setLeaving] = useState(false);
  // Durante o Salvar a proteção já está desligada (saving), e volta se a gravação falhar.
  usePreventRemove(dirty && !saving && !leaving, ({ repeat }) => {
    Alert.alert('Descartar alterações?', 'O avatar continua como estava.', [
      { text: 'Continuar editando', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          repeat();
        },
      },
    ]);
  });

  async function save() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await createCharacterRepository(deps).saveAvatar(draft);
      if (baker !== null) {
        const job = avatarBakeJob({
          avatar: saved,
          strengthXp: xp.strength,
          pixelRatio: PixelRatio.get(),
        });
        // Se o PNG falhar ou demorar, o app mostra o SVG ao vivo até ele ficar pronto.
        await Promise.race([
          baker.bake(job).catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, BAKE_WAIT_MS)),
        ]);
      }
      router.back();
    } catch {
      savingRef.current = false;
      setSaving(false);
      Alert.alert('Não foi possível salvar', 'O avatar não foi gravado. Tente novamente.');
    }
  }

  const previewXp = useMemo(
    () => (strength === 'peak' ? { ...xp, strength: Math.max(xp.strength, PEAK_STRENGTH_XP) } : xp),
    [strength, xp],
  );
  const setPart = (layer: AvatarLayer, id: string | null) =>
    setDraft((current) => withPart(current, layer, id));
  const set = <K extends keyof AvatarConfig>(key: K, value: AvatarConfig[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderTextButton label="Salvar" onPress={() => void save()} disabled={saving} />
          ),
        }}
      />
      <View style={styles.container}>
        <View style={styles.preview}>
          <View style={styles.previewArt}>
            <CharacterAvatar
              config={draft}
              xp={previewXp}
              size={frame === 'portrait' ? PREVIEW_WIDTH : PREVIEW_HEIGHT}
              variant={frame}
            />
          </View>
          <View style={styles.previewControls}>
            <SegmentedControl
              options={FRAME_CHOICES}
              value={frame}
              onChange={setFrame}
              accessibilityLabel="Enquadramento da prévia"
            />
            <SegmentedControl
              options={STRENGTH_CHOICES}
              value={strength}
              onChange={setStrength}
              accessibilityLabel="Físico na prévia"
            />
            <Text style={styles.hint}>
              {strength === 'peak'
                ? 'Só uma prévia: o físico vem do XP de Força.'
                : 'O físico acompanha o seu XP de Força.'}
            </Text>
          </View>
        </View>

        <View style={styles.tabs} accessibilityRole="tablist">
          {AVATAR_EDITOR_TABS.map((item) => {
            const selected = item.value === tab;
            return (
              <Pressable
                key={item.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setTab(item.value)}
                style={[styles.tab, selected && styles.tabSelected]}
              >
                <Text style={[styles.tabText, selected && styles.tabTextSelected]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {tab === 'body' && (
            <>
              <Choices
                title="Silhueta"
                options={SILHOUETTE_OPTIONS}
                value={draft.silhouette}
                onChange={(value) => set('silhouette', value)}
              />
              <Choices
                title="Biotipo"
                options={FRAME_OPTIONS}
                value={draft.frame}
                onChange={(value) => set('frame', value)}
              />
              <Choices
                title="Tipo de corpo"
                options={BODY_TYPE_OPTIONS}
                value={draft.bodyType}
                onChange={(value) => set('bodyType', value)}
              />
              <Swatches
                title="Tom de pele"
                colors={SKIN_TONES}
                value={draft.skinTone}
                onChange={(value) => set('skinTone', value)}
              />
            </>
          )}
          {tab === 'face' && (
            <>
              <PartChoices title="Formato do rosto" layer="face" draft={draft} onChange={setPart} />
              <PartChoices title="Olhos" layer="eyes" draft={draft} onChange={setPart} />
              <PartChoices title="Óculos" layer="glasses" draft={draft} onChange={setPart} />
            </>
          )}
          {tab === 'hair' && (
            <>
              <PartChoices title="Estilo" layer="hair" draft={draft} onChange={setPart} />
              {draft.parts.hair !== null && (
                <Swatches
                  title="Cor do cabelo"
                  colors={HAIR_COLORS}
                  value={draft.hairColor}
                  onChange={(value) => set('hairColor', value)}
                />
              )}
            </>
          )}
          {tab === 'beard' && (
            <>
              <PartChoices title="Estilo" layer="facialHair" draft={draft} onChange={setPart} />
              {draft.parts.facialHair !== null && (
                <Swatches
                  title="Cor da barba"
                  colors={HAIR_COLORS}
                  value={draft.facialHairColor}
                  onChange={(value) => set('facialHairColor', value)}
                />
              )}
            </>
          )}
          {tab === 'clothes' && (
            <>
              <PartChoices title="Parte de cima" layer="top" draft={draft} onChange={setPart} />
              {draft.parts.top !== null && (
                <Swatches
                  title="Cor da parte de cima"
                  colors={CLOTHING_COLORS}
                  value={draft.topColor}
                  onChange={(value) => set('topColor', value)}
                />
              )}
              <PartChoices title="Parte de baixo" layer="bottom" draft={draft} onChange={setPart} />
              {draft.parts.bottom !== null && (
                <Swatches
                  title="Cor da parte de baixo"
                  colors={CLOTHING_COLORS}
                  value={draft.bottomColor}
                  onChange={(value) => set('bottomColor', value)}
                />
              )}
            </>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => setDraft(DEFAULT_AVATAR)}
            style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
          >
            <Text style={styles.resetText}>Restaurar padrão</Text>
          </Pressable>
        </ScrollView>
      </View>
    </>
  );
}

/** Opções em chips com o nome; o texto de apoio da escolhida aparece embaixo. */
function Choices<T extends string | null>({
  title,
  options,
  value,
  onChange,
}: {
  readonly title: string;
  readonly options: readonly (Omit<AvatarOption, 'id'> & { readonly id: T })[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}) {
  const detail = options.find((option) => option.id === value)?.detail;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {options.map((option) => {
          const checked = option.id === value;
          return (
            <Pressable
              key={option.id ?? 'none'}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => onChange(option.id)}
              style={({ pressed }) => [
                styles.chip,
                checked && styles.chipSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.chipText, checked && styles.chipTextSelected]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {detail !== undefined && <Text style={styles.hint}>{detail}</Text>}
    </View>
  );
}

function PartChoices({
  title,
  layer,
  draft,
  onChange,
}: {
  readonly title: string;
  readonly layer: AvatarLayer;
  readonly draft: AvatarConfig;
  readonly onChange: (layer: AvatarLayer, id: string | null) => void;
}) {
  return (
    <Choices
      title={title}
      options={partChoices(layer)}
      value={draft.parts[layer]}
      onChange={(id) => onChange(layer, id)}
    />
  );
}

function Swatches({
  title,
  colors: palette,
  value,
  onChange,
}: {
  readonly title: string;
  readonly colors: readonly HexColor[];
  readonly value: HexColor;
  readonly onChange: (value: HexColor) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {palette.map((color, index) => {
          const checked = color === value;
          return (
            <Pressable
              key={color}
              accessibilityRole="radio"
              accessibilityLabel={`Cor ${index + 1} de ${palette.length}`}
              accessibilityState={{ checked }}
              hitSlop={2}
              onPress={() => onChange(color)}
              style={[styles.swatchRing, checked && styles.swatchRingSelected]}
            >
              <View style={[styles.swatch, { backgroundColor: color }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const SWATCH = 32;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  previewArt: {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewControls: {
    flex: 1,
    gap: spacing.md,
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
  },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabSelected: {
    borderBottomColor: colors.primary,
  },
  tabText: {
    fontSize: 15,
    color: colors.textMuted,
  },
  tabTextSelected: {
    color: colors.text,
    fontWeight: '600',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.xl,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  chipText: {
    fontSize: 14,
    color: colors.text,
  },
  chipTextSelected: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  swatchRing: {
    padding: 2,
    borderRadius: SWATCH,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchRingSelected: {
    borderColor: colors.primary,
  },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  reset: {
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  resetText: {
    fontSize: 15,
    color: colors.danger,
  },
  pressed: {
    opacity: 0.6,
  },
});
