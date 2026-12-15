import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { BodyParams } from '@/core/gamification/avatarBody';
import { mix, shade } from '@/core/gamification/avatarColors';
import type { BodyGeometry, FaceBox } from '@/core/gamification/avatarGeometry';
import { AVATAR_WIDTH, CENTER_X } from '@/core/gamification/avatarGeometry';

import { TwoTone } from './AvatarBodyArt';
import type { Ref } from './avatarStyle';
import { LINE, lineOf, round, shadowOf, WHITE } from './avatarStyle';

/*
 * Intelecto e Disciplina no avatar (Passo 14c), no mesmo estilo chapado do corpo (2 tons, sem
 * degradê). Patamares em ATTRIBUTE_TIER_XP (500, 1500, 3500, 7000), cada um soma ao anterior:
 *
 * - Intelecto, aura na cor do Estudo: halo atrás da cabeça → partículas → anel de runas atrás do
 *   corpo → anel duplo e um brilho chapado em volta.
 * - Disciplina, na cor de Geral com detalhes dourados: cinto → medalha no peito → capa (com a gola
 *   nos ombros) → anel de base no chão. A postura (avatarBody.disciplinePosture) vem à parte.
 *
 * No recorte do retrato da Agenda (y até 75) entram só o halo, a medalha e a gola da capa: o anel
 * de runas e as partículas ficam abaixo ou dos lados dele, para o retrato pequeno ficar limpo.
 *
 * `worn` (personagem Enferrujado, Passo 14d): as mesmas peças sem brilho e manchadas de ferrugem, a
 * capa com a barra rasgada, e a aura apagada (cinza, falhada, sem partículas nem brilho).
 */

/** Cores dos módulos (core/modules/registry): Estudo para o Intelecto, Geral para a Disciplina. */
const AURA = '#9B87C2';
const STEEL = '#7A93B8';
const GOLD = '#D6A53A';
const AURA_LIGHT = mix(AURA, WHITE, 0.45);
const AURA_LINE = lineOf(AURA);
const STEEL_DARK = mix(STEEL, '#1E2433', 0.45);
/** Capa e gola num aço mais escuro: destacam da camiseta azul padrão. */
const CAPE = mix(STEEL, '#1E2433', 0.33);
const RUST = '#A4552E';
const RUST_LIGHT = '#C47C45';

/** Cores do equipamento: novo, ou gasto (metal fosco puxado para a ferrugem). */
interface GearColors {
  readonly steel: string;
  readonly steelDark: string;
  readonly cape: string;
  readonly gold: string;
}
const NEW_GEAR: GearColors = { steel: STEEL, steelDark: STEEL_DARK, cape: CAPE, gold: GOLD };
const WORN_GEAR: GearColors = {
  steel: mix(STEEL, '#857A72', 0.65),
  steelDark: mix(STEEL_DARK, '#5E4A40', 0.55),
  cape: mix(CAPE, '#6F6A68', 0.6),
  gold: mix('#A88B5A', RUST, 0.3),
};
const gearColors = (worn: boolean) => (worn ? WORN_GEAR : NEW_GEAR);

/** Cores da aura: acesa (roxo do Estudo) ou apagada (cinza). */
interface AuraColors {
  readonly base: string;
  readonly light: string;
  readonly line: string;
  /** Traço falhado (só na apagada). */
  readonly dash?: string;
}
const LIT_AURA: AuraColors = { base: AURA, light: AURA_LIGHT, line: AURA_LINE };
const FADED_AURA: AuraColors = {
  base: '#B9B5BD',
  light: '#CFCBD2',
  line: '#A39EA8',
  dash: '7 4 2 5',
};
const auraColors = (worn: boolean) => (worn ? FADED_AURA : LIT_AURA);

/** Mancha irregular em volta de (x, y): um círculo amassado. */
function blotchPath(x: number, y: number, r: number): string {
  const at = (dx: number, dy: number) => `${round(x + dx * r)} ${round(y + dy * r)}`;
  return `M${at(-1, 0.1)} Q${at(-0.9, -0.9)} ${at(-0.1, -0.8)} Q${at(0.9, -1)} ${at(1.1, -0.1)} Q${at(1, 0.8)} ${at(0.3, 0.75)} Q${at(-0.4, 1.2)} ${at(-1, 0.1)} Z`;
}

