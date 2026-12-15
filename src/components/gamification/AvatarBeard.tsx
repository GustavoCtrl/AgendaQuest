import { ClipPath, Defs, Ellipse, G, Path } from 'react-native-svg';

import type { FaceBox, Point } from '@/core/gamification/avatarGeometry';

import { LINE, lineOf, OUTLINE, round, shadowOf } from './avatarStyle';

/*
 * Barbas e bigodes (12 estilos), na cor própria da barba. Todas seguem o contorno do maxilar do
 * formato de rosto (oval, redondo ou quadrado) a partir de um mesmo cálculo (`jaw`), para
 * encaixarem no rosto em vez de parecerem manchas por cima dele.
 */

/** As barbas que cobrem o queixo: sem elas aparece a sombra do lábio de baixo. */
export const CHIN_BEARDS: ReadonlySet<string> = new Set([
  'goatee',
  'goateeMustache',
  'anchor',
  'shortBeard',
  'mediumBeard',
  'beard',
  'longBeard',
]);

/** Barbas que cobrem a parte de baixo do rosto toda (a boca aparece por um vão nelas). */
const FULL: Readonly<Record<string, { spread: number; drop: number; taper: number }>> = {
  shortBeard: { spread: 1, drop: 1.4, taper: 0 },
  mediumBeard: { spread: 1.8, drop: 5, taper: 0.1 },
  beard: { spread: 2.6, drop: 10.5, taper: 0.15 },
  longBeard: { spread: 2.6, drop: 21, taper: 0.4 },
};

/** Bigode de cada estilo: fino, normal ou cheio. */
const MUSTACHE: Readonly<Record<string, 'thin' | 'regular' | 'full'>> = {
  mustache: 'thin',
  anchor: 'thin',
  fullMustache: 'full',
  goateeMustache: 'regular',
  shortBeard: 'regular',
  mediumBeard: 'regular',
  beard: 'regular',
  longBeard: 'regular',
};

const mouthYOf = (face: FaceBox) => face.cy + 12;

/**
 * Um ponto do contorno do rosto afastado `spread` para fora (negativo = para dentro). O ângulo
 * vai de 0 (lateral direita, na altura do centro) por π/2 (queixo) até π (lateral esquerda);
 * negativo ou acima de π sobe para as têmporas. `drop` alonga o queixo para baixo (barba
 * comprida) e `taper` estreita a ponta.
 */
function jaw(face: FaceBox, spread: number, angle: number, drop = 0, taper = 0): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Rosto quadrado: superelipse (lados retos e cantos arredondados, como o retângulo do rosto).
  const power = face.corner === null ? 1 : 0.5;
  const below = Math.max(0, sin);
  const width = (face.rx + spread) * (1 - taper * below ** 4);
  const x = face.cx + width * Math.sign(cos) * Math.abs(cos) ** power;
  const y =
    face.cy + (face.ry + spread) * Math.sign(sin) * Math.abs(sin) ** power + drop * below ** 3;
  return [x, y];
}

const STEPS = 28;

/** Pontos do contorno entre dois ângulos. */
function jawPoints(
  face: FaceBox,
  spread: number | ((u: number) => number),
  from: number,
  to: number,
  drop = 0,
  taper = 0,
): Point[] {
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const u = i / STEPS;
    const s = typeof spread === 'number' ? spread : spread(u);
    return jaw(face, s, from + (to - from) * u, drop, taper);
  });
}

