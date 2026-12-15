import { Circle, Ellipse, G, Path } from 'react-native-svg';

import { shade } from '@/core/gamification/avatarColors';
import type { FaceBox, Point } from '@/core/gamification/avatarGeometry';

import { LINE, lineOf, round, shadowOf } from './avatarStyle';

/*
 * Cabelos do avatar (Passo 14). Cada estilo tem até três partes:
 * - a de trás (HairBack), desenhada antes do corpo: cai atrás do pescoço e dos ombros;
 * - as peças da frente (frontHairShapes), por cima do rosto, que também viram a sombra na testa;
 * - os detalhes (HairDetails): mechas, brilho, tranças, risca.
 * Tudo em coordenadas do rosto (faceBox), dentro da mesma transformação da cabeça.
 */

/** Opacidade do cabelo raspado (rente à cabeça) por estilo. */
export const SHAVED_OPACITY: Readonly<Record<string, number>> = {
  buzz: 0.62,
  mohawk: 0.32,
  undercut: 0.4,
  fade: 0.5,
  sideFade: 0.42,
};

export type HairShape =
  | { readonly kind: 'path'; readonly d: string; readonly outline?: boolean }
  | { readonly kind: 'circle'; readonly cx: number; readonly cy: number; readonly r: number };

/** Contorno fechado com ondas para fora (cachos, black power). `from`/`to` em radianos. */
function bumpyArc(
  center: Point,
  rx: number,
  ry: number,
  from: number,
  to: number,
  bumps: number,
  grow: number,
): string {
  const at = (angle: number, scale = 1): Point => [
    center[0] + Math.cos(angle) * rx * scale,
    center[1] - Math.sin(angle) * ry * scale,
  ];
  const [x0, y0] = at(from);
  let d = `M${round(x0)} ${round(y0)}`;
  for (let i = 0; i < bumps; i += 1) {
    const a = from + ((to - from) * i) / bumps;
    const b = from + ((to - from) * (i + 1)) / bumps;
    const [qx, qy] = at((a + b) / 2, grow);
    const [px, py] = at(b);
    d += ` Q${round(qx)} ${round(qy)} ${round(px)} ${round(py)}`;
  }
  return d;
}

/** Cachos: ondas por cima da cabeça e franja ondulada, numa silhueta única. */
function curlyPath(face: FaceBox): string {
  const top = face.cy - face.ry;
  let d = bumpyArc(
    [face.cx, face.cy - 5],
    face.rx + 3.5,
    face.ry - 1,
    Math.PI + 0.42,
    -0.42,
    9,
    1.16,
  );
  const fringeY = top + 11;
  const fringeLeft = face.cx - face.rx + 2.5;
  const fringeRight = face.cx + face.rx - 2.5;
  d += ` L${round(fringeRight)} ${round(fringeY)}`;
  const waves = 4;
  for (let i = 0; i < waves; i += 1) {
    const xa = fringeRight - ((fringeRight - fringeLeft) * i) / waves;
    const xb = fringeRight - ((fringeRight - fringeLeft) * (i + 1)) / waves;
    d += ` Q${round((xa + xb) / 2)} ${round(fringeY + 4.5)} ${round(xb)} ${round(fringeY)}`;
  }
  return `${d} Z`;
}