/** Manchas de ferrugem: [x, y, raio], cada uma com um miolo mais claro. */
function RustSpots({
  spots,
}: {
  readonly spots: readonly (readonly [x: number, y: number, r: number])[];
}) {
  return (
    <>
      {spots.map(([x, y, r]) => (
        <G key={`${x}-${y}`}>
          <Path d={blotchPath(x, y, r)} fill={RUST} />
          <Path d={blotchPath(x - r * 0.15, y - r * 0.15, r * 0.5)} fill={RUST_LIGHT} />
        </G>
      ))}
    </>
  );
}

/** Círculo como Path (para recortes e 2 tons). */
function circlePath(x: number, y: number, r: number): string {
  return `M${round(x - r)} ${round(y)} A${r} ${r} 0 1 0 ${round(x + r)} ${round(y)} A${r} ${r} 0 1 0 ${round(x - r)} ${round(y)} Z`;
}

/** Brilho de 4 pontas centrado em (x, y). */
function sparkPath(x: number, y: number, r: number): string {
  const k = r * 0.28;
  return `M${round(x)} ${round(y - r)} L${round(x + k)} ${round(y - k)} L${round(x + r)} ${round(y)} L${round(x + k)} ${round(y + k)} L${round(x)} ${round(y + r)} L${round(x - k)} ${round(y + k)} L${round(x - r)} ${round(y)} L${round(x - k)} ${round(y - k)} Z`;
}

/** Anel chapado: traço de contorno largo e, por cima, o traço da cor (contorno fundido). */
function Ring({
  cx,
  cy,
  r,
  width,
  color,
  aura,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly width: number;
  readonly color: string;
  readonly aura: AuraColors;
}) {
  const ring = { cx, cy, r, fill: 'none' };
  // Apagada: sem contorno, só o traço falhado.
  if (aura.dash !== undefined) {
    return <Circle {...ring} stroke={color} strokeWidth={width} strokeDasharray={aura.dash} />;
  }
  return (
    <>
      <Circle {...ring} stroke={aura.line} strokeWidth={width + LINE} />
      <Circle {...ring} stroke={color} strokeWidth={width} />
    </>
  );
}

// ---------------------------------------------------------------- Intelecto

/**
 * Centro e raio do anel de runas, atrás do tronco: com o anel externo e o brilho do último patamar
 * (até RUNE_R + 9), começa abaixo do retrato (y 75).
 */
const RUNE_CY = 128;
const RUNE_R = 42;
const RUNE_CENTER = { cx: CENTER_X, cy: RUNE_CY };
/** Runas: traços curtos desenhados em pé e girados para acompanhar o anel. */
const RUNES = [
  'M0 -1.6 V1.6 M0 -1.6 L1.2 -0.5',
  'M-1 -1.6 L0 1.6 L1 -1.6',
  'M0 -1.6 V1.6 M-1 -0.5 L1 0.5',
  'M-1 1.6 L0 -1.6 L1 1.6 M-0.6 0.4 H0.6',
];
const RUNE_COUNT = 12;
/** Partículas do 2º patamar: dos lados do corpo, fora do recorte do retrato (x 27–93, y até 75). */
const SPARKS: readonly (readonly [number, number, number])[] = [
  [17, 44, 1.8],
  [103, 38, 2],
  [14, 78, 2.4],
  [106, 72, 2.6],
  [19, 112, 1.8],
  [101, 106, 2],
];

