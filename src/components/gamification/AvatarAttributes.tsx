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
}: {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly width: number;
  readonly color: string;
}) {
  return (
    <>
      <Circle cx={cx} cy={cy} r={r} fill="none" stroke={AURA_LINE} strokeWidth={width + LINE} />
      <Circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={width} />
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
export function IntellectAura({ tier }: { readonly tier: number }) {
  if (tier < 2) return null;
  return (
    <G>
      {tier >= 4 ? (
        <>
          <Circle cx={CENTER_X} cy={RUNE_CY} r={RUNE_R + 9} fill={AURA} opacity={0.13} />
          <Ring cx={CENTER_X} cy={RUNE_CY} r={RUNE_R + 6} width={0.9} color={AURA_LIGHT} />
        </>
      ) : null}
      {tier >= 3 ? (
        <>
          <Ring cx={CENTER_X} cy={RUNE_CY} r={RUNE_R} width={1.3} color={AURA_LIGHT} />
          <Ring cx={CENTER_X} cy={RUNE_CY} r={RUNE_R - 4.6} width={0.8} color={AURA} />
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
                stroke={AURA_LINE}
                strokeWidth={0.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </>
      ) : null}
      {SPARKS.map(([x, y, r]) => (
        <Path
          key={`${x}-${y}`}
          d={sparkPath(x, y, r)}
          fill={AURA_LIGHT}
          stroke={AURA_LINE}
          strokeWidth={0.45}
          strokeLinejoin="round"
        />
      ))}
    </G>
  );
}

/** Halo atrás da cabeça (coordenadas do rosto: vai dentro da transformação da cabeça). */
export function IntellectHalo({ tier, face }: { readonly tier: number; readonly face: FaceBox }) {
  if (tier < 1) return null;
  const cy = face.cy - face.ry * 0.15;
  const r = face.rx + 9;
  return (
    <G>
      <Ring cx={face.cx} cy={cy} r={r} width={2.2} color={AURA_LIGHT} />
      {tier >= 4 ? <Ring cx={face.cx} cy={cy} r={r + 3.6} width={0.9} color={AURA} /> : null}
    </G>
  );
}

// ---------------------------------------------------------------- Disciplina

interface GearProps {
  readonly params: BodyParams;
  readonly geometry: BodyGeometry;
}

/** Capa atrás do corpo, dos ombros até acima dos tornozelos. */
export function CapeBack({ params, geometry, id }: GearProps & { readonly id: string }) {
  const { shoulderY: sy } = geometry;
  const neckHalf = geometry.neck.w / 2;
  const s = params.shoulder;
  const hem = 204;
  const flare = s + 11;
  const cape = (dx: number) => {
    const x = (value: number) => round(CENTER_X + value + dx);
    return [
      `M${x(-neckHalf - 1)} ${sy - 6} L${x(-s * 0.9)} ${sy - 2}`,
      `C${x(-s - 4)} ${sy + 30} ${x(-flare + 1)} ${hem - 44} ${x(-flare)} ${hem}`,
      `Q${x(-flare / 2)} ${hem + 4} ${x(0)} ${hem} Q${x(flare / 2)} ${hem + 4} ${x(flare)} ${hem}`,
      `C${x(flare - 1)} ${hem - 44} ${x(s + 4)} ${sy + 30} ${x(s * 0.9)} ${sy - 2}`,
      `L${x(neckHalf + 1)} ${sy - 6} Z`,
    ].join(' ');
  };
  const d = cape(0);
  return (
    <G>
      <Path d={d} fill="none" stroke={lineOf(CAPE)} strokeWidth={LINE * 2} strokeLinejoin="round" />
      <TwoTone clipId={`${id}cape`} d={d} lit={cape(-flare * 0.35)} color={CAPE} />
    </G>
  );
}

/** Gola da capa sobre os ombros, com os fechos dourados (por cima dos braços). */
export function CapeCollar({ params, geometry }: GearProps) {
  const { shoulderY: sy } = geometry;
  const neckHalf = geometry.neck.w / 2;
  const s = params.shoulder;
  return (
    <G>
      {[-1, 1].map((side) => {
        const x = (value: number) => round(CENTER_X + side * value);
        return (
          <G key={side}>
            <Path
              d={`M${x(neckHalf + 0.5)} ${sy - 7} Q${x(s * 0.62)} ${sy - 6.8} ${x(s + 1.2)} ${sy + 2.6} L${x(s - 1.2)} ${sy + 6.6} Q${x(s * 0.56)} ${sy + 0.6} ${x(neckHalf + 2.6)} ${sy - 1.4} Z`}
              fill={side < 0 ? CAPE : shadowOf(CAPE)}
              stroke={lineOf(CAPE)}
              strokeWidth={LINE * 0.9}
              strokeLinejoin="round"
            />
            <Circle
              cx={x(neckHalf + 3.3)}
              cy={sy - 2.2}
              r={1.5}
              fill={GOLD}
              stroke={lineOf(GOLD)}
              strokeWidth={0.5}
            />
          </G>
        );
      })}
    </G>
  );
}

/** Medalha num cordão, na base do pescoço (aparece no retrato). */
export function Medal({ geometry, id }: Omit<GearProps, 'params'> & { readonly id: string }) {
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
        stroke={STEEL_DARK}
        strokeWidth={0.9}
        strokeLinecap="round"
      />
      <Circle cx={cx} cy={cy} r={r + 0.5} fill={lineOf(GOLD)} />
      <TwoTone
        clipId={`${id}medal`}
        d={circlePath(cx, cy, r)}
        lit={circlePath(cx - 0.9, cy - 0.7, r)}
        color={GOLD}
      />
      <Path d={sparkPath(cx, cy, 1.7)} fill={shade(GOLD, 1.25)} />
    </G>
  );
}

/** Cinto com fivela na altura do cós, por cima das roupas e por baixo dos braços. */
export function Belt({ geometry, ref_: ref }: Omit<GearProps, 'params'> & { readonly ref_: Ref }) {
  const y = geometry.beltY - 2;
  const height = 4.2;
  const cx = CENTER_X;
  return (
    <G>
      <G clipPath={ref('torso')}>
        <Rect x={0} y={y} width={AVATAR_WIDTH} height={height} fill={STEEL_DARK} />
        <Rect x={0} y={y} width={AVATAR_WIDTH} height={1.3} fill={shade(STEEL_DARK, 1.35)} />
        {[y, y + height].map((lineY) => (
          <Rect
            key={lineY}
            x={0}
            y={lineY - 0.3}
            width={AVATAR_WIDTH}
            height={0.6}
            fill={lineOf(STEEL_DARK)}
          />
        ))}
      </G>
      <Rect
        x={cx - 3.4}
        y={y - 0.9}
        width={6.8}
        height={height + 1.8}
        rx={1}
        fill={GOLD}
        stroke={lineOf(GOLD)}
        strokeWidth={0.6}
      />
      <Rect x={cx - 1.8} y={y + 0.6} width={3.6} height={height - 1.2} rx={0.5} fill={STEEL_DARK} />
    </G>
  );
}

/** Anel de base no chão, embaixo dos pés (no lugar da sombra, que fica por cima dele). */
export function GroundRing({ params, geometry }: GearProps) {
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
        fill={shadowOf(STEEL)}
        stroke={lineOf(STEEL)}
        strokeWidth={LINE}
      />
      <Ellipse cx={CENTER_X} cy={cy - 1.3} rx={rx - 1.6} ry={ry - 1.7} fill={STEEL} />
      <Ellipse
        cx={CENTER_X}
        cy={cy - 1.3}
        rx={rx - 1.6}
        ry={ry - 1.7}
        fill="none"
        stroke={GOLD}
        strokeWidth={0.8}
      />
      <Ellipse
        cx={CENTER_X}
        cy={cy - 1.3}
        rx={(rx - 1.6) * 0.72}
        ry={(ry - 1.7) * 0.72}
        fill="none"
        stroke={shade(GOLD, 0.85)}
        strokeWidth={0.5}
        strokeDasharray="1.6 1.2"
      />
    </G>
  );
}