/** Tampas de cabelo (a parte que cobre o alto da cabeça), cada uma com sua linha de cabelo. */
function caps(face: FaceBox) {
  const left = face.cx - face.rx;
  const right = face.cx + face.rx;
  const top = face.cy - face.ry;
  const dome = `M${left - 1.8} ${top + 15} C${left - 2.6} ${top - 10} ${right + 2.6} ${top - 10} ${right + 1.8} ${top + 15}`;
  return {
    /** Franja levemente arqueada. */
    fringe: `${dome} L${right - 2.5} ${top + 13} Q${face.cx + 6} ${top + 6} ${face.cx} ${top + 9} Q${face.cx - 8} ${top + 7} ${left + 2.5} ${top + 13} Z`,
    /** Penteado para trás: linha de cabelo lisa e arredondada. */
    smooth: `${dome} L${right - 2.5} ${top + 12} Q${face.cx} ${top + 4} ${left + 2.5} ${top + 12} Z`,
    /** Franja reta (chanel). */
    bangs: `${dome} L${right - 1} ${top + 13.5} Q${face.cx + 6} ${top + 12.5} ${face.cx} ${top + 12.8} Q${face.cx - 6} ${top + 12.5} ${left + 1} ${top + 13.5} Z`,
    /** Risca de lado, franja caindo para a esquerda. */
    sidePart: `${dome} L${right - 2} ${top + 13} Q${face.cx + 8} ${top + 3} ${face.cx - 4} ${top + 6} Q${face.cx - 9} ${top + 9} ${left + 2} ${top + 14} Z`,
    /** Repartido ao meio: as duas metades descem pelas têmporas. */
    centerPart: `${dome} L${right - 0.5} ${top + 20} Q${right - 3} ${top + 8} ${face.cx + 1.2} ${top + 4.5} L${face.cx - 1.2} ${top + 4.5} Q${left + 3} ${top + 8} ${left + 0.5} ${top + 20} Z`,
    /** Franja reta e cheia, cortada na altura das sobrancelhas. */
    blunt: `${dome} L${right + 0.6} ${top + 14.5} L${right - 1.4} ${top + 14} H${left + 1.4} L${left - 0.6} ${top + 14.5} Z`,
    /** Penteado para trás com a linha de cabelo arredondada e as têmporas mais baixas. */
    swept: `${dome} L${right - 1.6} ${top + 14} Q${right - 4} ${top + 5.5} ${face.cx + 1} ${top + 5.5} Q${left + 4} ${top + 5.5} ${left + 1.6} ${top + 14} Z`,
    /** Pixie: franja curta caindo em diagonal para a esquerda. */
    pixie: `${dome} L${right - 1.5} ${top + 13} Q${face.cx + 6} ${top + 5} ${face.cx - 4} ${top + 10.5} Q${left + 5} ${top + 14.5} ${left + 0.5} ${top + 19} Z`,
    /** A borda visível da tampa lisa (contorno sem fechar por cima). */
    smoothEdge: `M${right + 1.8} ${top + 15} L${right - 2.5} ${top + 12} Q${face.cx} ${top + 4} ${left + 2.5} ${top + 12} L${left - 1.8} ${top + 15}`,
  };
}