const polyline = (points: readonly Point[]) =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`).join(' ');

/** Faixa que acompanha o contorno: borda de fora em `outer`, largura variável ao longo dela. */
function band(
  face: FaceBox,
  from: number,
  to: number,
  outer: number,
  width: (u: number) => number,
  drop = 0,
): string {
  const outside = jawPoints(face, outer, from, to, drop);
  const inside = jawPoints(face, (u) => outer - width(u), from, to).reverse();
  return `${polyline([...outside, ...inside])} Z`;
}

/**
 * A borda de cima da barba nas bochechas: desce da costeleta acompanhando a maçã do rosto (curva,
 * não uma reta) até o canto da boca e passa por cima do lábio. Da esquerda para a direita.
 */
function cheekLine(face: FaceBox): string {
  const left = face.cx - face.rx;
  const right = face.cx + face.rx;
  const mouthY = mouthYOf(face);
  return [
    `M${left - 2} ${face.cy + 1}`,
    `C${left + 1.2} ${face.cy + 9} ${face.cx - 11} ${mouthY - 4.2} ${face.cx - 6.6} ${mouthY - 3.4}`,
    `Q${face.cx} ${mouthY - 5.6} ${face.cx + 6.6} ${mouthY - 3.4}`,
    `C${face.cx + 11} ${mouthY - 4.2} ${right - 1.2} ${face.cy + 9} ${right + 2} ${face.cy + 1}`,
  ].join(' ');
}

/** Barba por fazer: sombra rala dentro do rosto (recortada nele), sem contorno. */
export function BeardInFace({
  kind,
  face,
  color,
}: {
  readonly kind: string | null;
  readonly face: FaceBox;
  readonly color: string;
}) {
  if (kind !== 'stubble') return null;
  const bottom = face.cy + face.ry;
  return (
    <G>
      <Path
        d={`${cheekLine(face)} V${bottom + 4} H${face.cx - face.rx - 2} Z`}
        fill={color}
        opacity={0.24}
      />
      <Ellipse cx={face.cx} cy={mouthYOf(face) - 2.8} rx={6.5} ry={2} fill={color} opacity={0.18} />
    </G>
  );
}

/** As peças de cada estilo (sem o bigode, que vem depois do nariz). */
function beardPieces(kind: string, face: FaceBox): string[] {
  const chin = Math.PI / 2;
  const mouthY = mouthYOf(face);
  const full = FULL[kind];
  if (full !== undefined) {
    const start = Math.asin(1 / (face.ry + full.spread));
    const sides = jawPoints(face, full.spread, start, Math.PI - start, full.drop, full.taper);
    return [`${cheekLine(face)} ${polyline(sides).replace('M', 'L')} Z`];
  }
  switch (kind) {
    case 'goatee':
      // Envolve o queixo: borda de baixo um pouco por fora do contorno, a de cima em arco logo
      // abaixo do lábio.
      return [band(face, chin - 0.5, chin + 0.5, 1.4, (u) => 3 + 4.6 * Math.sin(Math.PI * u), 0.6)];
    case 'goateeMustache': {
      // Cavanhaque fechado: o do queixo, mais largo, ligado ao bigode pelos cantos da boca.
      const sides = [-1, 1].map((s) => {
        const x = face.cx + s * 7.4;
        return `M${x + s * 0.6} ${mouthY - 2.8} Q${x + s * 2.8} ${mouthY + 1.5} ${x + s * 2.2} ${mouthY + 6.8} L${x - s * 1.4} ${mouthY + 6.8} Q${x - s * 0.4} ${mouthY + 1.5} ${x - s * 1.6} ${mouthY - 1.6} Z`;
      });
      return [
        band(
          face,
          chin - 0.48,
          chin + 0.48,
          1.2,
          (u) => 3.2 + 4.6 * Math.sin(Math.PI * u) ** 0.8,
          0.6,
        ),
        ...sides,
      ];
    }
    case 'anchor':
      // Âncora: faixa fina no queixo com as pontas finas e a linha do meio até o lábio.
      return [
        band(
          face,
          chin - 0.62,
          chin + 0.62,
          1.2,
          (u) => 0.5 + 2.7 * Math.sin(Math.PI * u) ** 1.4,
          0.6,
        ),
        `M${face.cx - 1.4} ${mouthY + 3.4} Q${face.cx} ${mouthY + 2.8} ${face.cx + 1.4} ${mouthY + 3.4} L${face.cx + 1.7} ${face.cy + face.ry - 1} H${face.cx - 1.7} Z`,
      ];
    case 'chinstrap':
      // Barba desenhada: faixa fina na linha do maxilar, de uma costeleta à outra.
      return [band(face, 0, Math.PI, 0.6, () => 2.2, 0.4)];
    case 'sideburns':
      // Costeletas marcadas: da têmpora até o canto do maxilar, largas e com a ponta reta.
      return [-1, 1].map((s) => {
        const [from, to] = s < 0 ? [Math.PI + 0.5, Math.PI - 0.62] : [-0.5, 0.62];
        return band(face, from, to, 0.8, (u) => 5.2 - u * 1.2);
      });
    default:
      return [];
  }
}

/**
 * As barbas por cima do contorno do rosto, em 2 tons (faixa de sombra à direita e embaixo). O
 * contorno é a união das peças: os traços largos primeiro e os preenchimentos por cima.
 */
export function BeardOverFace({
  kind,
  face,
  color,
  skin,
  id,
  mouthGap,
}: {
  readonly kind: string | null;
  readonly face: FaceBox;
  readonly color: string;
  readonly skin: string;
  readonly id: string;
  /** Abre o vão da boca nas barbas cheias (a boca num traço só traz a própria pele em volta). */
  readonly mouthGap: boolean;
}) {
  if (kind === null) return null;
  const pieces = beardPieces(kind, face);
  if (pieces.length === 0) return null;
  const full = FULL[kind];
  const drop = full?.drop ?? 1;
  const line = lineOf(color);
  const mouthY = mouthYOf(face);
  const bottom = face.cy + face.ry;
  const clipId = `${id}beardLit`;
  return (
    <G>
      <Defs>
        <ClipPath id={clipId}>
          <Ellipse
            cx={face.cx - 3}
            cy={face.cy - 1.6}
            rx={face.rx + 2.2}
            ry={face.ry + 1.6 + drop * 0.9}
          />
        </ClipPath>
      </Defs>
      {pieces.map((d) => (
        <Path
          key={`o${d}`}
          d={d}
          fill="none"
          stroke={line}
          strokeWidth={OUTLINE}
          strokeLinejoin="round"
        />
      ))}
      {pieces.map((d) => (
        <Path key={`s${d}`} d={d} fill={shadowOf(color)} />
      ))}
      <G clipPath={`url(#${clipId})`}>
        {pieces.map((d) => (
          <Path key={`l${d}`} d={d} fill={color} />
        ))}
      </G>
      {full !== undefined ? (
        <>
          {/* Mechas: mais longas quanto mais comprida a barba. */}
          {(drop > 4 ? [-7, -2.5, 2.5, 7] : [-5, 5]).map((dx) => (
            <Path
              key={dx}
              d={`M${face.cx + dx} ${bottom - 2} Q${face.cx + dx * 1.15} ${bottom + drop * 0.35} ${face.cx + dx * (0.85 - full.taper)} ${bottom + drop * 0.75}`}
              stroke={line}
              strokeWidth={0.65}
              strokeLinecap="round"
              fill="none"
              opacity={0.45}
            />
          ))}
          {mouthGap ? (
            <>
              <Ellipse cx={face.cx} cy={mouthY + 1} rx={5.6} ry={3.2} fill={shadowOf(color, 0.6)} />
              <Ellipse cx={face.cx} cy={mouthY + 0.6} rx={5} ry={2.7} fill={skin} />
            </>
          ) : null}
        </>
      ) : null}
    </G>
  );
}