/** Aura do Intelecto atrás do corpo inteiro (o halo da cabeça é IntellectHalo). */
export function IntellectAura({
  tier,
  worn = false,
}: {
  readonly tier: number;
  readonly worn?: boolean;
}) {
  if (tier < 2) return null;
  const aura = auraColors(worn);
  return (
    <G>
      {tier >= 4 ? (
        <>
          {worn ? null : (
            <Circle cx={CENTER_X} cy={RUNE_CY} r={RUNE_R + 9} fill={aura.base} opacity={0.13} />
          )}
          <Ring {...RUNE_CENTER} r={RUNE_R + 6} width={0.9} color={aura.light} aura={aura} />
        </>
      ) : null}
      {tier >= 3 ? (
        <>
          <Ring {...RUNE_CENTER} r={RUNE_R} width={1.3} color={aura.light} aura={aura} />
          <Ring {...RUNE_CENTER} r={RUNE_R - 4.6} width={0.8} color={aura.base} aura={aura} />
          {Array.from({ length: RUNE_COUNT }, (_, index) => {
            const angle = (index / RUNE_COUNT) * Math.PI * 2;
            const cos = Math.cos(angle + Math.PI / 2);
            const sin = Math.sin(angle + Math.PI / 2);
            const x = CENTER_X + Math.cos(angle) * (RUNE_R - 2.3);
            const y = RUNE_CY + Math.sin(angle) * (RUNE_R - 2.3);
            return (
              <Path
                key={index}
                d={RUNES[index % RUNES.length] as string}
                transform={`matrix(${round(cos)} ${round(sin)} ${round(-sin)} ${round(cos)} ${round(x)} ${round(y)})`}
                fill="none"
                stroke={aura.line}
                strokeWidth={0.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </>
      ) : null}
      {(worn ? [] : SPARKS).map(([x, y, r]) => (
        <Path
          key={`${x}-${y}`}
          d={sparkPath(x, y, r)}
          fill={aura.light}
          stroke={aura.line}
          strokeWidth={0.45}
          strokeLinejoin="round"
        />
      ))}
    </G>
  );
}

/** Halo atrás da cabeça (coordenadas do rosto: vai dentro da transformação da cabeça). */
export function IntellectHalo({
  tier,
  face,
  worn = false,
}: {
  readonly tier: number;
  readonly face: FaceBox;
  readonly worn?: boolean;
}) {
  if (tier < 1) return null;
  const aura = auraColors(worn);
  const cy = face.cy - face.ry * 0.15;
  const r = face.rx + 9;
  return (
    <G>
      <Ring cx={face.cx} cy={cy} r={r} width={2.2} color={aura.light} aura={aura} />
      {tier >= 4 ? (
        <Ring cx={face.cx} cy={cy} r={r + 3.6} width={0.9} color={aura.base} aura={aura} />
      ) : null}
    </G>
  );
}

// ---------------------------------------------------------------- Disciplina

interface GearProps {
  readonly params: BodyParams;
  readonly geometry: BodyGeometry;
  readonly worn?: boolean;
}

/** Barra da capa rasgada: [posição de -1 a 1 na largura, desvio da altura]. */
const TORN_HEM: readonly (readonly [number, number])[] = [
  [-0.86, 3],
  [-0.74, -7],
  [-0.6, 4],
  [-0.42, 1],
  [-0.34, -5],
  [-0.2, 3],
  [0.1, 2],
  [0.2, -9],
  [0.32, 3],
  [0.56, 4],
  [0.66, -4],
  [0.8, 3],
  [1, 0],
];

/** Capa atrás do corpo, dos ombros até acima dos tornozelos. */
export function CapeBack({
  params,
  geometry,
  id,
  worn = false,
}: GearProps & { readonly id: string }) {
  const { cape: color } = gearColors(worn);
  const { shoulderY: sy } = geometry;
  const tipY = sy + geometry.shoulderDroop;
  const neckHalf = geometry.neck.w / 2;
  const s = params.shoulder;
  const hem = 204;
  const flare = s + 11;
  const cape = (dx: number) => {
    const x = (value: number) => round(CENTER_X + value + dx);
    const edge = worn
      ? TORN_HEM.map(([t, dy]) => `L${x(flare * t)} ${hem + dy}`).join(' ')
      : `Q${x(-flare / 2)} ${hem + 4} ${x(0)} ${hem} Q${x(flare / 2)} ${hem + 4} ${x(flare)} ${hem}`;
    return [
      `M${x(-neckHalf - 1)} ${sy - 6} L${x(-s * 0.9)} ${tipY - 2}`,
      `C${x(-s - 4)} ${sy + 30} ${x(-flare + 1)} ${hem - 44} ${x(-flare)} ${hem}`,
      edge,
      `C${x(flare - 1)} ${hem - 44} ${x(s + 4)} ${sy + 30} ${x(s * 0.9)} ${tipY - 2}`,
      `L${x(neckHalf + 1)} ${sy - 6} Z`,
    ].join(' ');
  };
  const d = cape(0);
  return (
    <G>
      <Path
        d={d}
        fill="none"
        stroke={lineOf(color)}
        strokeWidth={LINE * 2}
        strokeLinejoin="round"
      />
      <TwoTone clipId={`${id}cape`} d={d} lit={cape(-flare * 0.35)} color={color} />
    </G>
  );
}

/** Gola da capa sobre os ombros, com os fechos dourados (por cima dos braços). */
export function CapeCollar({ params, geometry, worn = false }: GearProps) {
  const { cape: color, gold } = gearColors(worn);
  const { shoulderY: sy, shoulderDroop: droop } = geometry;
  const neckHalf = geometry.neck.w / 2;
  const s = params.shoulder;
  return (
    <G>
      {[-1, 1].map((side) => {
        const x = (value: number) => round(CENTER_X + side * value);
        return (
          <G key={side}>
            <Path
              d={`M${x(neckHalf + 0.5)} ${sy - 7} Q${x(s * 0.62)} ${sy - 6.8 + droop * 0.4} ${x(s + 1.2)} ${sy + 2.6 + droop} L${x(s - 1.2)} ${sy + 6.6 + droop} Q${x(s * 0.56)} ${sy + 0.6 + droop * 0.4} ${x(neckHalf + 2.6)} ${sy - 1.4} Z`}
              fill={side < 0 ? color : shadowOf(color)}
              stroke={lineOf(color)}
              strokeWidth={LINE * 0.9}
              strokeLinejoin="round"
            />
            <Circle
              cx={x(neckHalf + 3.3)}
              cy={sy - 2.2}
              r={1.5}
              fill={gold}
              stroke={lineOf(gold)}
              strokeWidth={0.5}
            />
            {worn ? <RustSpots spots={[[x(neckHalf + 3.7), sy - 1.8, 0.9]]} /> : null}
          </G>
        );
      })}
    </G>
  );
}

/** Medalha num cordão, na base do pescoço (aparece no retrato). */
export function Medal({
  geometry,
  id,
  worn = false,
}: Omit<GearProps, 'params'> & { readonly id: string }) {
  const { steelDark, gold } = gearColors(worn);
  const { shoulderY: sy } = geometry;
  const neckHalf = geometry.neck.w / 2;
  const cx = CENTER_X;
  const cy = sy + 0.4;
  const r = 3.1;
  return (
    <G>
      <Path
        d={`M${cx - neckHalf + 0.6} ${sy - 12} Q${cx - neckHalf * 0.6} ${sy - 4} ${cx} ${cy - r + 0.2} Q${cx + neckHalf * 0.6} ${sy - 4} ${cx + neckHalf - 0.6} ${sy - 12}`}
        fill="none"
        stroke={steelDark}
        strokeWidth={0.9}
        strokeLinecap="round"
      />
      <Circle cx={cx} cy={cy} r={r + 0.5} fill={lineOf(gold)} />
      <TwoTone
        clipId={`${id}medal`}
        d={circlePath(cx, cy, r)}
        lit={circlePath(cx - 0.9, cy - 0.7, r)}
        color={gold}
      />
      {worn ? (
        <RustSpots
          spots={[
            [cx + 1, cy + 0.9, 1.5],
            [cx - 1.7, cy - 0.9, 0.8],
          ]}
        />
      ) : (
        <Path d={sparkPath(cx, cy, 1.7)} fill={shade(gold, 1.25)} />
      )}
    </G>
  );
}

/** Cinto com fivela na altura do cós, por cima das roupas e por baixo dos braços. */
export function Belt({
  geometry,
  ref_: ref,
  worn = false,
}: Omit<GearProps, 'params'> & { readonly ref_: Ref }) {
  const { steelDark, gold } = gearColors(worn);
  const y = geometry.beltY - 2;
  const height = 4.2;
  const cx = CENTER_X;
  return (
    <G>
      <G clipPath={ref('torso')}>
        <Rect x={0} y={y} width={AVATAR_WIDTH} height={height} fill={steelDark} />
        <Rect x={0} y={y} width={AVATAR_WIDTH} height={1.3} fill={shade(steelDark, 1.35)} />
        {[y, y + height].map((lineY) => (
          <Rect
            key={lineY}
            x={0}
            y={lineY - 0.3}
            width={AVATAR_WIDTH}
            height={0.6}
            fill={lineOf(steelDark)}
          />
        ))}
        {worn ? (
          <RustSpots
            spots={[
              [cx - 9, y + 2.6, 1.5],
              [cx + 7.5, y + 1.4, 1.2],
              [cx + 12.5, y + 3, 1.7],
            ]}
          />
        ) : null}
      </G>
      <Rect
        x={cx - 3.4}
        y={y - 0.9}
        width={6.8}
        height={height + 1.8}
        rx={1}
        fill={gold}
        stroke={lineOf(gold)}
        strokeWidth={0.6}
      />
      <Rect x={cx - 1.8} y={y + 0.6} width={3.6} height={height - 1.2} rx={0.5} fill={steelDark} />
      {worn ? (
        <RustSpots
          spots={[
            [cx - 2.4, y + 4.2, 1.1],
            [cx + 2.6, y + 0.2, 0.8],
          ]}
        />
      ) : null}
    </G>
  );
}

/** Anel de base no chão, embaixo dos pés (no lugar da sombra, que fica por cima dele). */
export function GroundRing({ params, geometry, worn = false }: GearProps) {
  const { steel, gold } = gearColors(worn);
  const { end: foot } = geometry.leg;
  const cy = foot.cy + foot.ry + 0.4;
  const rx = Math.max(28, params.hip + 16);
  const ry = 6.2;
  return (
    <G>
      <Ellipse
        cx={CENTER_X}
        cy={cy}
        rx={rx}
        ry={ry}
        fill={shadowOf(steel)}
        stroke={lineOf(steel)}
        strokeWidth={LINE}
      />
      <Ellipse cx={CENTER_X} cy={cy - 1.3} rx={rx - 1.6} ry={ry - 1.7} fill={steel} />
      <Ellipse
        cx={CENTER_X}
        cy={cy - 1.3}
        rx={rx - 1.6}
        ry={ry - 1.7}
        fill="none"
        stroke={gold}
        strokeWidth={0.8}
      />
      <Ellipse
        cx={CENTER_X}
        cy={cy - 1.3}
        rx={(rx - 1.6) * 0.72}
        ry={(ry - 1.7) * 0.72}
        fill="none"
        stroke={shade(gold, 0.85)}
        strokeWidth={0.5}
        strokeDasharray="1.6 1.2"
      />
      {worn ? (
        <RustSpots
          spots={[
            [CENTER_X - rx * 0.78, cy - 1, 2.1],
            [CENTER_X + rx * 0.06, cy + 2, 1.7],
            [CENTER_X + rx * 0.82, cy - 0.4, 1.9],
          ]}
        />
      ) : null}
    </G>
  );
}

// ---------------------------------------------------------------- Descansando

const SLEEP = '#6F83AD';
/** [esquerda, topo, lado] de cada "z": o primeiro cabe no recorte redondo do retrato. */
const SLEEP_MARKS: readonly (readonly [number, number, number])[] = [
  [80, 25, 5],
  [87, 14.5, 6.5],
  [96, 3.5, 8],
];

/** "z z z" subindo ao lado da cabeça, com contorno claro para destacar do cabelo. */
export function SleepMarks() {
  return (
    <G>
      {SLEEP_MARKS.map(([x, y, side]) => {
        const right = round(x + side * 0.85);
        const pen = {
          d: `M${x} ${y} H${right} L${x} ${y + side} H${right}`,
          fill: 'none',
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        } as const;
        return (
          <G key={x}>
            <Path {...pen} stroke={WHITE} strokeWidth={side * 0.24 + 1.8} />
            <Path {...pen} stroke={SLEEP} strokeWidth={side * 0.24} />
          </G>
        );
      })}
    </G>
  );
}
