/**
 * Nível do personagem a partir do XP total (Passo 11). Cada nível pede 50 XP a mais que o
 * anterior: 100 para o nível 2, mais 150 para o 3, mais 200 para o 4... No volume combinado do
 * Passo 10 (~440 XP por semana): nível 10 em ~6 semanas, 20 em ~6 meses, 30 em ~1 ano.
 * O nível nunca é guardado: é sempre derivado do XP.
 */
export const LEVEL_BASE_XP = 100;
export const LEVEL_STEP_XP = 50;

/** XP total para chegar ao nível `level` (nível 1 = 0). */
export function xpToReachLevel(level: number): number {
  const steps = Math.max(0, Math.floor(level) - 1);
  return LEVEL_BASE_XP * steps + (LEVEL_STEP_XP * steps * (steps - 1)) / 2;
}

export interface LevelProgress {
  readonly level: number;
  readonly totalXp: number;
  /** XP ganho dentro do nível atual. */
  readonly xpIntoLevel: number;
  /** XP que o nível atual pede ao todo para passar ao próximo. */
  readonly xpForNextLevel: number;
}

export function levelProgress(totalXp: number): LevelProgress {
  const total = Number.isFinite(totalXp) ? Math.max(0, Math.floor(totalXp)) : 0;
  let level = 1;
  while (xpToReachLevel(level + 1) <= total) level += 1;
  const floor = xpToReachLevel(level);
  return {
    level,
    totalXp: total,
    xpIntoLevel: total - floor,
    xpForNextLevel: xpToReachLevel(level + 1) - floor,
  };
}

/** Título RPG por nível (Passo 14c), do primeiro nível de cada faixa para cima. */
const LEVEL_TITLES: readonly { readonly from: number; readonly title: string }[] = [
  { from: 30, title: 'Mestre' },
  { from: 20, title: 'Veterano' },
  { from: 10, title: 'Aventureiro' },
  { from: 5, title: 'Aprendiz' },
  { from: 1, title: 'Novato' },
];

/** Novato 1–4, Aprendiz 5–9, Aventureiro 10–19, Veterano 20–29, Mestre 30+. Segue o nível. */
export function levelTitle(level: number): string {
  return LEVEL_TITLES.find(({ from }) => level >= from)?.title ?? 'Novato';
}
