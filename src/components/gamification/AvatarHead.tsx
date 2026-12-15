import { Circle, ClipPath, Defs, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import { mix } from '@/core/gamification/avatarColors';
import type { AvatarExpression } from '@/core/gamification/avatarExpression';
import type { FaceBox } from '@/core/gamification/avatarGeometry';
import type { AvatarConfig } from '@/core/gamification/types';

import { BeardInFace, BeardOverFace, CHIN_BEARDS, Mustache } from './AvatarBeard';
import { frontHairShapes, HairDetails, HairShapes, SHAVED_OPACITY } from './AvatarHair';
import type { Ref } from './avatarStyle';
import { INK, LINE, LINE_DARK, lineOf, round, SHADOW_TONE, shadowOf, WHITE } from './avatarStyle';

/*
 * A cabeça do avatar: orelhas, rosto em 2 tons, barba (na cor dela, que pode ser diferente do
 * cabelo), nariz, boca, olhos, sobrancelhas, óculos e a frente do cabelo. A parte de trás do
 * cabelo é desenhada antes do corpo (HairBack). A expressão (pálpebras, sobrancelhas, boca,
 * olheiras) vem do estado do personagem (Passo 14d).
 */

const EYE_WHITE = '#FBF8F3';
const IRIS = '#6B4630';
const MOUTH = '#5E2E2A';
const BLUSH = '#E8806E';
const TEETH = '#FBF8F3';
const TONGUE = '#C9625A';

/** Formato do rosto como elemento SVG (usado também para recortar barba e cabelo raspado). */
function FaceShape({
  face,
  fill,
  stroke,
}: {
  readonly face: FaceBox;
  readonly fill?: string;
  readonly stroke?: string;
}) {
  // Sem `fill` o SVG pinta de preto: o contorno sozinho precisa de fill none.
  const paint = {
    fill: fill ?? 'none',
    stroke,
    strokeWidth: stroke === undefined ? undefined : LINE,
  };
  return face.corner === null ? (
    <Ellipse cx={face.cx} cy={face.cy} rx={face.rx} ry={face.ry} {...paint} />
  ) : (
    <Rect
      x={face.cx - face.rx}
      y={face.cy - face.ry}
      width={face.rx * 2}
      height={face.ry * 2}
      rx={face.corner}
      {...paint}
    />
  );
}

export function AvatarHead({
  avatar,
  face,
  expression,
  id,
  ref_: ref,
  transform,
}: {
  readonly avatar: AvatarConfig;
  readonly face: FaceBox;
  readonly expression: AvatarExpression;
  readonly id: string;
  readonly ref_: Ref;
  readonly transform: string;
}) {
  const { parts, skinTone: skin, hairColor: hair } = avatar;
  const beard = avatar.facialHairColor;
  const top = face.cy - face.ry;
  const left = face.cx - face.rx;
  const right = face.cx + face.rx;
  const eyeY = face.cy + 1;
  const mouthY = face.cy + 12;
  const skinShade = shadowOf(skin);
  const skinLine = lineOf(skin);
  const hairLine = lineOf(hair);
  const hairShapes = frontHairShapes(parts.hair, face);
  const hairShadow = frontHairShapes(parts.hair, {
    ...face,
    cx: face.cx + 0.8,
    cy: face.cy + 2.2,
  });
  const { brow } = expression;
  const chinBeard = parts.facialHair !== null && CHIN_BEARDS.has(parts.facialHair);
  const browY = (base: number, offset: number) => round(eyeY + base + offset);
  const shaved = parts.hair === null ? undefined : SHAVED_OPACITY[parts.hair];

  return (
    <G transform={transform}>
      <Defs>
        <ClipPath id={`${id}face`}>
          <FaceShape face={face} />
        </ClipPath>
      </Defs>

      {/* Orelhas com a dobra interna (a da direita na sombra). */}
      {[-1, 1].map((side) => {
        const ex = side < 0 ? left + 0.5 : right - 0.5;
        return (
          <G key={side}>
            <Ellipse
              cx={ex}
              cy={face.cy + 2}
              rx={4}
              ry={5.5}
              fill={side < 0 ? skin : skinShade}
              stroke={skinLine}
              strokeWidth={LINE}
            />
            <Path
              d={`M${ex + side * 1.3} ${face.cy - 0.8} Q${ex - side * 0.4} ${face.cy + 2} ${ex + side * 1} ${face.cy + 4.8}`}
              stroke={skinLine}
              strokeWidth={0.7}
              strokeLinecap="round"
              fill="none"
              opacity={0.55}
            />
          </G>
        );
      })}

      {/* Rosto em 2 tons: faixa de sombra do lado direito. */}
      <FaceShape face={face} fill={skinShade} />
      <G clipPath={ref('face')}>
        <FaceShape face={{ ...face, cx: face.cx - 3.2, cy: face.cy - 1.4 }} fill={skin} />
      </G>
      {[-1, 1].map((side) => (
        <Ellipse
          key={side}
          cx={face.cx + side * 10}
          cy={face.cy + 8}
          rx={3.4}
          ry={2.2}
          fill={BLUSH}
          opacity={expression.blush}
        />
      ))}

      <G clipPath={ref('face')}>
        {/* Cabelo raspado (rente): linha de cabelo curva. */}
        {shaved !== undefined ? (
          <Path
            d={`M${left - 1} ${top - 1} H${right + 1} V${top + face.ry * 0.66} Q${right - 2} ${top + face.ry * 0.3} ${face.cx} ${top + face.ry * 0.36} Q${left + 2} ${top + face.ry * 0.3} ${left - 1} ${top + face.ry * 0.66} Z`}
            fill={hair}
            opacity={shaved}
          />
        ) : null}
        {/* Sombra do cabelo na testa. */}
        <HairShapes shapes={hairShadow} fill={skinShade} />
        <BeardInFace kind={parts.facialHair} face={face} color={beard} />
      </G>
      <FaceShape face={face} stroke={skinLine} />
      <BeardOverFace
        kind={parts.facialHair}
        face={face}
        color={beard}
        skin={skin}
        id={id}
        mouthGap={!isLineMouth(expression.mouth)}
      />

      {/* Nariz: um traço de sombra do lado direito. */}
      <Path
        d={`M${face.cx + 0.8} ${eyeY + 3.5} Q${face.cx + 2.8} ${eyeY + 7} ${face.cx + 0.4} ${eyeY + 8.2}`}
        stroke={skinLine}
        strokeWidth={0.95}
        strokeLinecap="round"
        fill="none"
        opacity={0.55}
      />

      <Mustache kind={parts.facialHair} face={face} color={beard} />

      <Mouth
        kind={expression.mouth}
        cx={face.cx}
        y={mouthY}
        id={id}
        lips={chinBeard ? skin : null}
      />
      {/* Sombra do lábio de baixo: só na boca fechada e relaxada (a barba do queixo a cobre). */}
      {(expression.mouth === 'smile' || expression.mouth === 'rest') && !chinBeard ? (
        <Path
          d={`M${face.cx - 2} ${mouthY + 4.4} Q${face.cx} ${mouthY + 5.4} ${face.cx + 2} ${mouthY + 4.4}`}
          stroke={skinLine}
          strokeWidth={0.7}
          strokeLinecap="round"
          fill="none"
          opacity={0.35}
        />
      ) : null}

      <Eyes
        kind={parts.eyes ?? 'round'}
        cx={face.cx}
        y={eyeY}
        id={id}
        skin={skin}
        lid={expression.lid}
        bags={expression.eyeBags}
      />
      {[-1, 1].map((side) => (
        <Path
          key={side}
          d={`M${face.cx + side * 4.4} ${browY(-7.4, brow.inner)} Q${face.cx + side * 8.2} ${browY(-10.4, brow.arch)} ${face.cx + side * 12.2} ${browY(-7.4, brow.outer)} Q${face.cx + side * 8.2} ${browY(-8.8, brow.arch)} ${face.cx + side * 4.6} ${browY(-5.9, brow.inner)} Z`}
          fill={mix(hair, LINE_DARK, 0.3)}
          stroke={mix(hair, LINE_DARK, 0.3)}
          strokeWidth={0.5}
          strokeLinejoin="round"
        />
      ))}

      {parts.glasses !== null ? <Glasses kind={parts.glasses} cx={face.cx} y={eyeY} /> : null}

      <HairShapes shapes={hairShapes} fill={hair} stroke={hairLine} />
      <HairDetails kind={parts.hair} face={face} hair={hair} />
    </G>
  );
}

/**
 * As bocas sérias ou dormindo são um traço só: meia largura, altura das pontas e do meio da curva.
 */
const LINE_MOUTHS = {
  flat: [4, 1.6, 1.2],
  frown: [4.4, 2.9, -1.5],
  rest: [3.4, 0.8, 4],
} as const;

const isLineMouth = (kind: AvatarExpression['mouth']): kind is keyof typeof LINE_MOUTHS =>
  kind in LINE_MOUTHS;

/** A boca de cada expressão, centrada em (cx, y). */
function Mouth({
  kind,
  cx,
  y,
  id,
  lips,
}: {
  readonly kind: AvatarExpression['mouth'];
  readonly cx: number;
  readonly y: number;
  readonly id: string;
  /** Cor da pele em volta do traço da boca, para ela aparecer dentro da barba. */
  readonly lips: string | null;
}) {
  if (kind === 'smile') {
    // Sorriso fechado preenchido.
    return (
      <Path
        d={`M${cx - 4.6} ${y} Q${cx} ${y + 4.8} ${cx + 4.6} ${y} Q${cx} ${y + 1.6} ${cx - 4.6} ${y} Z`}
        fill={MOUTH}
        stroke={MOUTH}
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
    );
  }
  if (kind === 'open') {
    // Sorriso aberto: dentes em cima e a língua embaixo, recortados pela boca.
    const shape = `M${cx - 6} ${y - 0.8} Q${cx} ${y + 0.8} ${cx + 6} ${y - 0.8} C${cx + 5.4} ${y + 4.4} ${cx + 2.8} ${y + 6} ${cx} ${y + 6} C${cx - 2.8} ${y + 6} ${cx - 5.4} ${y + 4.4} ${cx - 6} ${y - 0.8} Z`;
    return (
      <G>
        <Defs>
          <ClipPath id={`${id}mouth`}>
            <Path d={shape} />
          </ClipPath>
        </Defs>
        <Path d={shape} fill={MOUTH} />
        <G clipPath={`url(#${id}mouth)`}>
          <Ellipse cx={cx} cy={y + 6.4} rx={3.4} ry={2.4} fill={TONGUE} />
          <Path
            d={`M${cx - 6} ${y - 1.5} H${cx + 6} V${y + 1.1} Q${cx} ${y + 2.8} ${cx - 6} ${y + 1.1} Z`}
            fill={TEETH}
          />
        </G>
        <Path d={shape} fill="none" stroke={MOUTH} strokeWidth={1} strokeLinejoin="round" />
      </G>
    );
  }
  const [half, ends, middle] = LINE_MOUTHS[kind];
  const line = {
    d: `M${cx - half} ${y + ends} Q${cx} ${y + middle} ${cx + half} ${y + ends}`,
    fill: 'none',
    strokeLinecap: 'round',
  } as const;
  return (
    <>
      {lips !== null ? <Path {...line} stroke={lips} strokeWidth={3.8} /> : null}
      <Path {...line} stroke={mix(MOUTH, INK, 0.5)} strokeWidth={1.5} />
    </>
  );
}

function Eyes({
  kind,
  cx,
  y,
  id,
  skin,
  lid: covered,
  bags,
}: {
  readonly kind: string;
  readonly cx: number;
  readonly y: number;
  readonly id: string;
  readonly skin: string;
  /** 0 aberto, 1 fechado. */
  readonly lid: number;
  readonly bags: boolean;
}) {
  return (
    <>
      {[-8, 8].map((dx) => {
        const ex = cx + dx;
        // Olheira: um arco de sombra logo abaixo do olho.
        const bag = bags ? (
          <Path
            d={`M${ex - 3} ${y + 4.6} Q${ex + 0.2} ${y + 7} ${ex + 3.4} ${y + 4.4}`}
            fill="none"
            stroke={shadowOf(skin, 0.5)}
            strokeWidth={1.1}
            strokeLinecap="round"
          />
        ) : null;
        if (covered >= 1) {
          return (
            <G key={dx}>
              <Path
                d={`M${ex - 3.6} ${y} Q${ex} ${y + 3.8} ${ex + 3.6} ${y}`}
                fill="none"
                stroke={INK}
                strokeWidth={1.4}
                strokeLinecap="round"
              />
              {bag}
            </G>
          );
        }
        if (kind === 'dot') {
          return (
            <G key={dx}>
              {covered > 0 ? (
                <>
                  <Path d={`M${ex - 2} ${y} A2 2.5 0 0 0 ${ex + 2} ${y} Z`} fill={INK} />
                  <Path
                    d={`M${ex - 3} ${y - 0.1} H${ex + 3}`}
                    fill="none"
                    stroke={INK}
                    strokeWidth={1.2}
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <>
                  <Ellipse cx={ex} cy={y} rx={2} ry={2.5} fill={INK} />
                  <Circle cx={ex - 0.6} cy={y - 0.9} r={0.65} fill={WHITE} />
                </>
              )}
              {bag}
            </G>
          );
        }
        const almond = kind === 'almond';
        const w = almond ? 4.3 : 3.5;
        const h = almond ? 2.7 : 3.7;
        const white = almond
          ? `M${ex - w} ${y} Q${ex} ${y - h * 1.5} ${ex + w} ${y} Q${ex} ${y + h * 1.1} ${ex - w} ${y} Z`
          : `M${ex - w} ${y} A${w} ${h} 0 1 1 ${ex + w} ${y} A${w} ${h} 0 1 1 ${ex - w} ${y} Z`;
        const lid = almond
          ? `M${ex - w - 0.4} ${y + 0.2} Q${ex} ${y - h * 1.55} ${ex + w + 0.4} ${y - 0.2}`
          : `M${ex - w - 0.3} ${y - 0.3} Q${ex} ${y - h - 1.7} ${ex + w + 0.3} ${y - 0.3}`;
        const eyeId = `${id}eye${dx < 0 ? 'L' : 'R'}`;
        const irisR = almond ? 2.2 : 2.5;
        // Pálpebra caída: do alto do olho até `cut`.
        const eyeTop = y - (almond ? h * 0.75 : h);
        const eyeBottom = y + (almond ? h * 0.55 : h);
        // O amendoado já é estreito: cobre menos, senão a íris some.
        const cut = round(eyeTop + (eyeBottom - eyeTop) * covered * (almond ? 0.55 : 1));
        return (
          <G key={dx}>
            <Defs>
              <ClipPath id={eyeId}>
                <Path d={white} />
              </ClipPath>
            </Defs>
            <Path d={white} fill={EYE_WHITE} />
            <G clipPath={`url(#${eyeId})`}>
              <Ellipse
                cx={ex}
                cy={y - h}
                rx={w + 1}
                ry={h * 0.7}
                fill={SHADOW_TONE}
                opacity={0.12}
              />
              <Circle cx={ex + 0.3} cy={y + 0.3} r={irisR} fill={IRIS} />
              <Circle cx={ex + 0.3} cy={y + 0.3} r={irisR * 0.48} fill={INK} />
              <Circle cx={ex - 0.6} cy={y - 0.8} r={0.8} fill={WHITE} />
              <Circle cx={ex + 1.2} cy={y + 1.3} r={0.38} fill={WHITE} opacity={0.85} />
              {covered > 0 ? (
                <Path
                  d={`M${ex - w - 1} ${eyeTop - 2} H${ex + w + 1} V${cut} Q${ex} ${cut + 0.9} ${ex - w - 1} ${cut} Z`}
                  fill={shadowOf(skin, 0.16)}
                />
              ) : null}
            </G>
            {/* Aberto: o traço dos cílios em cima. Caída: ele desce, e em cima fica só a dobra. */}
            <Path
              d={lid}
              stroke={covered > 0 ? lineOf(skin) : INK}
              strokeWidth={covered > 0 ? 0.8 : 1.3}
              strokeLinecap="round"
              fill="none"
            />
            {covered > 0 ? (
              <Path
                d={`M${ex - w - 0.2} ${cut} Q${ex} ${cut + 0.9} ${ex + w + 0.2} ${cut}`}
                stroke={INK}
                strokeWidth={1.3}
                strokeLinecap="round"
                fill="none"
              />
            ) : null}
            {bag}
          </G>
        );
      })}
    </>
  );
}

function Glasses({
  kind,
  cx,
  y,
}: {
  readonly kind: string;
  readonly cx: number;
  readonly y: number;
}) {
  const frame = { stroke: INK, strokeWidth: 1.3 };
  return (
    <G>
      {[-8, 8].map((dx) => (
        <G key={dx}>
          {kind === 'square' ? (
            <Rect
              x={cx + dx - 5.5}
              y={y - 4.5}
              width={11}
              height={9}
              rx={2.2}
              fill={WHITE}
              fillOpacity={0.07}
              {...frame}
            />
          ) : (
            <Circle cx={cx + dx} cy={y} r={5.4} fill={WHITE} fillOpacity={0.07} {...frame} />
          )}
          <Line
            x1={cx + dx - 2.6}
            y1={y + 1.2}
            x2={cx + dx - 0.6}
            y2={y - 2.6}
            stroke={WHITE}
            strokeWidth={0.9}
            strokeLinecap="round"
            opacity={0.55}
          />
        </G>
      ))}
      <Path
        d={`M${cx - 2.6} ${y - 0.6} Q${cx} ${y - 2} ${cx + 2.6} ${y - 0.6}`}
        fill="none"
        {...frame}
      />
    </G>
  );
}
