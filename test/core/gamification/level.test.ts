import { levelProgress, levelTitle, xpToReachLevel } from '@/core/gamification/level';

it('cada nível pede 50 XP a mais que o anterior', () => {
  expect(xpToReachLevel(1)).toBe(0);
  expect(xpToReachLevel(2)).toBe(100);
  expect(xpToReachLevel(3)).toBe(250);
  expect(xpToReachLevel(4)).toBe(450);
  expect(xpToReachLevel(10)).toBe(2700);
  expect(xpToReachLevel(30)).toBe(23_200);
});

it('levelProgress: nível, XP dentro do nível e o que falta para o próximo', () => {
  expect(levelProgress(0)).toEqual({ level: 1, totalXp: 0, xpIntoLevel: 0, xpForNextLevel: 100 });
  expect(levelProgress(99)).toEqual({
    level: 1,
    totalXp: 99,
    xpIntoLevel: 99,
    xpForNextLevel: 100,
  });
  expect(levelProgress(100)).toEqual({
    level: 2,
    totalXp: 100,
    xpIntoLevel: 0,
    xpForNextLevel: 150,
  });
  expect(levelProgress(2750)).toEqual({
    level: 10,
    totalXp: 2750,
    xpIntoLevel: 50,
    xpForNextLevel: 550,
  });
});

it('levelProgress: valores estranhos viram nível 1', () => {
  expect(levelProgress(-5).level).toBe(1);
  expect(levelProgress(Number.NaN).level).toBe(1);
});

it('título RPG por faixa de nível: Novato, Aprendiz, Aventureiro, Veterano, Mestre', () => {
  const titles = [1, 4, 5, 9, 10, 19, 20, 29, 30, 80].map(levelTitle);
  expect(titles).toEqual([
    'Novato',
    'Novato',
    'Aprendiz',
    'Aprendiz',
    'Aventureiro',
    'Aventureiro',
    'Veterano',
    'Veterano',
    'Mestre',
    'Mestre',
  ]);
});
