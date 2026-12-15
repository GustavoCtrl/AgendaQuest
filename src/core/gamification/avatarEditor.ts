import { ATTRIBUTE_TIER_XP } from './avatarBody';
import { AVATAR_PARTS, OPTIONAL_LAYERS, serializeAvatarConfig } from './avatarCatalog';
import type { AvatarConfig, AvatarLayer } from './types';

/*
 * Regras do Editor do Avatar (Passo 14b) sem tela: abas, opções de cada camada (com "Sem ..." nas
 * que podem ficar vazias) e se há alteração por salvar.
 */

export type AvatarEditorTab = 'body' | 'face' | 'hair' | 'beard' | 'clothes';

export const AVATAR_EDITOR_TABS: readonly {
  readonly value: AvatarEditorTab;
  readonly label: string;
}[] = [
  { value: 'body', label: 'Corpo' },
  { value: 'face', label: 'Rosto' },
  { value: 'hair', label: 'Cabelo' },
  { value: 'beard', label: 'Barba' },
  { value: 'clothes', label: 'Roupa' },
];

/** Nome da opção vazia de cada camada opcional. Sem roupa = só a roupa íntima do corpo base. */
const NONE_LABEL: Partial<Record<AvatarLayer, string>> = {
  hair: 'Sem cabelo',
  facialHair: 'Sem barba',
  glasses: 'Sem óculos',
  accessory: 'Nenhum',
  top: 'Sem roupa',
  bottom: 'Sem roupa',
};

/** Uma escolha de peça: id do catálogo, ou null para a camada vazia. */
export interface PartChoice {
  readonly id: string | null;
  readonly label: string;
}

/** Todas as peças da camada, na ordem do catálogo, com a opção vazia primeiro quando existe. */
export function partChoices(layer: AvatarLayer): readonly PartChoice[] {
  const parts: PartChoice[] = AVATAR_PARTS[layer].map(({ id, label }) => ({ id, label }));
  if (!OPTIONAL_LAYERS.has(layer)) return parts;
  return [{ id: null, label: NONE_LABEL[layer] ?? 'Nenhum' }, ...parts];
}

export function withPart(
  avatar: AvatarConfig,
  layer: AvatarLayer,
  id: string | null,
): AvatarConfig {
  return { ...avatar, parts: { ...avatar.parts, [layer]: id } };
}

/** Mesma aparência (o JSON normalizado é igual): decide se "Cancelar" pede confirmação. */
export function sameAvatar(a: AvatarConfig, b: AvatarConfig): boolean {
  return serializeAvatarConfig(a) === serializeAvatarConfig(b);
}

/** XP de Força do último patamar: a prévia "Força máxima" do Editor (só visual, não é salva). */
export const PEAK_STRENGTH_XP = ATTRIBUTE_TIER_XP[ATTRIBUTE_TIER_XP.length - 1] as number;
