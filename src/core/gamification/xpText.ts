import type { ModuleType } from '../agenda/types';
import type { XpChange } from './eventXp';
import type { Attribute, XpLedgerEntry, XpSourceType } from './types';
import { ATTRIBUTES } from './types';
import type { XpGain } from './xpLedgerRepository';

/** Nomes dos atributos na tela (spec 5.1). */
export const ATTRIBUTE_LABEL: Readonly<Record<Attribute, string>> = {
  strength: 'Força',
  intellect: 'Intelecto',
  discipline: 'Disciplina',
};

/** Cor de cada atributo = cor do módulo que mais o alimenta (Saúde, Estudo, Geral). */
export const ATTRIBUTE_MODULE: Readonly<Record<Attribute, ModuleType>> = {
  strength: 'health',
  intellect: 'study',
  discipline: 'general',
};

export const XP_SOURCE_LABEL: Readonly<Record<XpSourceType, string>> = {
  event_completed: 'Evento concluído',
  workout_completed: 'Treino registrado',
  workout_overload: 'Recorde no treino',
  body_check_completed: 'Medidas registradas',
  sleep_goal: 'Meta de sono',
  protein_goal: 'Meta de proteína',
  study_completed: 'Estudo concluído',
  blank_summary: 'Resumo em Branco',
  feynman_explanation: 'Explicação Feynman',
  review_on_time: 'Revisão no prazo',
  review_late: 'Revisão atrasada',
};

function sum(entries: readonly XpLedgerEntry[]): number {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}

/** "Força +20 · Disciplina +5", na ordem dos atributos; sem atributos zerados. */
export function attributeAmountsText(entries: readonly XpLedgerEntry[]): string {
  return ATTRIBUTES.map((attribute) => {
    const amount = sum(entries.filter((entry) => entry.attribute === attribute));
    return amount === 0 ? null : `${ATTRIBUTE_LABEL[attribute]} +${amount}`;
  })
    .filter((part) => part !== null)
    .join(' · ');
}

/**
 * Aviso depois de Concluir ou Reabrir: "+25 XP · Força +20 · Disciplina +5" ou
 * "−25 XP: saiu o XP deste evento". null = nada mudou no XP.
 */
export function xpChangeText(change: XpChange): string | null {
  if (change.granted.length > 0) {
    return `+${sum(change.granted)} XP · ${attributeAmountsText(change.granted)}`;
  }
  if (change.revoked.length > 0) return `−${sum(change.revoked)} XP: saiu o XP deste evento`;
  return null;
}

/** XP total líquido de uma mudança (para saber o nível de antes). */
export function xpChangeDelta(change: XpChange): number {
  return sum(change.granted) - sum(change.revoked);
}

/** Um evento nos "Últimos ganhos": todas as entradas dele juntas. */
export interface GainGroup {
  readonly sourceId: string;
  readonly title: string | null;
  readonly earnedAt: number;
  readonly total: number;
  /** "Força +30 · Disciplina +5". */
  readonly amountsText: string;
}

/**
 * Junta as entradas de cada evento (um treino rende Disciplina, Força e recorde) num só item, na
 * ordem em que chegaram (mais novo primeiro), até `limit` itens.
 */
export function groupGains(gains: readonly XpGain[], limit: number): GainGroup[] {
  const bySource = new Map<string, XpGain[]>();
  for (const gain of gains) {
    const list = bySource.get(gain.sourceId);
    if (list !== undefined) list.push(gain);
    else if (bySource.size < limit) bySource.set(gain.sourceId, [gain]);
  }
  return [...bySource.entries()].map(([sourceId, entries]) => ({
    sourceId,
    title: entries[0]?.sourceTitle ?? null,
    earnedAt: Math.max(...entries.map((entry) => entry.earnedAt)),
    total: sum(entries),
    amountsText: attributeAmountsText(entries),
  }));
}
