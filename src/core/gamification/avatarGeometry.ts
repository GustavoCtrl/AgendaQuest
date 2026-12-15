import type { BodyParams } from './avatarBody';

/** O desenho de corpo inteiro ocupa uma grade de 120 × 240; o centro do corpo é x = 60. */
export const AVATAR_WIDTH = 120;
export const AVATAR_HEIGHT = 240;
export const CENTER_X = AVATAR_WIDTH / 2;

/** Recorte do retrato (rosto e ombros) usado na barra da Agenda: viewBox quadrado. */
export const PORTRAIT_VIEWBOX = { x: 27, y: 9, size: 66 } as const;

/**
 * A cabeça é desenhada no tamanho do rosto e reduzida a partir do queixo: proporção de ilustração
 * estilizada (cerca de 5 cabeças de altura) sem mudar as medidas do rosto.
 */
export const HEAD_SCALE = 0.9;

export type Point = readonly [number, number];

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Contorno fechado e suave passando por todos os pontos (Catmull-Rom convertido em curvas de
 * Bézier). Dá a forma orgânica de corpo com poucos pontos.
 */
export function smoothClosedPath(points: readonly Point[], tension = 1): string {
  const count = points.length;
  if (count < 3) throw new Error('smoothClosedPath needs at least 3 points');
  const at = (index: number) => points[(index + count) % count] as Point;
  const [startX, startY] = at(0);
  let path = `M${round(startX)} ${round(startY)}`;
  for (let i = 0; i < count; i += 1) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const [x3, y3] = at(i + 2);
    const k = tension / 6;
    const c1x = x1 + (x2 - x0) * k;
    const c1y = y1 + (y2 - y0) * k;
    const c2x = x2 - (x3 - x1) * k;
    const c2y = y2 - (y3 - y1) * k;
    path += ` C${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ${round(x2)} ${round(y2)}`;
  }
  return `${path} Z`;
}

/** Os pontos deslocados (faixa de sombra chapada: a peça menos ela mesma deslocada). */
export function shiftPoints(points: readonly Point[], dx: number, dy = 0): Point[] {
  return points.map(([x, y]) => [x + dx, y + dy]);
}

/** O ponto refletido no eixo do corpo (lado direito a partir do esquerdo). */
export function mirror([x, y]: Point): Point {
  return [AVATAR_WIDTH - x, y];
}

export interface Limb {
  /** Pontos do contorno (lado esquerdo do personagem; o direito é o espelho). */
  readonly outline: readonly Point[];
  /** Mão ou pé: centro e raios. */
  readonly end: {
    readonly cx: number;
    readonly cy: number;
    readonly rx: number;
    readonly ry: number;
  };
}

export interface BodyGeometry {
  /** Linha dos ombros (desce quando a postura cai). */
  readonly shoulderY: number;
  /** Quanto a cabeça desce em relação à postura neutra. */
  readonly headDrop: number;
  /** Quanto a ponta do ombro (e o braço todo) cai além da linha dos ombros: só na postura curvada. */
  readonly shoulderDroop: number;
  readonly neck: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly torso: readonly Point[];
  readonly arm: Limb;
  /** Axila: daqui para baixo o contorno de dentro do braço aparece na frente do tronco. */
  readonly armpitY: number;
  readonly leg: Limb;
  /** Onde terminam a manga curta e o short. */
  readonly shortSleeveY: number;
  readonly shortsY: number;
  /** Para detalhes de roupa e definição. */
  readonly chestY: number;
  readonly waistY: number;
  readonly hipY: number;
  /** Para dobras de tecido e punhos. */
  readonly elbowY: number;
  /** Centro do cotovelo esquerdo (o direito é o espelho). */
  readonly elbowX: number;
  readonly wristY: number;
  readonly kneeY: number;
  /** Cós da calça e a faixa da roupa íntima de baixo (boxer na masculina, mais cavada na feminina). */
  readonly beltY: number;
  readonly underwearTop: number;
  readonly underwearBottom: number;
  /** Borda de baixo do top esportivo (silhueta feminina) e do cropped. */
  readonly braBottom: number;
  readonly cropBottom: number;
  /** Barra da roupa de cima (camiseta, regata, polo...). */
  readonly hemY: number;
  /** Fim das pernas do short esportivo e barra da saia. */
  readonly sportShortsY: number;
  readonly skirtY: number;
  readonly ankleY: number;
}

/**
 * Proporções fixas do corpo (alturas na grade), iguais para todos os tipos de corpo e biotipos:
 * ilustração com cerca de 5,5 cabeças, pernas de umas 2 cabeças e tronco mais curto que elas.
 */
