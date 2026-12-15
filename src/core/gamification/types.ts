import type { Brand } from '../types/brand';
import type { EpochMs, HexColor, LocalDate } from '../types/primitives';

// ---------------------------------------------------------------- Atributos (spec 5.1)

export const ATTRIBUTES = ['strength', 'intellect', 'discipline'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];
export type AttributeXp = Readonly<Record<Attribute, number>>;

// ---------------------------------------------------------------- Avatar (spec 5.2)

export const AVATAR_LAYERS = [
  'face',
  'hair',
  'facialHair',
  'eyes',
  'glasses',
  'accessory',
  'top',
  'bottom',
] as const;
export type AvatarLayer = (typeof AVATAR_LAYERS)[number];

/**
 * Tipo de corpo (Passo 14), pelas 6 faixas de IMC: representa a composição corporal (volume de
 * gordura). A Força (músculos e definição) evolui à parte, em cima de qualquer tipo.
 */
export const BODY_TYPES = [
  'underweight',
  'normal',
  'overweight',
  'obese1',
  'obese2',
  'obese3',
] as const;
export type BodyType = (typeof BODY_TYPES)[number];

/** Silhueta: masculina ou feminina; segue a mesma evolução. */
export const SILHOUETTES = ['male', 'female'] as const;
export type Silhouette = (typeof SILHOUETTES)[number];

/**
 * Biotipo (estrutura óssea): ectomorfo mais estreito, mesomorfo intermediário, endomorfo mais
 * largo. Um ajuste sutil de proporção, independente da gordura (tipo de corpo) e da Força.
 */
export const FRAMES = ['ectomorph', 'mesomorph', 'endomorph'] as const;
export type Frame = (typeof FRAMES)[number];

/**
 * Avatar de corpo inteiro (SVG), salvo como JSON em character_stats.avatar_config. Peças e cores:
 * avatarCatalog.ts; o corpo é calculado por medidas (avatarBody.ts).
 * `version` permite converter o JSON ao carregar quando o catálogo de peças evoluir,
 * sem migration de banco.
 */
export interface AvatarConfigV1 {
  readonly version: 1;
  readonly bodyType: BodyType;
  readonly silhouette: Silhouette;
  readonly frame: Frame;
  readonly skinTone: HexColor;
  readonly hairColor: HexColor;
  /**
   * Cor da barba (paleta HAIR_COLORS): sempre escolhida à parte, independente do cabelo (barba
   * ruiva ou grisalha com cabelo de outra cor).
   */
  readonly facialHairColor: HexColor;
  /** Cores da roupa de cima e da de baixo (paleta CLOTHING_COLORS). */
  readonly topColor: HexColor;
  readonly bottomColor: HexColor;
  /** Id da peça por camada (avatarCatalog.ts); null = camada vazia (ex.: sem óculos). */
  readonly parts: Readonly<Record<AvatarLayer, string | null>>;
  /**
   * "Refletir minhas medidas" (Passo 14c): o tipo de corpo vem do peso, da altura e da cintura mais
   * recentes (avatarMeasurements.ts); `bodyType` fica como reserva enquanto faltar medida.
   */
  readonly reflectMeasurements: boolean;
}
export type AvatarConfig = AvatarConfigV1;

/**
 * Estado persistido do personagem (linha única).
 * Nível, estágio visual e estados contextuais (ex.: "Fadiga") são DERIVADOS, nunca armazenados.
 */
export interface CharacterStats {
  readonly xp: AttributeXp;
  readonly avatar: AvatarConfig | null;
  readonly updatedAt: EpochMs;
}

// ---------------------------------------------------------------- Livro-razão de XP

export type XpEntryId = Brand<string, 'XpEntryId'>;

/** Origens de XP mapeadas da spec 5.1. Quanto cada origem vale: xpRules.ts. */
export const XP_SOURCE_TYPES = [
  'event_completed', // Disciplina: qualquer evento concluído
  'workout_completed', // Força
  'workout_overload', // Força: recorde de carga/volume (sobrecarga progressiva)
  'body_check_completed', // Força: medidas corporais registradas
  'sleep_goal', // Força/Vitalidade
  'protein_goal', // Força/Vitalidade
  'study_completed', // Intelecto
  'blank_summary', // Intelecto
  'feynman_explanation', // Intelecto
  'review_on_time', // Intelecto: revisão concluída no dia marcado
  'review_late', // Intelecto: revisão concluída depois do dia marcado
] as const;
export type XpSourceType = (typeof XP_SOURCE_TYPES)[number];

/**
 * Fonte da verdade do XP. character_stats é um cache incremental reconstruível a partir daqui.
 * UNIQUE(source_type, source_id, attribute) torna a concessão idempotente.
 */
export interface XpLedgerEntry {
  readonly id: XpEntryId;
  readonly attribute: Attribute;
  /** Inteiro > 0. Correções removem as entradas da origem; não há XP negativo. */
  readonly amount: number;
  readonly sourceType: XpSourceType;
  /** Id da entidade de origem (evento, série, data do check-in...). */
  readonly sourceId: string;
  readonly isDemo: boolean;
  readonly earnedAt: EpochMs;
}

// ---------------------------------------------------------------- Rollups (spec 5.4 / 6.2)

export const PERIOD_TYPES = ['day', 'week', 'month'] as const;
export type PeriodType = (typeof PERIOD_TYPES)[number];

/**
 * Métricas pré-agregadas. Cada observação entra em sum/count/min/max:
 * média = sum / count; taxas usam observações 0/1.
 */
export const METRIC_KEYS = [
  'agenda.completion', // 0/1 por evento resolvido (concluído vs. pulado) → taxa de cumprimento
  'agenda.on_time', // 0/1 por evento concluído → pontualidade
  'workout.volume_kg', // carga × reps; dimension = exercise id ('' = total)
  'workout.max_weight_kg', // ler `max`; dimension = exercise id
  'health.sleep_hours',
  'health.protein_goal_met', // 0/1 por dia
  'study.focus_sec', // dimension = subject id ('' = total)
  'study.review_success', // 0/1 por revisão (nota >= Bom) → taxa de acerto
  'xp.earned', // dimension = Attribute
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

/** Cache derivado: sempre recomputável a partir das tabelas-fonte. */
export interface MetricRollup {
  readonly metricKey: MetricKey;
  /** '' quando a métrica é global. */
  readonly dimension: string;
  readonly periodType: PeriodType;
  /** Primeiro dia do período (semana conforme 'agenda.weekStartsOn'; mês = dia 1). */
  readonly periodStart: LocalDate;
  readonly sum: number;
  readonly count: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly updatedAt: EpochMs;
}