/** As peças da frente; desenhadas na cor do cabelo e também como sombra na testa. */
export function frontHairShapes(kind: string | null, face: FaceBox): readonly HairShape[] {
  const left = face.cx - face.rx;
  const right = face.cx + face.rx;
  const top = face.cy - face.ry;
  const cap = caps(face);
  const sideburn = (x: number): HairShape => ({
    kind: 'path',
    d: `M${x} ${top + 11.5} h2.6 v3.6 q0 3 -1.3 4 q-1.3 -1 -1.3 -4 Z`,
  });
  switch (kind) {
    case 'short':
    case 'bun':
      return [{ kind: 'path', d: cap.fringe }, sideburn(left + 0.4), sideburn(right - 3.2)];
    case 'long':
    case 'locs':
      return [{ kind: 'path', d: kind === 'long' ? cap.centerPart : cap.swept }];
    case 'wavy':
    case 'bob':
    case 'longWavy':
      return [{ kind: 'path', d: cap.sidePart }];
    case 'bangs':
      return [{ kind: 'path', d: cap.blunt }];
    case 'ponytail':
      return [{ kind: 'path', d: cap.swept }];
    case 'braids':
      return [{ kind: 'path', d: cap.smooth }];
    case 'pixie':
      return [
        { kind: 'path', d: cap.pixie },
        // Mechinhas na frente das orelhas.
        {
          kind: 'path',
          d: `M${left + 0.2} ${top + 15} q2.8 0.4 2.6 3.4 q-0.6 3.8 -2.2 6.6 q-0.9 -4 -0.4 -10 Z`,
        },
        {
          kind: 'path',
          d: `M${right - 0.2} ${top + 15} q-2.8 0.4 -2.6 3.4 q0.6 3.8 2.2 6.6 q0.9 -4 0.4 -10 Z`,
        },
      ];
    case 'afro':
      // A tampa se funde com o volume de trás: sem contorno próprio (a borda vem em HairDetails).
      return [{ kind: 'path', d: cap.smooth, outline: false }];
    case 'curly':
      return [{ kind: 'path', d: curlyPath(face) }];
    case 'fade':
      // Crespo curto: um volume baixo e texturizado no alto; laterais raspadas em degradê.
      return [
        {
          kind: 'path',
          d: `${bumpyArc([face.cx, top + 9], face.rx - 1.5, 16, Math.PI - 0.12, 0.12, 12, 1.07)} Q${face.cx} ${top + 5} ${round(left + 1.6)} ${round(top + 7.1)} Z`,
        },
      ];
    case 'sideFade':
      // Degradê lateral: topo curto penteado para a direita, com risca marcada à esquerda.
      return [
        {
          kind: 'path',
          d: `M${left + 3} ${top + 10} C${left + 1} ${top - 1} ${left + 8} ${top - 7} ${face.cx + 2} ${top - 7} C${right - 3} ${top - 7} ${right + 1} ${top} ${right - 1.5} ${top + 9} Q${face.cx + 6} ${top + 3} ${face.cx - 4} ${top + 5.5} Q${left + 6} ${top + 7} ${left + 3} ${top + 10} Z`,
        },
      ];
    case 'undercut':
      // Topete: volume na frente, caindo para trás; laterais raspadas.
      return [
        {
          kind: 'path',
          d: `M${left + 2} ${top + 11} C${left} ${top - 4} ${face.cx - 2} ${top - 12} ${face.cx + 6} ${top - 10} C${right + 3} ${top - 8} ${right + 3} ${top + 1} ${right - 2} ${top + 9} Q${face.cx + 3} ${top + 3} ${face.cx - 3} ${top + 6} Q${left + 5} ${top + 7} ${left + 2} ${top + 11} Z`,
        },
      ];
    case 'mohawk':
      return [
        {
          kind: 'path',
          d: `M${face.cx - 5} ${top + 10} C${face.cx - 7} ${top - 1} ${face.cx - 5} ${top - 9.5} ${face.cx - 1} ${top - 11} C${face.cx + 3.5} ${top - 12} ${face.cx + 6.5} ${top - 5} ${face.cx + 5} ${top + 10} Z`,
        },
      ];
    default:
      return [];
  }
}

export function HairShapes({
  shapes,
  fill,
  stroke,
}: {
  readonly shapes: readonly HairShape[];
  readonly fill: string;
  readonly stroke?: string;
}) {
  return (
    <>
      {shapes.map((shape, index) => {
        const outlined = stroke !== undefined && (shape.kind !== 'path' || shape.outline !== false);
        const paint = {
          fill,
          stroke: outlined ? stroke : undefined,
          strokeWidth: outlined ? LINE : undefined,
        };
        return shape.kind === 'path' ? (
          <Path key={index} d={shape.d} {...paint} strokeLinejoin="round" />
        ) : (
          <Circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} {...paint} />
        );
      })}
    </>
  );
}