/** Bigode: fino (aparado), normal ou cheio (mais volumoso, com as pontas caindo nos cantos). */
export function Mustache({
  kind,
  face,
  color,
}: {
  readonly kind: string | null;
  readonly face: FaceBox;
  readonly color: string;
}) {
  const style = kind === null ? undefined : MUSTACHE[kind];
  if (style === undefined) return null;
  const { cx } = face;
  const y = mouthYOf(face);
  const d =
    style === 'thin'
      ? `M${cx - 6.6} ${y - 2.2} Q${cx - 3} ${y - 5} ${cx} ${y - 4.4} Q${cx + 3} ${y - 5} ${cx + 6.6} ${y - 2.2} Q${cx} ${y - 3.3} ${cx - 6.6} ${y - 2.2} Z`
      : style === 'regular'
        ? `M${cx - 7} ${y - 2.5} Q${cx} ${y - 6.5} ${cx + 7} ${y - 2.5} Q${cx} ${y - 3.8} ${cx - 7} ${y - 2.5} Z`
        : `M${cx - 8.8} ${y + 1} C${cx - 9} ${y - 4} ${cx - 5} ${y - 7.2} ${cx} ${y - 6} C${cx + 5} ${y - 7.2} ${cx + 9} ${y - 4} ${cx + 8.8} ${y + 1} C${cx + 7} ${y - 1.4} ${cx + 4} ${y - 2.4} ${cx} ${y - 2.4} C${cx - 4} ${y - 2.4} ${cx - 7} ${y - 1.4} ${cx - 8.8} ${y + 1} Z`;
  return (
    <G>
      <Path
        d={d}
        fill={color}
        stroke={lineOf(color)}
        strokeWidth={style === 'thin' ? 0.55 : LINE * 0.8}
        strokeLinejoin="round"
      />
      {style === 'full' ? (
        <Path
          d={`M${cx + 1} ${y - 5.2} C${cx + 5} ${y - 6} ${cx + 8} ${y - 3} ${cx + 8.2} ${y - 0.2} C${cx + 6.5} ${y - 1.9} ${cx + 4} ${y - 2.6} ${cx + 1} ${y - 2.6} Z`}
          fill={shadowOf(color)}
        />
      ) : null}
    </G>
  );
}
