import { addDays, DAYS_PER_WEEK, startOfDay } from '../agenda/calendar';
import type { TimeWindow } from '../agenda/types';
import type { EpochMs } from '../types/primitives';
import type { AttributeXp } from './types';

/*
 * Estado do personagem (Passo 14d): como ele está pelo que foi CONCLUÍDO nos últimos dias. Vale um
 * por vez, o primeiro que servir: Descansando, Enferrujado, Largado, Em ritmo, Tranquilo. Conta o
 * dia civil da conclusão, não a data marcada; pular não conta. O estado só muda a aparência: perder
 * XP é outra regra (Passo 15b).
 */

/** Parado a partir de tantos dias: Largado e, mais adiante, Enferrujado. */
export const SLACK_DAYS = 4;
export const RUSTY_DAYS = 14;
/** Em ritmo: algo concluído em pelo menos tantos dos últimos 7 dias (hoje incluído). */
export const RHYTHM_DAYS = 4;
/** Parte mínima do XP de Força + Intelecto da semana para o lado contar no foco. */
export const FOCUS_MIN_SHARE = 0.3;

const DAY_MS = 24 * 60 * 60 * 1000;

export type RhythmFocus = 'training' | 'study' | 'both';

export type CharacterCondition =
  /** Modo descanso ligado (a chave chega no Passo 15a). */
  | { readonly id: 'resting' }
  | { readonly id: 'rusty'; readonly idleDays: number }
  | { readonly id: 'slack'; readonly idleDays: number }
  | {
      readonly id: 'rhythm';
      /** Dias com algo concluído, de 4 a 7. */
      readonly activeDays: number;
      /** null = a semana não rendeu Força nem Intelecto (só compromissos gerais). */
      readonly focus: RhythmFocus | null;
    }
  | { readonly id: 'calm' };

export type CharacterConditionId = CharacterCondition['id'];

/** Os 7 dias civis que terminam hoje. Uma conclusão "no futuro" (relógio mudado) fica de fora. */
export function rhythmWindow(now: EpochMs): TimeWindow {
  return { start: addDays(now, 1 - DAYS_PER_WEEK), end: addDays(now, 1) };
}

/** Dias civis entre dois instantes. Arredonda: com horário de verão um dia tem 23 ou 25 h. */
function daysBetween(from: EpochMs, to: EpochMs): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);
}

/**
 * O estado a partir das conclusões conhecidas: todas as da rhythmWindow e, se houver, a última
 * antes dela. Sem nenhuma conclusão na vida, Tranquilo: quem está começando não está parado. O
 * foco do ritmo depende do XP da semana (rhythmFocus) e sai null daqui.
 */
export function characterCondition({
  completions,
  now,
  resting = false,
}: {
  readonly completions: readonly EpochMs[];
  readonly now: EpochMs;
  readonly resting?: boolean;
}): CharacterCondition {
  if (resting) return { id: 'resting' };
  if (completions.length === 0) return { id: 'calm' };

  const idleDays = daysBetween(Math.max(...completions), now);
  if (idleDays >= RUSTY_DAYS) return { id: 'rusty', idleDays };
  if (idleDays >= SLACK_DAYS) return { id: 'slack', idleDays };

  const { start, end } = rhythmWindow(now);
  const activeDays = new Set(completions.filter((at) => at >= start && at < end).map(startOfDay))
    .size;
  if (activeDays >= RHYTHM_DAYS) return { id: 'rhythm', activeDays, focus: null };
  return { id: 'calm' };
}

/** Foco da semana pelo XP ganho: os dois lados só quando cada um rendeu pelo menos 30%. */
export function rhythmFocus({ strength, intellect }: AttributeXp): RhythmFocus | null {
  const total = strength + intellect;
  if (total <= 0) return null;
  if (Math.min(strength, intellect) / total >= FOCUS_MIN_SHARE) return 'both';
  return strength > intellect ? 'training' : 'study';
}

const CONDITION_LABEL: Readonly<Record<CharacterConditionId, string>> = {
  resting: 'Descansando',
  rusty: 'Enferrujado',
  slack: 'Largado',
  rhythm: 'Em ritmo',
  calm: 'Tranquilo',
};

const FOCUS_LABEL: Readonly<Record<RhythmFocus, string>> = {
  training: 'Treino',
  study: 'Estudo',
  both: 'Treino + Estudo',
};

/** O nome do estado e o porquê dele; detail null = o nome basta. */
export interface ConditionText {
  readonly label: string;
  readonly detail: string | null;
}

/**
 * "Em ritmo" + "Treino + Estudo · 5 de 7 dias"; "Largado" + "5 dias parado. Conclua um evento para
 * voltar.".
 */
export function conditionText(condition: CharacterCondition): ConditionText {
  const label = CONDITION_LABEL[condition.id];
  switch (condition.id) {
    case 'rusty':
    case 'slack':
      return {
        label,
        detail: `${condition.idleDays} dias parado. Conclua um evento para voltar.`,
      };
    case 'rhythm': {
      // Espaços que não quebram: no card estreito, "5 de 7 dias" desce inteiro para a outra linha.
      const days = `${condition.activeDays}\u00A0de\u00A0${DAYS_PER_WEEK}\u00A0dias`;
      return {
        label,
        detail: condition.focus === null ? days : `${FOCUS_LABEL[condition.focus]} · ${days}`,
      };
    }
    case 'resting':
    case 'calm':
      return { label, detail: null };
  }
}
