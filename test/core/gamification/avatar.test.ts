import {
  AVATAR_PARTS,
  CLOTHING_COLORS,
  DEFAULT_AVATAR,
  FRAME_OPTIONS,
  HAIR_COLORS,
  OPTIONAL_LAYERS,
  parseAvatarConfig,
  serializeAvatarConfig,
  SKIN_TONES,
} from '@/core/gamification/avatarCatalog';
import type { BodyParams } from '@/core/gamification/avatarBody';
import {
  attributeProgress,
  attributeTier,
  bodyParams,
  disciplinePosture,
  MIN_WAIST_TO_HIP,
  MIN_WAIST_TO_SHOULDER,
  NEUTRAL_POSTURE,
} from '@/core/gamification/avatarBody';
import { mix, shade } from '@/core/gamification/avatarColors';
import type { Point } from '@/core/gamification/avatarGeometry';
import {
  AVATAR_HEIGHT,
  AVATAR_WIDTH,
  bodyGeometry,
  CENTER_X,
  faceBox,
  mirror,
  shiftPoints,
  smoothClosedPath,
} from '@/core/gamification/avatarGeometry';
import { createCharacterRepository } from '@/core/gamification/characterRepository';
import type { AvatarConfig } from '@/core/gamification/types';
import { AVATAR_LAYERS, BODY_TYPES, FRAMES, SILHOUETTES } from '@/core/gamification/types';

import { createRepositoryHarness } from '../../support/repositoryHarness';

const CUSTOM: AvatarConfig = {
  version: 1,
  bodyType: 'obese1',
  silhouette: 'female',
  frame: 'endomorph',
  skinTone: '#4F3325',
  hairColor: '#B4493A',
  facialHairColor: '#8F8F8F',
  topColor: '#7A2E3A',
  bottomColor: '#CDB894',
  parts: {
    face: 'square',
    hair: 'bun',
    facialHair: 'beard',
    eyes: 'almond',
    glasses: 'round',
    accessory: null,
    top: null,
    bottom: 'skirt',
  },
  reflectMeasurements: true,
};