/** A parte de trás do cabelo, desenhada antes do corpo (atrás do pescoço e dos ombros). */
export function HairBack({
  kind,
  face,
  hair,
}: {
  readonly kind: string | null;
  readonly face: FaceBox;
  readonly hair: string;
}) {
  const left = face.cx - face.rx;
  const right = face.cx + face.rx;
  const top = face.cy - face.ry;
  const bottom = face.cy + face.ry;
  const line = lineOf(hair);
  const back = shadowOf(hair, 0.3);
  const paint = { stroke: line, strokeWidth: LINE, strokeLinejoin: 'round' as const };
  const crown = `M${left - 3} ${face.cy} C${left - 5} ${top - 10} ${right + 5} ${top - 10} ${right + 3} ${face.cy}`;
  switch (kind) {
    case 'long':
      // Longo liso: cai reto atrás dos ombros, com as pontas levemente em V.
      return (
        <Path
          d={`${crown} C${right + 5.5} ${face.cy + 10} ${right + 6} ${bottom + 8} ${right + 5.5} ${bottom + 22} Q${face.cx + 10} ${bottom + 25} ${face.cx} ${bottom + 23} Q${face.cx - 10} ${bottom + 25} ${left - 5.5} ${bottom + 22} C${left - 6} ${bottom + 8} ${left - 5.5} ${face.cy + 10} ${left - 3} ${face.cy} Z`}
          fill={back}
          {...paint}
        />
      );
    case 'longWavy': {
      // Longo ondulado e volumoso: laterais em ondas abrindo para fora até abaixo dos ombros.
      const x = (dx: number) => face.cx + face.rx + dx;
      const rightWave = `Q${x(10)} ${face.cy + 6} ${x(7)} ${face.cy + 12} Q${x(4)} ${face.cy + 18} ${x(10)} ${bottom + 2} Q${x(14)} ${bottom + 9} ${x(9)} ${bottom + 16} Q${x(11)} ${bottom + 22} ${x(5)} ${bottom + 24}`;
      return (
        <Path
          d={`M${left - 4} ${face.cy} C${left - 6} ${top - 12} ${right + 6} ${top - 12} ${right + 4} ${face.cy} ${rightWave} Q${face.cx + 8} ${bottom + 21} ${face.cx} ${bottom + 23} Q${face.cx - 8} ${bottom + 21} ${left - 5} ${bottom + 24} ${reverseWave(face, bottom)} Z`}
          fill={back}
          {...paint}
        />
      );
    }
    case 'bangs':
      // Liso na altura dos ombros, com o corte reto embaixo.
      return (
        <Path
          d={`${crown} C${right + 5} ${face.cy + 9} ${right + 5} ${bottom + 4} ${right + 4.5} ${bottom + 12} H${left - 4.5} C${left - 5} ${bottom + 4} ${left - 5} ${face.cy + 9} ${left - 3} ${face.cy} Z`}
          fill={back}
          {...paint}
        />
      );
    case 'locs':
      // Dreads caindo atrás da cabeça até os ombros, cada um com contorno.
      return (
        <G>
          {Array.from({ length: 9 }, (_, i) => {
            const t = i / 8;
            const x = left - 4 + (right - left + 8) * t;
            const end = bottom + 14 - Math.abs(t - 0.5) * 6;
            return <Loc key={i} x1={x} y1={top + 4} x2={x + (t - 0.5) * 6} y2={end} hair={hair} />;
          })}
        </G>
      );
    case 'wavy':
      return (
        <Path
          d={`${crown} Q${right + 7} ${face.cy + 6} ${right + 4} ${face.cy + 11} Q${right + 8} ${bottom - 1} ${right + 5} ${bottom + 5} Q${face.cx} ${bottom + 9} ${left - 5} ${bottom + 5} Q${left - 8} ${bottom - 1} ${left - 4} ${face.cy + 11} Q${left - 7} ${face.cy + 6} ${left - 3} ${face.cy} Z`}
          fill={back}
          {...paint}
        />
      );
    case 'bob':
      return (
        <Path
          d={`M${left - 3.5} ${face.cy} C${left - 4.5} ${top - 9} ${right + 4.5} ${top - 9} ${right + 3.5} ${face.cy} C${right + 5.5} ${face.cy + 8} ${right + 5} ${bottom - 2} ${right + 3.5} ${bottom + 2} L${left - 3.5} ${bottom + 2} C${left - 5} ${bottom - 2} ${left - 5.5} ${face.cy + 8} ${left - 3.5} ${face.cy} Z`}
          fill={back}
          {...paint}
        />
      );
    case 'afro':
      return (
        <Path
          d={`${bumpyArc([face.cx, face.cy - 7], face.rx + 9, face.ry + 3.5, 0, Math.PI * 2, 18, 1.06)} Z`}
          fill={hair}
          {...paint}
        />
      );
    case 'ponytail':
      return (
        <G>
          <Path
            d={`M${right - 6} ${top + 1} C${right + 6} ${top - 3} ${right + 12} ${face.cy + 4} ${right + 8} ${bottom + 14} C${right + 7} ${bottom + 18} ${right + 3} ${bottom + 18} ${right + 3} ${bottom + 12} C${right + 4} ${face.cy + 6} ${right + 1} ${top + 10} ${right - 4} ${top + 8} Z`}
            fill={back}
            {...paint}
          />
          <Path
            d={`M${right + 6} ${face.cy} Q${right + 8} ${face.cy + 12} ${right + 6} ${bottom + 10}`}
            stroke={line}
            strokeWidth={0.8}
            strokeLinecap="round"
            fill="none"
            opacity={0.5}
          />
        </G>
      );
    case 'bun':
      return (
        <G>
          <Circle cx={face.cx} cy={top - 6} r={7.5} fill={hair} {...paint} />
          <Path
            d={`M${face.cx - 4} ${top - 9.5} Q${face.cx - 1} ${top - 12.5} ${face.cx + 2} ${top - 11.5}`}
            stroke={shade(hair, 1.45)}
            strokeWidth={1.2}
            strokeLinecap="round"
            fill="none"
            opacity={0.6}
          />
        </G>
      );
    default:
      return null;
  }
}