const WAIST_Y = 110;
/** Na feminina, a cintura natural fica mais alta (acima do umbigo). */
const FEMALE_WAIST_Y = 105;
const HIP_Y = 130;
const CROTCH_Y = 143;
const KNEE_Y = 182;
const ANKLE_Y = 221;
const BELT_Y = 118;
const UNDERWEAR_TOP = 121;
/**
 * Abertura do braço: quanto o punho se afasta do ombro para cada unidade de altura. O mínimo é o
 * braço relaxado; o máximo (cerca de 10°) evita o braço em "A" nos corpos mais cheios.
 */
const ARM_OPEN_MIN = 0.04;
const ARM_OPEN_MAX = 0.17;

/** O corpo de frente a partir das medidas. Só números: o componente transforma em SVG. */
export function bodyGeometry(params: BodyParams): BodyGeometry {
  const cx = CENTER_X;
  const female = params.bust > 0;
  const slump = 0.5 - params.posture; // > 0 curvado, < 0 imponente
  // Curvado (Passo 14d), de 0 a 1: de frente, a cabeça afunda mais que os ombros (o pescoço
  // encurta) e as pontas dos ombros escorrem, levando os braços junto.
  const sag = Math.max(0, slump) * 2;
  const shoulderY = 72 + slump * 4 + sag;
  const headDrop = slump * 3 + sag * 4;
  const droop = sag * 3.4;
  /** Altura de onde o braço pende. */
  const armTop = shoulderY + droop;
  const neckHalf = params.neck;
  const bellyOut = params.belly * 2.5;
  const waistSide = params.waist + bellyOut;
  const waistY = female ? FEMALE_WAIST_Y : WAIST_Y;
  const bustSide = params.chest + params.bust * 0.3;

  // Ombros quase horizontais (trapézio baixo) e arredondados no deltoide; na feminina, mais
  // estreitos e macios. Abaixo da axila, a masculina afina em V até a cintura; a feminina tem o busto,
  // a cintura marcada e a abertura suave para o quadril.
  const shoulders: Point[] = female
    ? [
        [cx - neckHalf - 1, shoulderY - 6],
        [cx - params.shoulder * 0.55, shoulderY - 3.4 + slump * 1.5 + droop * 0.3],
        [cx - params.shoulder * 0.9, armTop - 1.6],
        [cx - params.shoulder - 0.2, armTop + 4],
      ]
    : [
        [cx - neckHalf - 1, shoulderY - 6],
        [cx - params.shoulder * 0.55, shoulderY - 4.2 + slump * 1.5 + droop * 0.3],
        [cx - params.shoulder * 0.93, armTop - 2.6],
        [cx - params.shoulder - 0.6, armTop + 3],
      ];
  const body: Point[] = female
    ? [
        [cx - bustSide, armTop + 15],
        [cx - params.chest * 0.94, shoulderY + 24],
        [cx - waistSide, waistY],
        [cx - (waistSide * 0.38 + params.hip * 0.62), 118],
        [cx - params.hip, HIP_Y + 1],
        [cx - params.hip + 0.8, HIP_Y + 9],
      ]
    : [
        [cx - params.chest - 1, armTop + 13],
        [cx - (params.chest * 0.88 + waistSide * 0.12), shoulderY + 25],
        [cx - waistSide, waistY],
        [cx - (waistSide * 0.45 + params.hip * 0.55), 121],
        [cx - params.hip, HIP_Y],
        [cx - params.hip + 0.5, HIP_Y + 9],
      ];
  const torso = [...shoulders, ...body];
  const torsoOutline = [
    ...torso,
    [cx, HIP_Y + 10] as Point,
    ...torso
      .slice()
      .reverse()
      .map((point) => mirror(point)),
  ];

  // Braço: uma reta só do ombro ao punho (úmero, cotovelo e antebraço alinhados), levemente
  // aberta. Nos corpos magros e normais ela passa com folga da cintura; nos mais cheios a abertura
  // tem limite e o braço desce na frente do flanco (de frente, o braço cobre a lateral da barriga),
  // em vez de entortar em "C" para desviar dela.
  const upper = params.upperArm;
  const fore = params.forearm;
  const jointX = cx - params.shoulder + upper * 0.55;
  const jointY = armTop + 6;
  const bicepY = armTop + 22;
  const elbowY = armTop + 38;
  const wristY = armTop + 68;
  const forearmY = elbowY + (wristY - elbowY) * 0.3;
  // Espessura que só afina do deltoide ao punho: sem bolha no bíceps nem cintura no cotovelo.
  const bicepHalf = upper * 0.88;
  const forearmHalf = Math.min(fore * 0.95, bicepHalf);
  const elbowHalf = (bicepHalf + forearmHalf) / 2;
  const wristHalf = fore * 0.7;
  const span = wristY - jointY;
  const flankAtElbow = female ? Math.max(waistSide, waistSide * 0.7 + params.hip * 0.3) : waistSide;
  const clearElbow = cx - flankAtElbow - elbowHalf * 0.92 - 2;
  const clearWrist = cx - params.hip - wristHalf * 0.92 - 2.4;
  const open = Math.min(
    ARM_OPEN_MAX * span,
    Math.max(
      ARM_OPEN_MIN * span,
      ((jointX - clearElbow) * span) / (elbowY - jointY),
      jointX - clearWrist,
    ),
  );
  /** Centro do braço na altura y (reta do ombro ao punho). */
  const armAt = (y: number) => jointX - (open * (y - jointY)) / span;
  const wristX = armAt(wristY);
  const arm: Limb = {
    outline: [
      // O alto do braço nasce dentro do ombro: a silhueta passa do ombro ao braço sem degrau.
      [cx - params.shoulder + 0.8, armTop + 3],
      [armAt(armTop + 11) - upper * 0.85 - 0.4, armTop + 11],
      [armAt(bicepY) - bicepHalf, bicepY],
      [armAt(elbowY) - elbowHalf, elbowY],
      [armAt(forearmY) - forearmHalf, forearmY],
      [wristX - wristHalf, wristY],
      [wristX + wristHalf * 0.92, wristY],
      [armAt(forearmY) + forearmHalf * 0.92, forearmY],
      [armAt(elbowY) + elbowHalf * 0.92, elbowY],
      [armAt(bicepY) + bicepHalf * 0.92, bicepY],
      [armAt(armTop + 10) + upper * 0.5, armTop + 10],
    ],
    end: {
      cx: wristX,
      cy: wristY + 5,
      rx: fore * 0.95 + 0.5,
      ry: fore * 1.1 + 0.8,
    },
  };

  const legX = cx - params.hip * 0.48 - 0.8;
  const splay = 1.6; // quanto o tornozelo abre para fora
  const leg: Limb = {
    outline: [
      [cx - params.hip + 1.2, HIP_Y - 2],
      [legX - params.thigh - 0.5, 153],
      [legX - params.thigh * 0.82 - 0.4, 168],
      [legX - params.calf * 0.8 - 0.6 - splay * 0.25, KNEE_Y],
      [legX - params.calf - 0.8 - splay * 0.6, 198],
      [legX - 3.4 - splay, ANKLE_Y],
      [legX + 3 - splay, ANKLE_Y],
      [legX + params.calf * 0.75 - splay * 0.6, 198],
      [Math.min(legX + params.calf * 0.7 - splay * 0.25, cx - 1.6), KNEE_Y],
      // Coxas cheias se encostam no meio, mas nunca passam do eixo: as duas pernas não se cruzam.
      [Math.min(legX + params.thigh * 0.85, cx - 0.8), 155],
      [cx - 0.4, CROTCH_Y],
      [cx - 0.3, HIP_Y - 2],
    ],
    end: { cx: legX - 0.5 - splay, cy: 224.5, rx: 7.2, ry: 5 },
  };

  const braBottom = shoulderY + 25 + params.bust;
  return {
    shoulderY,
    headDrop,
    shoulderDroop: droop,
    neck: { x: cx - neckHalf, y: shoulderY - 18, w: neckHalf * 2, h: 20 },
    torso: torsoOutline,
    arm,
    armpitY: armTop + 12,
    leg,
    shortSleeveY: armTop + 24,
    shortsY: 168,
    chestY: shoulderY + 18,
    waistY,
    hipY: HIP_Y,
    elbowY,
    elbowX: armAt(elbowY),
    wristY,
    kneeY: KNEE_Y,
    beltY: BELT_Y,
    underwearTop: UNDERWEAR_TOP,
    underwearBottom: female ? 147 : 155,
    braBottom,
    cropBottom: female ? braBottom + 3 : shoulderY + 30,
    hemY: HIP_Y + 6,
    sportShortsY: 154,
    skirtY: 170,
    ankleY: ANKLE_Y,
  };
}

/** Contorno do rosto de cada formato; olhos, orelhas e cabelo se posicionam por ele. */
export interface FaceBox {
  readonly cx: number;
  readonly cy: number;
  /** Meia largura e meia altura. */
  readonly rx: number;
  readonly ry: number;
  /** Rosto quadrado: retângulo com cantos arredondados; os outros são elipses. */
  readonly corner: number | null;
}

const FACES: Readonly<Record<string, Omit<FaceBox, 'cy'>>> = {
  oval: { cx: CENTER_X, rx: 18.5, ry: 22, corner: null },
  round: { cx: CENTER_X, rx: 20, ry: 20.5, corner: null },
  square: { cx: CENTER_X, rx: 18.5, ry: 21.5, corner: 10 },
};

/** Altura do centro do rosto em postura neutra. */
const HEAD_CY = 38;

export function faceBox(face: string | null, headDrop: number): FaceBox {
  const shape = FACES[face ?? 'oval'] ?? (FACES.oval as Omit<FaceBox, 'cy'>);
  return { ...shape, cy: HEAD_CY + headDrop };
}