describe('configuração do avatar', () => {
  it('catálogo diverso, sem repetir: peles, cabelos, barbas, roupas e cores de roupa', () => {
    expect(new Set(SKIN_TONES).size).toBe(12);
    expect(new Set(HAIR_COLORS).size).toBe(12);
    expect(new Set(CLOTHING_COLORS).size).toBe(10);
    expect(AVATAR_PARTS.hair).toHaveLength(18);
    expect(AVATAR_PARTS.facialHair).toHaveLength(12);
    expect(AVATAR_PARTS.top).toHaveLength(7);
    expect(AVATAR_PARTS.bottom).toHaveLength(6);
    for (const layer of AVATAR_LAYERS) {
      const ids = AVATAR_PARTS[layer].map((option) => option.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('o padrão só usa peças e cores do catálogo', () => {
    expect(SKIN_TONES).toContain(DEFAULT_AVATAR.skinTone);
    expect(HAIR_COLORS).toContain(DEFAULT_AVATAR.hairColor);
    expect(CLOTHING_COLORS).toContain(DEFAULT_AVATAR.topColor);
    expect(CLOTHING_COLORS).toContain(DEFAULT_AVATAR.bottomColor);
    // A barba tem sempre cor própria, da paleta de cabelo.
    expect(HAIR_COLORS).toContain(DEFAULT_AVATAR.facialHairColor);
    for (const layer of AVATAR_LAYERS) {
      const part = DEFAULT_AVATAR.parts[layer];
      if (part === null) expect(OPTIONAL_LAYERS.has(layer)).toBe(true);
      else expect(AVATAR_PARTS[layer].map((option) => option.id)).toContain(part);
    }
  });

  it('lê o que gravou', () => {
    expect(parseAvatarConfig(serializeAvatarConfig(CUSTOM))).toEqual(CUSTOM);
  });

  it('nunca personalizado, JSON quebrado ou versão desconhecida: sem avatar', () => {
    expect(parseAvatarConfig(null)).toBeNull();
    expect(parseAvatarConfig('{quebrado')).toBeNull();
    expect(parseAvatarConfig('[]')).toBeNull();
    expect(parseAvatarConfig(JSON.stringify({ ...CUSTOM, version: 2 }))).toBeNull();
  });

  it('gravação antiga sem cor de barba (ou null): a barba fica na cor do cabelo', () => {
    const { facialHairColor: _ignored, ...old } = CUSTOM;
    expect(parseAvatarConfig(JSON.stringify(old))?.facialHairColor).toBe(CUSTOM.hairColor);
    expect(
      parseAvatarConfig(JSON.stringify({ ...CUSTOM, facialHairColor: null }))?.facialHairColor,
    ).toBe(CUSTOM.hairColor);
  });

  it('silhuetas gravadas com os nomes antigos viram Masculino e Feminino; biotipo padrão', () => {
    const { frame: _frame, ...old } = CUSTOM;
    expect(parseAvatarConfig(JSON.stringify({ ...old, silhouette: 'curvy' }))).toEqual({
      ...CUSTOM,
      silhouette: 'female',
      frame: 'mesomorph',
    });
    expect(
      parseAvatarConfig(JSON.stringify({ ...CUSTOM, silhouette: 'straight' }))?.silhouette,
    ).toBe('male');
    expect(parseAvatarConfig(JSON.stringify({ ...CUSTOM, frame: 'gigante' }))?.frame).toBe(
      'mesomorph',
    );
    expect(FRAME_OPTIONS.map((option) => option.id)).toEqual([...FRAMES]);
    expect(DEFAULT_AVATAR.frame).toBe('mesomorph');
  });

  it('cor ou peça que não existe volta à padrão da camada, sem perder o resto', () => {
    const odd = {
      ...CUSTOM,
      skinTone: 'azul',
      facialHairColor: 'ruivo',
      topColor: 12,
      parts: { ...CUSTOM.parts, hair: 'dreadlocks', face: null, eyes: 7, extra: 'x' },
    };
    expect(parseAvatarConfig(JSON.stringify({ ...odd, bodyType: 'gigante' }))).toEqual({
      ...CUSTOM,
      bodyType: DEFAULT_AVATAR.bodyType,
      skinTone: DEFAULT_AVATAR.skinTone,
      facialHairColor: CUSTOM.hairColor,
      topColor: DEFAULT_AVATAR.topColor,
      parts: { ...CUSTOM.parts, hair: 'short', face: 'oval', eyes: 'round' },
    });
    // Sem `parts`: todas as camadas no padrão.
    expect(parseAvatarConfig(JSON.stringify({ version: 1 }))).toEqual(DEFAULT_AVATAR);
  });
});

describe('corpo por medidas', () => {
  it('patamares de atributo: 500, 1.500, 3.500 e 7.000 XP; progresso contínuo entre eles', () => {
    expect([0, 499, 500, 1500, 3499, 3500, 7000, 9000].map(attributeTier)).toEqual([
      0, 0, 1, 2, 2, 3, 4, 4,
    ]);
    expect(attributeProgress(0)).toBe(0);
    expect(attributeProgress(250)).toBeCloseTo(0.125);
    expect(attributeProgress(500)).toBeCloseTo(0.25);
    expect(attributeProgress(1000)).toBeCloseTo(0.375);
    expect(attributeProgress(7000)).toBe(1);
    expect(attributeProgress(Number.NaN)).toBe(0);
  });

  it('6 tipos de corpo pelo IMC: cada um com mais volume no tronco e nos membros', () => {
    const bodies = BODY_TYPES.map((bodyType) => bodyParams(bodyType, 'male', 0));
    for (let i = 1; i < bodies.length; i += 1) {
      const [before, after] = [bodies[i - 1] as BodyParams, bodies[i] as BodyParams];
      for (const key of ['chest', 'waist', 'hip', 'upperArm', 'forearm', 'thigh'] as const) {
        expect(after[key]).toBeGreaterThan(before[key]);
      }
    }
    // Os braços acompanham o tronco: quanto mais cheio o corpo, nunca mais finos em proporção.
    for (const silhouette of SILHOUETTES) {
      const ratios = BODY_TYPES.map((bodyType) => {
        const body = bodyParams(bodyType, silhouette, 0);
        return body.upperArm / body.chest;
      });
      for (let i = 1; i < ratios.length; i += 1) {
        expect(ratios[i]).toBeGreaterThanOrEqual((ratios[i - 1] as number) - 1e-9);
      }
    }
  });

  it('a Força soma músculo a qualquer tipo de corpo, sem trocar o tipo', () => {
    for (const bodyType of BODY_TYPES) {
      const weak = bodyParams(bodyType, 'male', 0);
      const strong = bodyParams(bodyType, 'male', 7000);
      expect(strong.shoulder).toBeGreaterThan(weak.shoulder);
      expect(strong.upperArm).toBeGreaterThan(weak.upperArm);
      expect(strong.chest).toBeGreaterThan(weak.chest);
      // A gordura fica: a barriga não some e o quadril não muda.
      expect(strong.belly).toBe(weak.belly);
      expect(strong.hip).toBe(weak.hip);
    }
    // Forte e com obesidade continua maior que forte e normal.
    expect(bodyParams('obese2', 'male', 7000).waist).toBeGreaterThan(
      bodyParams('normal', 'male', 7000).waist,
    );
  });

  it('gordura e Força são independentes: o mesmo músculo em qualquer tipo de corpo', () => {
    // Do físico definido (Normal + Força alta) ao forte e volumoso (Sobrepeso ou Obesidade I +
    // Força alta): a Força soma exatamente o mesmo volume nos membros, e a barriga não muda.
    const limbs = ['upperArm', 'forearm', 'thigh', 'calf'] as const;
    for (const silhouette of SILHOUETTES) {
      const gain = (bodyType: (typeof BODY_TYPES)[number]) => {
        const weak = bodyParams(bodyType, silhouette, 0);
        const strong = bodyParams(bodyType, silhouette, 7000);
        expect(strong.belly).toBe(weak.belly);
        return limbs.map((key) => strong[key] - weak[key]);
      };
      const normal = gain('normal');
      for (const bodyType of BODY_TYPES) {
        gain(bodyType).forEach((value, i) => expect(value).toBeCloseTo(normal[i] as number, 9));
      }
    }
    // O volumoso tem o mesmo braço a mais, só com menos definição aparente.
    const defined = bodyParams('normal', 'male', 7000);
    const bulky = bodyParams('overweight', 'male', 7000);
    expect(bulky.upperArm).toBeGreaterThan(defined.upperArm);
    expect(bulky.definition).toBeLessThan(defined.definition);
    expect(bulky.definition).toBeGreaterThan(0.5);
  });

  it('biotipo: ectomorfo mais estreito, endomorfo mais largo, sem mexer na gordura nem na Força', () => {
    for (const bodyType of BODY_TYPES) {
      for (const silhouette of SILHOUETTES) {
        for (const xp of [0, 7000]) {
          const [ecto, meso, endo] = FRAMES.map((frame) =>
            bodyParams(bodyType, silhouette, xp, { frame }),
          ) as [BodyParams, BodyParams, BodyParams];
          for (const key of ['shoulder', 'hip', 'forearm', 'thigh'] as const) {
            expect(ecto[key]).toBeLessThan(meso[key]);
            expect(meso[key]).toBeLessThan(endo[key]);
          }
          expect(ecto.belly).toBe(meso.belly);
          expect(endo.belly).toBe(meso.belly);
          expect(endo.definition).toBe(meso.definition);
          // Sutil: no máximo 2 unidades de diferença para o mesomorfo.
          expect(endo.shoulder - meso.shoulder).toBeLessThanOrEqual(2);
          expect(meso.shoulder - ecto.shoulder).toBeLessThanOrEqual(2);
        }
      }
    }
    expect(bodyParams('normal', 'male', 0)).toEqual(
      bodyParams('normal', 'male', 0, { frame: 'mesomorph' }),
    );
  });

  it('a cintura nunca afina além de um limite natural (ombros e quadril)', () => {
    for (const bodyType of BODY_TYPES) {
      for (const silhouette of SILHOUETTES) {
        for (const xp of [0, 1500, 7000]) {
          const body = bodyParams(bodyType, silhouette, xp);
          expect(body.waist).toBeGreaterThanOrEqual(body.shoulder * MIN_WAIST_TO_SHOULDER - 1e-9);
          expect(body.waist).toBeGreaterThanOrEqual(body.hip * MIN_WAIST_TO_HIP[silhouette] - 1e-9);
        }
      }
    }
  });

  it('a definição só aparece depois do primeiro patamar de Força, e a gordura a esconde', () => {
    expect(bodyParams('normal', 'male', 400).definition).toBe(0);
    expect(bodyParams('normal', 'male', 1500).definition).toBeCloseTo(1 / 3);
    expect(bodyParams('normal', 'male', 7000).definition).toBe(1);
    expect(bodyParams('obese3', 'male', 7000).definition).toBeLessThan(0.5);
  });

  it('feminina: cintura mais marcada e quadril mais largo, na mesma evolução', () => {
    const male = bodyParams('normal', 'male', 1000);
    const female = bodyParams('normal', 'female', 1000);
    expect(female.hip).toBeGreaterThan(male.hip);
    expect(female.waist).toBeLessThan(male.waist);
    expect(female.shoulder).toBeLessThan(male.shoulder);
    expect(female.neck).toBeLessThan(male.neck);
    expect(female.upperArm).toBeLessThan(male.upperArm);
    expect(female.forearm).toBeLessThan(male.forearm);
    // Ombros mais estreitos que o quadril, menos no corpo bem atlético.
    for (const bodyType of BODY_TYPES) {
      expect(bodyParams(bodyType, 'female', 0).shoulder).toBeLessThan(
        bodyParams(bodyType, 'female', 0).hip,
      );
    }
    expect(male.bust).toBe(0);
    expect(female.bust).toBeGreaterThan(0);
    // O busto acompanha o tipo de corpo.
    expect(bodyParams('obese1', 'female', 0).bust).toBeGreaterThan(
      bodyParams('underweight', 'female', 0).bust,
    );
  });
});

describe('postura pela Disciplina', () => {
  it('vai da neutra (sem XP) à imponente (último patamar), sem nunca curvar', () => {
    expect(disciplinePosture(0)).toBe(NEUTRAL_POSTURE);
    expect(disciplinePosture(7000)).toBe(1);
    const values = [0, 250, 500, 1500, 3500, 5000, 7000, 99_999].map(disciplinePosture);
    values.slice(1).forEach((value, index) => {
      expect(value).toBeGreaterThanOrEqual(values[index] as number);
    });
    expect(Math.min(...values)).toBeGreaterThanOrEqual(NEUTRAL_POSTURE);
  });
});

describe('geometria do corpo', () => {
  const variants = BODY_TYPES.flatMap((bodyType) =>
    SILHOUETTES.flatMap((silhouette) =>
      FRAMES.flatMap((frame) =>
        [0, 500, 1500, 3500, 7000].map((xp) => bodyParams(bodyType, silhouette, xp, { frame })),
      ),
    ),
  );

  it('todo corpo cabe no quadro e o braço não entra no tronco', () => {
    for (const params of variants) {
      const geometry = bodyGeometry(params);
      const points = [...geometry.torso, ...geometry.arm.outline, ...geometry.leg.outline];
      for (const [x, y] of points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(AVATAR_WIDTH);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(AVATAR_HEIGHT);
      }
      const { end: hand } = geometry.arm;
      expect(hand.cx - hand.rx).toBeGreaterThanOrEqual(0);
      // As pernas nunca passam do eixo do corpo (as duas não se cruzam).
      for (const [x] of geometry.leg.outline) expect(x).toBeLessThan(CENTER_X);
    }
  });

  it('o braço é uma reta aberta que só afina, sem curva em "C" nem bolhas', () => {
    for (const params of variants) {
      const outline = bodyGeometry(params).arm.outline;
      // Contorno: [topo, deltoide, bíceps, cotovelo, antebraço, punho | punho, antebraço,
      // cotovelo, bíceps, axila].
      // Centros do bíceps, cotovelo, antebraço e punho: sempre para fora e numa reta só (o
      // cotovelo não sai da linha que liga o bíceps ao punho).
      const centers = [2, 3, 4, 5].map((k) => {
        const [ox, oy] = outline[k] as Point;
        const [ix] = outline[11 - k] as Point;
        return [(ox + ix) / 2, oy] as const;
      });
      for (let i = 1; i < centers.length; i += 1) {
        expect(centers[i]![0]).toBeLessThanOrEqual(centers[i - 1]![0] + 0.01);
      }
      const [bicep, elbow, , wrist] = centers as [Point, Point, Point, Point];
      const onLine =
        bicep[0] + ((wrist[0] - bicep[0]) * (elbow[1] - bicep[1])) / (wrist[1] - bicep[1]);
      expect(Math.abs(elbow[0] - onLine)).toBeLessThan(0.6);
      const widths = [2, 3, 4, 5].map(
        (k) => (outline[11 - k] as Point)[0] - (outline[k] as Point)[0],
      );
      for (let i = 1; i < widths.length; i += 1) {
        expect(widths[i] as number).toBeLessThanOrEqual((widths[i - 1] as number) + 0.01);
      }
    }
  });

  it('o ombro passa da lateral do peito em todo corpo; magros e normais com folga na cintura', () => {
    for (const params of variants) {
      const geometry = bodyGeometry(params);
      const shoulderTip = geometry.torso[3] as Point;
      const belowArmpit = geometry.torso[4] as Point;
      expect(shoulderTip[0]).toBeLessThanOrEqual(belowArmpit[0] + 0.01);
    }
    for (const type of ['underweight', 'normal'] as const) {
      for (const silhouette of ['male', 'female'] as const) {
        for (const xp of [0, 7000]) {
          const params = bodyParams(type, silhouette, xp);
          const elbowInner = bodyGeometry(params).arm.outline[8] as Point;
          expect(elbowInner[0]).toBeLessThanOrEqual(CENTER_X - params.waist - params.belly * 2.5);
        }
      }
    }
  });

  it('ombros quase horizontais; na feminina, a cintura fica mais alta', () => {
    const male = bodyGeometry(bodyParams('normal', 'male', 3500));
    const female = bodyGeometry(bodyParams('normal', 'female', 3500));
    const [neckBase, trap] = male.torso as [Point, Point];
    expect(trap[1] - neckBase[1]).toBeLessThanOrEqual(2);
    expect(female.waistY).toBeLessThan(male.waistY);
  });

  it('postura curvada desce ombros e cabeça; imponente sobe', () => {
    const base = bodyParams('normal', 'male', 0);
    const slumped = bodyGeometry({ ...base, posture: 0 });
    const proud = bodyGeometry({ ...base, posture: 1 });
    expect(slumped.shoulderY).toBeGreaterThan(proud.shoulderY);
    expect(slumped.headDrop).toBeGreaterThan(proud.headDrop);
  });

  it('curvado: as pontas dos ombros escorrem com os braços e o pescoço encurta', () => {
    const base = bodyParams('normal', 'male', 0);
    const neutral = bodyGeometry({ ...base, posture: 0.5 });
    const slumped = bodyGeometry({ ...base, posture: 0 });
    const proud = bodyGeometry({ ...base, posture: 1 });
    expect(neutral.shoulderDroop).toBe(0);
    expect(proud.shoulderDroop).toBe(0);
    expect(slumped.shoulderDroop).toBeGreaterThan(2);
    // O braço inteiro (manga, axila, cotovelo, punho) desce junto com a ponta do ombro.
    const drop = slumped.shoulderY - neutral.shoulderY + slumped.shoulderDroop;
    for (const key of ['shortSleeveY', 'armpitY', 'elbowY', 'wristY'] as const) {
      expect(slumped[key] - neutral[key]).toBeCloseTo(drop, 9);
    }
    // A cabeça afunda mais que os ombros, mas o queixo não passa da gola.
    const neckGap = (geometry: typeof neutral) =>
      geometry.shoulderY - 6 - (faceBox('oval', geometry.headDrop).cy + 22);
    expect(neckGap(slumped)).toBeLessThan(neckGap(neutral));
    expect(neckGap(slumped)).toBeGreaterThan(0);
  });

  it('contorno suave fechado, sem números inválidos', () => {
    const path = smoothClosedPath(bodyGeometry(variants[0] as BodyParams).torso);
    expect(path).toMatch(/^M[\d.]+ [\d.]+( C[\d. -]+)+ Z$/);
    expect(path).not.toContain('NaN');
    expect(() => smoothClosedPath([[0, 0]])).toThrow();
    expect(mirror([10, 20])).toEqual([AVATAR_WIDTH - 10, 20]);
    expect(shiftPoints([[10, 20]], -3, 1)).toEqual([[7, 21]]);
  });

  it('cada formato de rosto fica centrado e desce com a cabeça', () => {
    for (const face of AVATAR_PARTS.face) {
      const box = faceBox(face.id, 0);
      expect(box.cx).toBe(CENTER_X);
      expect(faceBox(face.id, 2).cy).toBe(box.cy + 2);
    }
    expect(faceBox('sumiu', 0)).toEqual(faceBox('oval', 0));
  });

  it('mix mistura duas cores na proporção pedida', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#204060', '#000000', 0)).toBe('#204060');
    expect(mix('#204060', '#000000', 1)).toBe('#000000');
  });

  it('shade escurece e clareia sem sair de #RRGGBB', () => {
    expect(shade('#808080', 0.5)).toBe('#404040');
    expect(shade('#808080', 2)).toBe('#ffffff');
    expect(shade('#000000', 1.5)).toBe('#808080');
  });
});

describe('repositório do personagem', () => {
  it('começa sem avatar e grava o escolhido junto com o XP', async () => {
    const harness = await createRepositoryHarness();
    try {
      const character = createCharacterRepository(harness.deps);
      expect(await character.read()).toMatchObject({
        avatar: null,
        xp: { strength: 0, intellect: 0, discipline: 0 },
      });
      harness.clock.set(5000);
      expect(await character.saveAvatar(CUSTOM)).toEqual(CUSTOM);
      expect(await character.read()).toMatchObject({ avatar: CUSTOM, updatedAt: 5000 });
    } finally {
      harness.close();
    }
  });
});