/** O lado esquerdo do longo ondulado, de baixo para cima (fecha a silhueta). */
function reverseWave(face: FaceBox, bottom: number): string {
  const x = (dx: number) => face.cx - (face.rx + dx);
  return `Q${x(11)} ${bottom + 22} ${x(9)} ${bottom + 16} Q${x(14)} ${bottom + 9} ${x(10)} ${bottom + 2} Q${x(4)} ${face.cy + 18} ${x(7)} ${face.cy + 12} Q${x(10)} ${face.cy + 6} ${x(4)} ${face.cy}`;
}

/** Um dread: traço grosso com contorno e marquinhas de textura. */
function Loc({
  x1,
  y1,
  x2,
  y2,
  hair,
  width = 3.6,
}: {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly hair: string;
  readonly width?: number;
}) {
  const line = lineOf(hair);
  const d = `M${round(x1)} ${round(y1)} Q${round((x1 + x2) / 2 + 1)} ${round((y1 + y2) / 2)} ${round(x2)} ${round(y2)}`;
  const ticks = [0.35, 0.55, 0.75, 0.92];
  return (
    <G>
      <Path d={d} stroke={line} strokeWidth={width + LINE * 2} strokeLinecap="round" fill="none" />
      <Path d={d} stroke={hair} strokeWidth={width} strokeLinecap="round" fill="none" />
      {ticks.map((t) => {
        const x = x1 + (x2 - x1) * t + 0.5;
        const y = y1 + (y2 - y1) * t;
        return (
          <Path
            key={t}
            d={`M${round(x - width * 0.4)} ${round(y)} L${round(x + width * 0.4)} ${round(y + 0.8)}`}
            stroke={line}
            strokeWidth={0.6}
            opacity={0.55}
          />
        );
      })}
    </G>
  );
}

