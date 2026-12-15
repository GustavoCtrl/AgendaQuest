import { DEFAULT_AVATAR } from '@/core/gamification/avatarCatalog';
import {
  AVATAR_ART_VERSION,
  ATTRIBUTE_STEPS,
  avatarBakeJob,
  staleBakeFolders,
  attributeStep,
  attributeXpAtStep,
} from '@/core/gamification/avatarBake';
import { ATTRIBUTE_TIER_XP, attributeProgress } from '@/core/gamification/avatarBody';
import type { AvatarConfig } from '@/core/gamification/types';

const NO_XP = { strength: 0, intellect: 0, discipline: 0 };
const input = { avatar: DEFAULT_AVATAR, xp: NO_XP, condition: 'calm' as const, pixelRatio: 3 };
const withXp = (xp: Partial<typeof NO_XP>) => ({ ...input, xp: { ...NO_XP, ...xp } });

describe('avatar bake key', () => {
  it('is stable for the same avatar, whatever the key order of the JSON', () => {
    // Mesmo conteúdo, chaves em outra ordem (como sai de um JSON gravado por outra versão).
    const reversed = Object.fromEntries(Object.entries(DEFAULT_AVATAR).reverse());
    const reordered = JSON.parse(JSON.stringify(reversed)) as AvatarConfig;
    expect(avatarBakeJob({ ...input, avatar: reordered }).key).toBe(avatarBakeJob(input).key);
  });

  it('starts with the art version and is safe as a folder name', () => {
    const { key } = avatarBakeJob(input);
    expect(key.startsWith(`v${AVATAR_ART_VERSION}-`)).toBe(true);
    expect(key).toMatch(/^[a-z0-9-]+$/);
  });

  it('changes with any piece, color, density or Força step', () => {
    const base = avatarBakeJob(input).key;
    const variants = [
      { ...input, avatar: { ...DEFAULT_AVATAR, frame: 'endomorph' as const } },
      { ...input, avatar: { ...DEFAULT_AVATAR, facialHairColor: '#A0A0A0' as const } },
      { ...input, avatar: { ...DEFAULT_AVATAR, parts: { ...DEFAULT_AVATAR.parts, top: null } } },
      { ...input, pixelRatio: 2 },
      withXp({ strength: 500 }),
      withXp({ intellect: 500 }),
      withXp({ discipline: 500 }),
    ];
    const keys = variants.map((variant) => avatarBakeJob(variant).key);
    expect(new Set([base, ...keys]).size).toBe(keys.length + 1);
  });

  it('keeps the same image for small Força or Disciplina gains inside a step', () => {
    expect(avatarBakeJob(withXp({ strength: 10 })).key).toBe(avatarBakeJob(input).key);
    expect(avatarBakeJob(withXp({ strength: 600 })).key).toBe(
      avatarBakeJob(withXp({ strength: 610 })).key,
    );
    expect(avatarBakeJob(withXp({ discipline: 600 })).key).toBe(
      avatarBakeJob(withXp({ discipline: 610 })).key,
    );
  });

  it('changes the image for Intelecto only when the aura tier changes', () => {
    expect(avatarBakeJob(withXp({ intellect: 499 })).key).toBe(avatarBakeJob(input).key);
    expect(avatarBakeJob(withXp({ intellect: 1400 })).key).toBe(
      avatarBakeJob(withXp({ intellect: 500 })).key,
    );
    expect(avatarBakeJob(withXp({ intellect: 1400 })).xp.intellect).toBe(500);
  });

  it('draws the start of each step, never more than earned', () => {
    const { xp } = avatarBakeJob(withXp({ strength: 610, intellect: 3600, discipline: 6999 }));
    expect(xp.strength).toBeLessThanOrEqual(610);
    expect(xp.intellect).toBe(3500);
    expect(xp.discipline).toBeLessThanOrEqual(6999);
  });

  it('has one image per character condition', () => {
    const ids = ['calm', 'rhythm', 'slack', 'rusty', 'resting'] as const;
    const jobs = ids.map((condition) => avatarBakeJob({ ...input, condition }));
    expect(new Set(jobs.map((job) => job.key)).size).toBe(ids.length);
    expect(jobs.map((job) => job.condition)).toEqual(ids);
  });

  it('draws the default avatar when it was never customized', () => {
    const job = avatarBakeJob({ ...input, avatar: null });
    expect(job.avatar).toBe(DEFAULT_AVATAR);
    expect(job.key).toBe(avatarBakeJob(input).key);
  });
});

describe('Força and Disciplina steps of the baked image', () => {
  it('maps every step back to an XP inside that same step', () => {
    for (let step = 0; step <= ATTRIBUTE_STEPS; step += 1) {
      const xp = attributeXpAtStep(step);
      expect(attributeStep(xp)).toBe(step);
      expect(attributeProgress(xp)).toBeCloseTo(step / ATTRIBUTE_STEPS, 9);
    }
  });

  it('never shows more physique than earned (rounds down)', () => {
    for (const xp of [0, 1, 120, 499, 500, 1499, 3499, 6999, 7000, 20000]) {
      expect(attributeXpAtStep(attributeStep(xp))).toBeLessThanOrEqual(xp);
    }
    expect(attributeStep(7000)).toBe(ATTRIBUTE_STEPS);
    expect(attributeXpAtStep(ATTRIBUTE_STEPS)).toBe(
      ATTRIBUTE_TIER_XP[ATTRIBUTE_TIER_XP.length - 1],
    );
  });
});

describe('cleanup of old baked folders', () => {
  it('keeps the new key and every key a screen is still showing', () => {
    const folders = ['v1-old', 'v1-agenda', 'v1-new', 'tmp-v1-crashed'];
    expect(staleBakeFolders(folders, 'v1-new', new Set(['v1-agenda']))).toEqual([
      'v1-old',
      'tmp-v1-crashed',
    ]);
  });

  it('never deletes a folder in use, so two screens with different looks cannot ping-pong', () => {
    const inUse = new Set(['v1-a', 'v1-b']);
    expect(staleBakeFolders(['v1-a', 'v1-b'], 'v1-a', inUse)).toEqual([]);
    expect(staleBakeFolders(['v1-a', 'v1-b'], 'v1-b', inUse)).toEqual([]);
  });
});
