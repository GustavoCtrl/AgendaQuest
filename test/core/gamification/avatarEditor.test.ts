import { attributeProgress } from '@/core/gamification/avatarBody';
import { AVATAR_PARTS, DEFAULT_AVATAR } from '@/core/gamification/avatarCatalog';
import {
  AVATAR_EDITOR_TABS,
  PEAK_STRENGTH_XP,
  partChoices,
  sameAvatar,
  withPart,
} from '@/core/gamification/avatarEditor';

describe('avatar editor choices', () => {
  it('offers every hair style (18) plus no hair', () => {
    const choices = partChoices('hair');
    expect(AVATAR_PARTS.hair).toHaveLength(18);
    expect(choices).toHaveLength(19);
    expect(choices[0]).toEqual({ id: null, label: 'Sem cabelo' });
  });

  it('offers no clothes (underwear only) for the top and the bottom', () => {
    expect(partChoices('top')[0]).toEqual({ id: null, label: 'Sem roupa' });
    expect(partChoices('bottom')[0]).toEqual({ id: null, label: 'Sem roupa' });
    expect(partChoices('top')).toHaveLength(AVATAR_PARTS.top.length + 1);
  });

  it('offers no beard plus the 12 beards, and no glasses', () => {
    expect(partChoices('facialHair').map((choice) => choice.id)).toEqual([
      null,
      ...AVATAR_PARTS.facialHair.map((part) => part.id),
    ]);
    expect(partChoices('glasses')[0]?.label).toBe('Sem óculos');
  });

  it('never offers an empty face or eyes', () => {
    expect(partChoices('face').every((choice) => choice.id !== null)).toBe(true);
    expect(partChoices('eyes').every((choice) => choice.id !== null)).toBe(true);
  });

  it('has the five tabs in order', () => {
    expect(AVATAR_EDITOR_TABS.map((tab) => tab.label)).toEqual([
      'Corpo',
      'Rosto',
      'Cabelo',
      'Barba',
      'Roupa',
    ]);
  });
});

describe('avatar editor changes', () => {
  it('swaps one part and keeps the rest', () => {
    const changed = withPart(DEFAULT_AVATAR, 'top', null);
    expect(changed.parts.top).toBeNull();
    expect(changed.parts.bottom).toBe(DEFAULT_AVATAR.parts.bottom);
    expect(sameAvatar(changed, DEFAULT_AVATAR)).toBe(false);
  });

  it('treats the same look as unchanged, whatever the key order', () => {
    const reordered = { ...DEFAULT_AVATAR, parts: { ...DEFAULT_AVATAR.parts } };
    expect(sameAvatar(reordered, DEFAULT_AVATAR)).toBe(true);
    expect(sameAvatar({ ...DEFAULT_AVATAR, facialHairColor: '#FFFFFF' }, DEFAULT_AVATAR)).toBe(
      false,
    );
  });

  it('previews the peak physique at the last Força tier', () => {
    expect(attributeProgress(PEAK_STRENGTH_XP)).toBe(1);
  });
});