/** Mechas, brilho sólido, risca e tranças, por cima das peças da frente. */
export function HairDetails({
  kind,
  face,
  hair,
}: {
  readonly kind: string | null;
  readonly face: FaceBox;
  readonly hair: string;
}) {
  const top = face.cy - face.ry;
  const left = face.cx - face.rx;
  const line = lineOf(hair);
  const strand = {
    stroke: line,
    strokeWidth: 0.8,
    strokeLinecap: 'round' as const,
    fill: 'none',
    opacity: 0.5,
  };
  const shine = {
    stroke: shade(hair, 1.45),
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    fill: 'none',
    opacity: 0.6,
  };
  const capShine = (
    <Path
      d={`M${left + 4} ${top + 3} Q${face.cx - 6} ${top - 3.4} ${face.cx + 1} ${top - 3.2}`}
      {...shine}
    />
  );
  switch (kind) {
    case 'short':
    case 'bun':
      return (
        <G>
          <Path
            d={`M${face.cx - 1} ${top - 2} Q${face.cx - 6} ${top + 3} ${face.cx - 9.5} ${top + 9}`}
            {...strand}
          />
          <Path
            d={`M${face.cx + 5} ${top - 1.5} Q${face.cx + 4} ${top + 3.5} ${face.cx + 1} ${top + 8}`}
            {...strand}
          />
          {capShine}
        </G>
      );
    case 'long': {
      // Risca no meio e mechas descendo para os dois lados.
      const right = face.cx + face.rx;
      return (
        <G>
          <Path
            d={`M${face.cx} ${top - 3.5} L${face.cx} ${top + 4.5}`}
            {...strand}
            opacity={0.75}
          />
          {[-1, 1].map((s) => (
            <Path
              key={s}
              d={`M${face.cx + s * 1.5} ${top - 1} Q${face.cx + s * 9} ${top + 1} ${face.cx + s * 15} ${top + 13}`}
              {...strand}
            />
          ))}
          {[left - 3.2, right + 3.2].map((x) => (
            <Path key={x} d={`M${x} ${face.cy + 2} L${x} ${face.cy + face.ry + 14}`} {...strand} />
          ))}
          <Path
            d={`M${left + 4} ${top + 4} Q${face.cx - 6} ${top - 3} ${face.cx - 2} ${top - 3.4}`}
            {...shine}
          />
        </G>
      );
    }
    case 'wavy':
    case 'bob':
    case 'longWavy': {
      const right = face.cx + face.rx;
      const bottom = face.cy + face.ry;
      return (
        <G>
          <Path
            d={`M${face.cx + 6} ${top - 2} Q${face.cx + 2} ${top + 2} ${face.cx - 3} ${top + 3} Q${face.cx - 8} ${top + 5} ${face.cx - 11} ${top + 10}`}
            {...strand}
          />
          {kind === 'longWavy'
            ? [-1, 1].map((s) => {
                const x = s < 0 ? left - 4.5 : right + 4.5;
                return (
                  <Path
                    key={s}
                    d={`M${x} ${face.cy + 3} Q${x + s * 3} ${face.cy + 10} ${x} ${face.cy + 16} Q${x - s * 2} ${bottom + 4} ${x + s * 3} ${bottom + 12}`}
                    {...strand}
                  />
                );
              })
            : null}
          {capShine}
        </G>
      );
    }
    case 'bangs':
      return (
        <G>
          {[-9, -3, 3, 9].map((dx) => (
            <Path
              key={dx}
              d={`M${face.cx + dx} ${top + 5} L${face.cx + dx * 1.05} ${top + 13}`}
              {...strand}
            />
          ))}
          {capShine}
        </G>
      );
    case 'ponytail': {
      // Penteado para trás: mechas acompanhando a cabeça até o rabo, à direita.
      const right = face.cx + face.rx;
      return (
        <G>
          <Path
            d={`M${left + 5} ${top + 11} Q${face.cx - 5} ${top - 1} ${right - 3} ${top + 2.5}`}
            {...strand}
          />
          <Path
            d={`M${face.cx - 2} ${top + 6.5} Q${face.cx + 5} ${top + 1.5} ${right - 1.5} ${top + 7}`}
            {...strand}
          />
          {capShine}
        </G>
      );
    }
    case 'pixie':
      return (
        <G>
          <Path
            d={`M${face.cx + 8} ${top - 1.5} Q${face.cx + 2} ${top + 4} ${face.cx - 7} ${top + 11}`}
            {...strand}
          />
          <Path
            d={`M${face.cx + 13} ${top + 2} Q${face.cx + 6} ${top + 6} ${face.cx} ${top + 9}`}
            {...strand}
          />
          {capShine}
        </G>
      );
    case 'fade': {
      // Textura crespa: espiraizinhas no volume do alto.
      const spots: readonly Point[] = [
        [face.cx - 11, top + 1],
        [face.cx - 4, top - 4],
        [face.cx + 4, top - 4],
        [face.cx + 11, top + 1],
        [face.cx - 7, top + 4],
        [face.cx + 1, top + 1],
        [face.cx + 8, top + 5],
      ];
      return (
        <G>
          {spots.map(([x, y]) => (
            <Path
              key={`${x}-${y}`}
              d={`M${x - 1.4} ${y + 0.6} Q${x - 1} ${y - 1.4} ${x + 1} ${y - 0.8}`}
              {...strand}
            />
          ))}
          <Path
            d={`M${left + 5} ${top + 1} Q${face.cx - 8} ${top - 5} ${face.cx - 3} ${top - 5.5}`}
            {...shine}
            strokeWidth={1.2}
          />
        </G>
      );
    }
    case 'sideFade':
      return (
        <G>
          {/* Risca marcada (raspada) do lado esquerdo. */}
          <Path
            d={`M${left + 5} ${top + 8} Q${left + 7} ${top - 1} ${face.cx - 7} ${top - 5.5}`}
            stroke={shade(hair, 1.6)}
            strokeWidth={0.8}
            strokeLinecap="round"
            fill="none"
            opacity={0.8}
          />
          <Path
            d={`M${face.cx - 4} ${top - 4} Q${face.cx + 4} ${top - 3} ${face.cx + 12} ${top + 4}`}
            {...strand}
          />
          <Path
            d={`M${face.cx - 6} ${top + 1} Q${face.cx + 2} ${top + 1} ${face.cx + 8} ${top + 6}`}
            {...strand}
          />
          <Path
            d={`M${left + 9} ${top - 1} Q${face.cx - 4} ${top - 6.5} ${face.cx + 3} ${top - 6.4}`}
            {...shine}
          />
        </G>
      );
    case 'locs': {
      // Dreads na frente, emoldurando o rosto, e as divisões na raiz.
      const right = face.cx + face.rx;
      const bottom = face.cy + face.ry;
      return (
        <G>
          {[-10, -3.5, 3.5, 10].map((dx) => (
            <Path
              key={dx}
              d={`M${face.cx + dx * 0.4} ${top - 3} L${face.cx + dx} ${top + 6}`}
              {...strand}
            />
          ))}
          {capShine}
          <Loc
            x1={left + 1.2}
            y1={top + 11}
            x2={left - 1.8}
            y2={bottom + 8}
            hair={hair}
            width={3.2}
          />
          <Loc
            x1={left - 2.4}
            y1={top + 13}
            x2={left - 4.6}
            y2={bottom + 12}
            hair={hair}
            width={3.2}
          />
          <Loc
            x1={right - 1.2}
            y1={top + 11}
            x2={right + 1.8}
            y2={bottom + 8}
            hair={hair}
            width={3.2}
          />
          <Loc
            x1={right + 2.4}
            y1={top + 13}
            x2={right + 4.6}
            y2={bottom + 12}
            hair={hair}
            width={3.2}
          />
        </G>
      );
    }
    case 'braids':
      return (
        <G>
          <Path d={`M${face.cx} ${top - 3} L${face.cx} ${top + 6}`} {...strand} opacity={0.7} />
          {capShine}
          {[-1, 1].map((side) => (
            <Braid key={side} side={side} face={face} hair={hair} />
          ))}
        </G>
      );
    case 'afro': {
      const edge = caps(face).smoothEdge;
      const spots: readonly Point[] = [
        [face.cx - 14, top - 2],
        [face.cx - 5, top - 8],
        [face.cx + 6, top - 7],
        [face.cx + 15, top - 1],
        [face.cx - 22, top + 8],
        [face.cx + 22, top + 8],
      ];
      return (
        <G>
          <Path d={edge} stroke={line} strokeWidth={LINE} fill="none" strokeLinejoin="round" />
          {spots.map(([x, y]) => (
            <Path
              key={`${x}-${y}`}
              d={`M${x - 2} ${y + 1} Q${x - 1.6} ${y - 2} ${x + 1.4} ${y - 1.2}`}
              {...strand}
            />
          ))}
          <Path
            d={`M${left + 1} ${top + 2} Q${face.cx - 10} ${top - 6} ${face.cx - 3} ${top - 7}`}
            {...shine}
          />
        </G>
      );
    }
    case 'curly': {
      // Espirais curtas espalhadas dão textura sem quebrar a silhueta.
      const spots: readonly Point[] = [
        [face.cx - 12, top + 3],
        [face.cx - 4, top - 4],
        [face.cx + 6, top - 3],
        [face.cx + 14, top + 4],
        [face.cx - 17, top + 12],
        [face.cx + 18, top + 12],
      ];
      return (
        <G>
          {spots.map(([x, y]) => (
            <Path
              key={`${x}-${y}`}
              d={`M${x - 2} ${y + 1} Q${x - 1.6} ${y - 2} ${x + 1.4} ${y - 1.2}`}
              {...strand}
            />
          ))}
          <Path
            d={`M${left + 4} ${top + 2} Q${face.cx - 8} ${top - 3.5} ${face.cx - 2} ${top - 4}`}
            {...shine}
          />
        </G>
      );
    }
    case 'undercut':
      return (
        <G>
          <Path
            d={`M${face.cx - 6} ${top + 5} Q${face.cx - 3} ${top - 5} ${face.cx + 6} ${top - 7}`}
            {...strand}
          />
          <Path
            d={`M${face.cx} ${top + 4} Q${face.cx + 3} ${top - 2} ${face.cx + 10} ${top - 4}`}
            {...strand}
          />
          <Path
            d={`M${left + 3} ${top + 4} Q${face.cx - 6} ${top - 7} ${face.cx + 1} ${top - 9}`}
            {...shine}
          />
        </G>
      );
    case 'mohawk':
      return (
        <G>
          <Path
            d={`M${face.cx + 0.5} ${top + 8} Q${face.cx} ${top - 3} ${face.cx + 1} ${top - 9}`}
            {...strand}
          />
          <Path
            d={`M${face.cx - 3.2} ${top + 4} Q${face.cx - 3.6} ${top - 4} ${face.cx - 1} ${top - 8.5}`}
            {...shine}
            strokeWidth={1.2}
          />
        </G>
      );
    default:
      return null;
  }
}

/** Uma trança caindo na frente do ombro: gomos trançados, elástico e a pontinha. */
function Braid({
  side,
  face,
  hair,
}: {
  readonly side: number;
  readonly face: FaceBox;
  readonly hair: string;
}) {
  const line = lineOf(hair);
  const segments = 6;
  const startX = face.cx + side * (face.rx - 0.5);
  const at = (i: number): Point => [startX + side * i * 0.45, face.cy + 3 + i * 4.4];
  const [endX, endY] = at(segments);
  return (
    <G>
      {Array.from({ length: segments }, (_, i) => {
        const [x, y] = at(i);
        return (
          <G key={i}>
            <Ellipse
              cx={x}
              cy={y}
              rx={2.9}
              ry={2.9}
              fill={i % 2 === 0 ? hair : shadowOf(hair, 0.22)}
              stroke={line}
              strokeWidth={LINE * 0.8}
            />
            <Path
              d={`M${x - 1.6} ${y - 1} Q${x} ${y + 0.6} ${x + 1.6} ${y - 1}`}
              stroke={line}
              strokeWidth={0.6}
              fill="none"
              opacity={0.55}
            />
          </G>
        );
      })}
      <Ellipse cx={endX} cy={endY - 1.6} rx={1.8} ry={1} fill={shade(hair, 0.55)} />
      <Path
        d={`M${endX - 1.8} ${endY - 1} Q${endX} ${endY + 4} ${endX + 1.8} ${endY - 1} Z`}
        fill={hair}
        stroke={line}
        strokeWidth={LINE * 0.8}
        strokeLinejoin="round"
      />
    </G>
  );
}
