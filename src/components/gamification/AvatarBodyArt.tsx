import type { ReactNode } from 'react';
import { Circle, ClipPath, Defs, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import type { BodyParams } from '@/core/gamification/avatarBody';
import { shade } from '@/core/gamification/avatarColors';
import type { BodyGeometry, Point } from '@/core/gamification/avatarGeometry';
import {
  AVATAR_HEIGHT,
  AVATAR_WIDTH,
  CENTER_X,
  mirror,
  shiftPoints,
  smoothClosedPath,
} from '@/core/gamification/avatarGeometry';
import type { AvatarConfig } from '@/core/gamification/types';

import type { Ref } from './avatarStyle';
import { LINE, lineOf, OUTLINE, round, SHADOW_TONE, shadowOf, WHITE } from './avatarStyle';

/*
 * O corpo do avatar em camadas: a silhueta (todos os contornos primeiro e os preenchimentos por
 * cima, para ombro/braço, mão/antebraço e pescoço/tronco se fundirem sem linha de corte), o corpo
 * em pele, a roupa íntima da base, a roupa de baixo, os tênis e a roupa de cima. As roupas são
 * descritas pela forma (mangas, cobertura, gola, comprimento) e pintadas na cor escolhida.
 *
 * No Android, um recorte com várias formas que se cruzam se anula onde elas se sobrepõem: cada
 * recorte aqui tem uma forma só (ou formas que não se tocam, como os dois braços).
 */

const SHOE = '#3A3F4A';
const SOLE = '#EEEBE4';
const LACE = '#E4E1DA';
const SHIRT = '#F3F0E8';
/** Roupa íntima da base (boxer; top e short esportivos na silhueta feminina). */
const UNDERWEAR = '#4B5263';
/** Pés levemente abertos (graus). */
const FOOT_TURN = 7;

interface TopStyle {
  readonly sleeves: 'none' | 'short' | 'long';
  /** Quanto do tronco cobre: inteiro, de regata (cavas) ou cropped (até as costelas). */
  readonly cover: 'full' | 'tank' | 'crop';
  readonly neck: 'crew' | 'scoop' | 'polo' | 'hood' | 'open';
}

const TOPS: Readonly<Record<string, TopStyle>> = {
  tee: { sleeves: 'short', cover: 'full', neck: 'crew' },
  tank: { sleeves: 'none', cover: 'tank', neck: 'scoop' },
  crop: { sleeves: 'none', cover: 'crop', neck: 'scoop' },
  polo: { sleeves: 'short', cover: 'full', neck: 'polo' },
  longSleeve: { sleeves: 'long', cover: 'full', neck: 'crew' },
  hoodie: { sleeves: 'long', cover: 'full', neck: 'hood' },
  jacket: { sleeves: 'long', cover: 'full', neck: 'open' },
};

interface BottomStyle {
  /** Até o tornozelo, o joelho, o meio da coxa, ou saia (forma própria, solta das pernas). */
  readonly length: 'long' | 'knee' | 'short' | 'skirt';
  /** Altura do cós. */
  readonly band: number;
  readonly fly?: boolean;
  readonly pockets?: boolean;
  readonly cuffs?: boolean;
  readonly drawstring?: boolean;
  readonly folds?: boolean;
}

const BOTTOMS: Readonly<Record<string, BottomStyle>> = {
  jeans: { length: 'long', band: 3, fly: true, pockets: true, folds: true },
  joggers: { length: 'long', band: 3.6, cuffs: true, drawstring: true, folds: true },
  leggings: { length: 'long', band: 4 },
  shorts: { length: 'knee', band: 3, fly: true, pockets: true },
  sportShorts: { length: 'short', band: 3.6, drawstring: true },
  skirt: { length: 'skirt', band: 3 },
};

/** Rotação de um grupo em torno de um ponto, como matriz (a única transformação confiável aqui). */
function rotateAbout(degrees: number, x: number, y: number): string {
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return `matrix(${round(cos)} ${round(sin)} ${round(-sin)} ${round(cos)} ${round(x - cos * x + sin * y)} ${round(y - sin * x - cos * y)})`;
}

/**
 * Peça em 2 tons: toda na cor da sombra e, por cima, a mesma peça deslocada na direção da luz
 * (recortada pela peça) na cor base. Sobra uma faixa de sombra sólida do lado oposto à luz.
 */
export function TwoTone({
  clipId,
  d,
  lit,
  color,
  shadow,
}: {
  readonly clipId: string;
  readonly d: string;
  readonly lit: string;
  readonly color: string;
  readonly shadow?: string;
}) {
  return (
    <>
      <Defs>
        <ClipPath id={clipId}>
          <Path d={d} />
        </ClipPath>
      </Defs>
      <Path d={d} fill={shadow ?? shadowOf(color)} />
      <Path d={lit} fill={color} clipPath={`url(#${clipId})`} />
    </>
  );
}

/** Traço da silhueta (por baixo dos preenchimentos). */
function Outline({ d, color }: { readonly d: string; readonly color: string }) {
  return <Path d={d} fill="none" stroke={color} strokeWidth={OUTLINE} strokeLinejoin="round" />;
}

/** Mão relaxada de frente: palma arredondada, contínua com o antebraço. */
function palmPath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${round(cx - rx * 0.72)} ${round(cy - ry * 0.95)} C${round(cx - rx * 1.14)} ${round(cy - ry * 0.2)} ${round(cx - rx * 1.04)} ${round(cy + ry * 1.05)} ${round(cx - rx * 0.05)} ${round(cy + ry * 1.2)} C${round(cx + rx * 0.86)} ${round(cy + ry * 1.22)} ${round(cx + rx * 1.08)} ${round(cy + ry * 0.25)} ${round(cx + rx * 0.72)} ${round(cy - ry * 0.95)} Z`;
}

export function AvatarBodyArt({
  avatar,
  params,
  geometry,
  chinY,
  id,
  ref_: ref,
  beforeArms,
}: {
  readonly avatar: AvatarConfig;
  readonly params: BodyParams;
  readonly geometry: BodyGeometry;
  readonly chinY: number;
  readonly id: string;
  readonly ref_: Ref;
  /** Desenhado por cima das roupas e por baixo dos braços (ex.: o cinto da Disciplina). */
  readonly beforeArms?: ReactNode;
}) {
  const skin = avatar.skinTone;
  const topId = avatar.parts.top;
  const top = topId === null ? null : (TOPS[topId] ?? null);
  const bottomId = avatar.parts.bottom;
  const bottom = bottomId === null ? null : (BOTTOMS[bottomId] ?? null);
  const skirt = bottom?.length === 'skirt';
  const pants = bottom !== null && !skirt;
  const female = params.bust > 0;
  // O top esportivo só aparece sem roupa de cima (por baixo dela sobraria só a alça).
  const bra = female && top === null;
  const { shoulderY, neck, waistY, wristY, elbowY, kneeY, hemY } = geometry;
  const { end: hand } = geometry.arm;
  const { end: foot } = geometry.leg;
  const cx = CENTER_X;

  // Contornos de cada peça e a versão deslocada para a luz (faixa de sombra à direita).
  const shapes = (points: readonly Point[], dx: number) => ({
    d: smoothClosedPath(points),
    lit: smoothClosedPath(shiftPoints(points, dx)),
  });
  const legL = shapes(geometry.leg.outline, -params.thigh * 0.5);
  const legR = shapes(geometry.leg.outline.map(mirror), -params.thigh * 0.5);
  const armL = shapes(geometry.arm.outline, -params.upperArm * 0.55);
  const armR = shapes(geometry.arm.outline.map(mirror), -params.upperArm * 0.55);
  const torso = shapes(geometry.torso, -params.chest * 0.24);
  // Sombra projetada do tronco (luz de cima à esquerda).
  const torsoShadow = smoothClosedPath(shiftPoints(geometry.torso, 1.4, 2.6));
  const hands = [
    { x: hand.cx, inward: 1 },
    { x: AVATAR_WIDTH - hand.cx, inward: -1 },
  ].map(({ x, inward }) => ({
    x,
    inward,
    d: palmPath(x, hand.cy, hand.rx, hand.ry),
    lit: palmPath(x - hand.rx * 0.45, hand.cy, hand.rx, hand.ry),
  }));

  const topColor = avatar.topColor;
  const bottomColor = avatar.bottomColor;
  const skinShade = shadowOf(skin);
  const skinLine = lineOf(skin);
  const topLine = lineOf(topColor);
  const bottomLine = lineOf(bottomColor);
  const underLine = lineOf(UNDERWEAR);
  const waistSide = params.waist + params.belly * 2.5;
  const neckHalf = neck.w / 2;
  const neckTop = shoulderY - 6; // borda de cima do tronco, junto do pescoço
  const strap = params.chest * 0.6;
  const tankPath = `M${cx - strap} 0 H${cx + strap} V${shoulderY - 2} Q${cx + strap + 1} ${shoulderY + 15} ${AVATAR_WIDTH} ${shoulderY + 17} V${AVATAR_HEIGHT} H0 V${shoulderY + 17} Q${cx - strap - 1} ${shoulderY + 15} ${cx - strap} ${shoulderY - 2} Z`;
  const neckPath = `M${neck.x} ${neck.y} H${neck.x + neck.w} L${neck.x + neck.w + 1.6} ${shoulderY + 2} H${neck.x - 1.6} Z`;
  const fold = {
    stroke: topLine,
    strokeWidth: 0.75,
    strokeLinecap: 'round' as const,
    fill: 'none',
  };

  // Roupa íntima de baixo: boxer reto na masculina, short esportivo cavado na feminina.
  const { underwearTop: uTop, underwearBottom: uBottom } = geometry;
  const underwearPath = female
    ? `M0 ${uTop} H${AVATAR_WIDTH} V${geometry.hipY + 7} L${cx + 3.5} ${uBottom} H${cx - 3.5} L0 ${geometry.hipY + 7} Z`
    : `M0 ${uTop} H${AVATAR_WIDTH} V${uBottom} H0 Z`;
  // Top esportivo numa forma só (cava nas axilas, alças até o trapézio e decote em U).
  const braSide = shoulderY + 16;
  const braTop = shoulderY + 7;
  const cup = params.chest * 0.62; // meia largura do decote
  const strapOut = cup + 2.6;
  const braPath = [
    `M0 ${geometry.braBottom} H${AVATAR_WIDTH} V${braSide}`,
    `Q${cx + strapOut + 3} ${braSide - 1} ${cx + strapOut} ${braTop - 2} L${cx + neckHalf + 3.2} 0`,
    `H${cx + neckHalf + 0.6} L${cx + cup} ${braTop} Q${cx} ${braTop + 15} ${cx - cup} ${braTop}`,
    `L${cx - neckHalf - 0.6} 0 H${cx - neckHalf - 3.2} L${cx - strapOut} ${braTop - 2}`,
    `Q${cx - strapOut - 3} ${braSide - 1} 0 ${braSide} Z`,
  ].join(' ');

  // Decote em U (abertura da gola) com meia largura `half` e profundidade `depth`.
  const scoop = (half: number, depth: number) =>
    `M${cx - half} ${neckTop} Q${cx} ${neckTop + depth * 2} ${cx + half} ${neckTop}`;
  const opening = (half: number, depth: number) =>
    `M${cx - neckHalf - 0.6} ${neckTop - 2.5} V${neckTop} H${cx - half} Q${cx} ${neckTop + depth * 2} ${cx + half} ${neckTop} H${cx + neckHalf + 0.6} V${neckTop - 2.5} Z`;
  const neckline =
    top?.neck === 'scoop'
      ? { half: params.chest * 0.4, depth: 7 }
      : { half: neckHalf + 2, depth: 4.4 };
  const collar = `M${cx - neckHalf - 3.8} ${neckTop} Q${cx} ${neckTop + 13} ${cx + neckHalf + 3.8} ${neckTop}`;
  const poloOpening = `M${cx - neckHalf - 0.6} ${neckTop - 2.5} V${neckTop} H${cx - 2.6} L${cx} ${shoulderY + 5} L${cx + 2.6} ${neckTop} H${cx + neckHalf + 0.6} V${neckTop - 2.5} Z`;

  const bottomEnd =
    bottom === null
      ? 0
      : bottom.length === 'long'
        ? AVATAR_HEIGHT
        : bottom.length === 'knee'
          ? geometry.shortsY
          : geometry.sportShortsY;
  // Saia: forma própria, do cós abrindo em A até acima do joelho.
  const skirtTop =
    (female ? waistSide * 0.38 + params.hip * 0.62 : waistSide * 0.6 + params.hip * 0.4) + 0.4;
  const skirtHem = Math.max(params.hip, waistSide) + 8;
  const skirtPath = (dx: number) => {
    const y0 = geometry.beltY;
    const y1 = geometry.skirtY;
    const x = (value: number) => round(cx + value + dx);
    return `M${x(-skirtTop)} ${y0} H${x(skirtTop)} C${x(params.hip + 2)} ${y0 + 8} ${x(skirtHem)} ${y1 - 14} ${x(skirtHem)} ${y1} Q${x(0)} ${y1 + 2.5} ${x(-skirtHem)} ${y1} C${x(-skirtHem)} ${y1 - 14} ${x(-params.hip - 2)} ${y0 + 8} ${x(-skirtTop)} ${y0} Z`;
  };

  const covers = top !== null && top.cover !== 'crop';
  // O que cobre o peito: a roupa de cima; sem ela, o top esportivo (feminina) ou a pele.
  const chestCover = top !== null ? topColor : bra ? UNDERWEAR : skin;
  const crewNeck = top !== null && top.neck === 'crew';

  return (
    <G>
      <Defs>
        <ClipPath id={`${id}sleeve`}>
          <Rect
            x={0}
            y={0}
            width={AVATAR_WIDTH}
            height={top?.sleeves === 'long' ? AVATAR_HEIGHT : geometry.shortSleeveY}
          />
        </ClipPath>
        <ClipPath id={`${id}tank`}>
          <Path d={tankPath} />
        </ClipPath>
        <ClipPath id={`${id}crop`}>
          <Rect x={0} y={0} width={AVATAR_WIDTH} height={geometry.cropBottom} />
        </ClipPath>
        <ClipPath id={`${id}torso`}>
          <Path d={torso.d} />
        </ClipPath>
        <ClipPath id={`${id}neck`}>
          <Path d={neckPath} />
        </ClipPath>
        <ClipPath id={`${id}belowArmpit`}>
          <Rect
            x={0}
            y={geometry.armpitY}
            width={AVATAR_WIDTH}
            height={AVATAR_HEIGHT - geometry.armpitY}
          />
        </ClipPath>
        <ClipPath id={`${id}arms`}>
          <Path d={armL.d} />
          <Path d={armR.d} />
        </ClipPath>
        <ClipPath id={`${id}legs`}>
          <Path d={legL.d} />
          <Path d={legR.d} />
        </ClipPath>
        <ClipPath id={`${id}under`}>
          <Path d={underwearPath} />
        </ClipPath>
        <ClipPath id={`${id}bra`}>
          <Path d={braPath} />
        </ClipPath>
        <ClipPath id={`${id}bottomArea`}>
          <Rect
            x={0}
            y={geometry.beltY}
            width={AVATAR_WIDTH}
            height={Math.max(0, bottomEnd - geometry.beltY)}
          />
        </ClipPath>
        <ClipPath id={`${id}skirt`}>
          <Path d={skirtPath(0)} />
        </ClipPath>
        <ClipPath id={`${id}hem`}>
          <Rect x={0} y={hemY - 8} width={AVATAR_WIDTH} height={40} />
        </ClipPath>
      </Defs>

      {/* Sombra no chão. */}
      <Ellipse
        cx={cx}
        cy={foot.cy + foot.ry + 0.4}
        rx={Math.max(22, params.hip + 12)}
        ry={3.6}
        fill={SHADOW_TONE}
        opacity={0.14}
      />

      {/* 1. Silhueta: todos os contornos, na cor da pele e depois na de cada roupa. */}
      {[legL.d, legR.d, ...hands.map((h) => h.d), armL.d, armR.d, neckPath, torso.d].map((d) => (
        <Outline key={d} d={d} color={skinLine} />
      ))}
      <G clipPath={ref('under')}>
        {[torso.d, legL.d, legR.d].map((d) => (
          <Outline key={d} d={d} color={underLine} />
        ))}
      </G>
      {bra ? (
        <G clipPath={ref('bra')}>
          <Outline d={torso.d} color={underLine} />
        </G>
      ) : null}
      {pants ? (
        <G clipPath={ref('bottomArea')}>
          {[torso.d, legL.d, legR.d].map((d) => (
            <Outline key={d} d={d} color={bottomLine} />
          ))}
        </G>
      ) : null}
      {top?.cover === 'full' ? <Outline d={torso.d} color={topLine} /> : null}
      {top !== null && top.cover !== 'full' ? (
        <G clipPath={ref('tank')}>
          <G clipPath={top.cover === 'crop' ? ref('crop') : undefined}>
            <Outline d={torso.d} color={topLine} />
          </G>
        </G>
      ) : null}
      {top !== null && top.sleeves !== 'none' ? (
        <G clipPath={ref('sleeve')}>
          <Outline d={armL.d} color={topLine} />
          <Outline d={armR.d} color={topLine} />
        </G>
      ) : null}

      {/* 2. Corpo em pele, 2 tons (braços e mãos vêm por último, na frente). */}
      <TwoTone clipId={`${id}legL`} {...legL} color={skin} shadow={skinShade} />
      <TwoTone clipId={`${id}legR`} {...legR} color={skin} shadow={skinShade} />
      <Path d={neckPath} fill={skin} />
      <G clipPath={ref('neck')}>
        <Ellipse cx={cx + 0.8} cy={chinY + 1.5} rx={neckHalf + 3} ry={5} fill={skinShade} />
      </G>
      <TwoTone clipId={`${id}torsoSkin`} {...torso} color={skin} shadow={skinShade} />

      {/* 3. Roupa íntima da base. */}
      <G clipPath={ref('under')}>
        <TwoTone clipId={`${id}uwT`} {...torso} color={UNDERWEAR} />
        <TwoTone clipId={`${id}uwL`} {...legL} color={UNDERWEAR} />
        <TwoTone clipId={`${id}uwR`} {...legR} color={UNDERWEAR} />
      </G>
      <G clipPath={ref('torso')}>
        <Rect x={0} y={uTop} width={AVATAR_WIDTH} height={2.6} fill={shade(UNDERWEAR, 1.4)} />
      </G>
      {[ref('torso'), ref('legs')].map((clip) => (
        <G key={clip} clipPath={clip}>
          <Path d={underwearPath} fill="none" stroke={underLine} strokeWidth={LINE * 1.6} />
        </G>
      ))}
      {bra ? (
        <>
          <G clipPath={ref('bra')}>
            <TwoTone clipId={`${id}braT`} {...torso} color={UNDERWEAR} />
          </G>
          <G clipPath={ref('torso')}>
            <Rect
              x={0}
              y={geometry.braBottom - 2.6}
              width={AVATAR_WIDTH}
              height={2.6}
              fill={shade(UNDERWEAR, 1.4)}
            />
            <Path d={braPath} fill="none" stroke={underLine} strokeWidth={LINE * 1.4} />
          </G>
        </>
      ) : null}

      {/* 4. Roupa de baixo. */}
      {pants ? (
        <Pants
          style={bottom}
          id={id}
          ref_={ref}
          torso={torso}
          legL={legL}
          legR={legR}
          geometry={geometry}
          params={params}
          color={bottomColor}
          footX={foot.cx}
          kneeY={kneeY}
        />
      ) : null}
      {skirt ? (
        <>
          <TwoTone
            clipId={`${id}skirtT`}
            d={skirtPath(0)}
            lit={skirtPath(-skirtHem * 0.45)}
            color={bottomColor}
          />
          <G clipPath={ref('skirt')}>
            <Rect
              x={0}
              y={geometry.beltY}
              width={AVATAR_WIDTH}
              height={bottom.band}
              fill={shade(bottomColor, 0.8)}
            />
            {[-0.45, 0.1, 0.6].map((t) => (
              <Path
                key={t}
                d={`M${cx + t * skirtTop} ${geometry.beltY + 9} Q${cx + t * skirtHem * 1.05} ${geometry.skirtY - 10} ${cx + t * skirtHem * 1.1} ${geometry.skirtY}`}
                stroke={bottomLine}
                strokeWidth={0.7}
                fill="none"
                opacity={0.35}
              />
            ))}
          </G>
          <Path
            d={skirtPath(0)}
            fill="none"
            stroke={bottomLine}
            strokeWidth={LINE * 1.3}
            strokeLinejoin="round"
          />
        </>
      ) : null}
      {covers && !skirt ? (
        <G clipPath={ref('legs')}>
          <Path d={torsoShadow} fill={SHADOW_TONE} opacity={0.2} />
        </G>
      ) : null}

      {[
        { x: foot.cx, turn: FOOT_TURN },
        { x: AVATAR_WIDTH - foot.cx, turn: -FOOT_TURN },
      ].map(({ x, turn }) => (
        <G key={x} transform={rotateAbout(turn, x, foot.cy - foot.ry)}>
          <Sneaker cx={x} cy={foot.cy} rx={foot.rx} ry={foot.ry} />
        </G>
      ))}

      {/* 5. Roupa de cima: tronco e barra (as mangas vêm com os braços). */}
      {top?.cover === 'full' ? <TwoTone clipId={`${id}topT`} {...torso} color={topColor} /> : null}
      {top !== null && top.cover !== 'full' ? (
        <G clipPath={ref('tank')}>
          <G clipPath={top.cover === 'crop' ? ref('crop') : undefined}>
            <TwoTone clipId={`${id}tankT`} {...torso} color={topColor} />
            {top.cover === 'crop' ? (
              <G clipPath={ref('torso')}>
                <Rect
                  x={0}
                  y={geometry.cropBottom - 2.8}
                  width={AVATAR_WIDTH}
                  height={2.8}
                  fill={shade(topColor, 0.82)}
                />
                <Line
                  x1={0}
                  y1={geometry.cropBottom}
                  x2={AVATAR_WIDTH}
                  y2={geometry.cropBottom}
                  stroke={topLine}
                  strokeWidth={LINE * 1.4}
                />
              </G>
            ) : null}
          </G>
        </G>
      ) : null}
      {covers ? (
        <G clipPath={ref('hem')}>
          <Path d={torso.d} fill="none" stroke={topLine} strokeWidth={LINE} />
        </G>
      ) : null}

      <G clipPath={ref('torso')}>
        {top !== null && top.cover !== 'full' ? (
          <G clipPath={top.cover === 'crop' ? ref('crop') : undefined}>
            <Path d={tankPath} fill="none" stroke={topLine} strokeWidth={LINE} />
          </G>
        ) : null}

        {top?.neck === 'open' ? (
          <>
            {/* Camisa por baixo da jaqueta aberta, gola e botões. */}
            <Path
              d={`M${cx - 7} ${neckTop - 1} H${cx + 7} L${cx + 5} ${hemY + 6} H${cx - 5} Z`}
              fill={SHIRT}
              stroke={lineOf(SHIRT)}
              strokeWidth={LINE * 0.8}
            />
            <Path
              d={`M${cx + 5.4} ${shoulderY} L${cx + 4.2} ${hemY + 6}`}
              stroke={shadowOf(SHIRT)}
              strokeWidth={2}
            />
            <Path d={`${scoop(neckHalf + 1.6, 3.6)} Z`} fill={skin} />
            {[-1, 1].map((s) => (
              <Path
                key={s}
                d={`M${cx + s * 5.6} ${neckTop - 0.5} L${cx + s * 1} ${shoulderY + 1} L${cx + s * 6.6} ${shoulderY + 0.5} Z`}
                fill={SHIRT}
                stroke={lineOf(SHIRT)}
                strokeWidth={LINE * 0.7}
                strokeLinejoin="round"
              />
            ))}
            {[14, 26].map((dy) => (
              <Circle key={dy} cx={cx} cy={shoulderY + dy} r={0.9} fill={shade(SHIRT, 0.72)} />
            ))}
            {[-1, 1].map((s) => (
              <Path
                key={s}
                d={`M${cx + s * 7} ${neckTop - 0.5} L${cx + s * 13} ${shoulderY + 3} L${cx + s * 9.5} ${shoulderY + 7} L${cx + s * 5.6} ${shoulderY + 30} L${cx + s * 6.8} ${shoulderY + 4} Z`}
                fill={s < 0 ? shade(topColor, 1.2) : topColor}
                stroke={topLine}
                strokeWidth={LINE * 0.8}
                strokeLinejoin="round"
              />
            ))}
            {[-1, 1].map((s) => (
              <Path
                key={s}
                d={`M${cx + s * 7.5} ${shoulderY + 32} L${cx + s * 6.4} ${hemY + 5}`}
                stroke={topLine}
                strokeWidth={LINE}
              />
            ))}
          </>
        ) : null}

        {crewNeck || top?.neck === 'hood' ? (
          <>
            {/* Gola canelada em U, alinhada com o pescoço. */}
            <Path d={`${collar} Z`} fill={shade(topColor, 0.84)} />
            <Path d={collar} fill="none" stroke={topLine} strokeWidth={LINE * 0.8} />
            {/* Dobras de tecido na cintura (e nas axilas, só na silhueta masculina: no busto pareceriam
                linhas de peitoral). */}
            {[-1, 1].map((s) => (
              <G key={s}>
                {female ? null : (
                  <Path
                    d={`M${cx + s * (params.chest - 0.5)} ${shoulderY + 14} Q${cx + s * params.chest * 0.82} ${shoulderY + 18} ${cx + s * params.chest * 0.66} ${shoulderY + 19.5}`}
                    {...fold}
                    opacity={0.35}
                  />
                )}
                <Path
                  d={`M${cx + s * (waistSide - 0.6)} ${waistY + 3} Q${cx + s * waistSide * 0.82} ${waistY + 6} ${cx + s * waistSide * 0.62} ${waistY + 5}`}
                  {...fold}
                  opacity={0.3}
                />
              </G>
            ))}
          </>
        ) : null}

        {top?.neck === 'hood' ? (
          <>
            {/* Cordões, bolso canguru e barra canelada. */}
            {[-1, 1].map((s) => (
              <G key={s}>
                <Line
                  x1={cx + s * 3}
                  y1={neckTop + 4}
                  x2={cx + s * 3.6}
                  y2={shoulderY + 15}
                  stroke={SHIRT}
                  strokeWidth={1.1}
                  strokeLinecap="round"
                />
                <Rect
                  x={cx + s * 3.6 - 0.8}
                  y={shoulderY + 14.5}
                  width={1.6}
                  height={2.6}
                  rx={0.6}
                  fill={shade(SHIRT, 0.75)}
                />
              </G>
            ))}
            <Path
              d={`M${cx - params.waist * 0.6} ${hemY - 3} L${cx - params.waist * 0.48} ${waistY - 2} H${cx + params.waist * 0.48} L${cx + params.waist * 0.6} ${hemY - 3} Z`}
              fill={shade(topColor, 0.92)}
              stroke={topLine}
              strokeWidth={LINE * 0.8}
              strokeLinejoin="round"
            />
            <Rect
              x={0}
              y={hemY - 1}
              width={AVATAR_WIDTH}
              height={10}
              fill={shade(topColor, 0.86)}
              stroke={topLine}
              strokeWidth={LINE * 0.6}
            />
          </>
        ) : null}
        {top !== null && (top.neck === 'crew' || top.neck === 'polo' || top.cover === 'tank') ? (
          <Path
            d={`M${cx - params.hip - 3} ${hemY + 0.5} Q${cx} ${hemY + 3.5} ${cx + params.hip + 3} ${hemY + 0.5}`}
            stroke={shade(topColor, 0.74)}
            strokeWidth={0.7}
            strokeDasharray="1.4 1"
            fill="none"
            opacity={0.7}
          />
        ) : null}

        <Definition
          params={params}
          geometry={geometry}
          chest={chestCover}
          belly={covers ? topColor : skin}
          fabric={covers}
        />
        <Bust params={params} geometry={geometry} base={chestCover} />
        <Belly params={params} geometry={geometry} base={covers ? topColor : skin} />
      </G>

      {/* Abertura do decote fora do recorte do tronco: sobe um pouco por dentro do pescoço e
          cobre a emenda da borda de cima do tronco, que deixava uma linha cortando o pescoço. */}
      {crewNeck || top?.neck === 'hood' || top?.neck === 'scoop' ? (
        <>
          <Path d={opening(neckline.half, neckline.depth)} fill={skin} />
          <Path
            d={scoop(neckline.half, neckline.depth)}
            fill="none"
            stroke={topLine}
            strokeWidth={LINE * 0.8}
          />
        </>
      ) : null}
      {top?.neck === 'polo' ? (
        <>
          {/* Polo: abertura em V, gola de duas pontas e a carcela com botões. */}
          <Path d={poloOpening} fill={skin} />
          <Line
            x1={cx}
            y1={shoulderY + 5}
            x2={cx}
            y2={shoulderY + 15}
            stroke={topLine}
            strokeWidth={LINE * 0.8}
          />
          {[8.5, 12.5].map((dy) => (
            <Circle
              key={dy}
              cx={cx + 0.9}
              cy={shoulderY + dy}
              r={0.75}
              fill={shade(topColor, 0.6)}
            />
          ))}
          {[-1, 1].map((s) => (
            <Path
              key={s}
              d={`M${cx + s * (neckHalf + 0.8)} ${neckTop - 1.8} L${cx + s * (neckHalf + 5.2)} ${neckTop + 5.5} L${cx + s * 0.6} ${shoulderY + 5} Z`}
              fill={shade(topColor, 1.12)}
              stroke={topLine}
              strokeWidth={LINE * 0.8}
              strokeLinejoin="round"
            />
          ))}
        </>
      ) : null}

      {beforeArms}

      {/* 6. Braços e mãos na frente do tronco: de frente, o braço cobre o flanco (nos corpos cheios,
          a lateral da barriga) em vez de desviar dele. O contorno de dentro só aparece da axila
          para baixo; acima dela o braço se funde com o ombro. */}
      <G clipPath={ref('belowArmpit')}>
        <Outline d={armL.d} color={skinLine} />
        <Outline d={armR.d} color={skinLine} />
        {top !== null && top.sleeves !== 'none' ? (
          <G clipPath={ref('sleeve')}>
            <Outline d={armL.d} color={topLine} />
            <Outline d={armR.d} color={topLine} />
          </G>
        ) : null}
      </G>
      {hands.map((h) => (
        <Outline key={h.x} d={h.d} color={skinLine} />
      ))}
      {hands.map((h) => (
        <G key={h.x}>
          <TwoTone
            clipId={`${id}hand${h.inward > 0 ? 'L' : 'R'}`}
            d={h.d}
            lit={h.lit}
            color={skin}
            shadow={skinShade}
          />
          <Ellipse
            cx={h.x + h.inward * hand.rx * 0.72}
            cy={hand.cy + hand.ry * 0.05}
            rx={hand.rx * 0.3}
            ry={hand.ry * 0.5}
            fill={h.inward > 0 ? skinShade : skin}
            stroke={skinLine}
            strokeWidth={LINE * 0.8}
          />
        </G>
      ))}
      <TwoTone clipId={`${id}armL`} {...armL} color={skin} shadow={skinShade} />
      <TwoTone clipId={`${id}armR`} {...armR} color={skin} shadow={skinShade} />
      {top !== null && top.sleeves !== 'none' ? (
        <>
          <G clipPath={ref('sleeve')}>
            <TwoTone clipId={`${id}sleeveL`} {...armL} color={topColor} />
            <TwoTone clipId={`${id}sleeveR`} {...armR} color={topColor} />
          </G>
          <G clipPath={ref('arms')}>
            {top.sleeves === 'long' ? (
              <>
                <Rect
                  x={0}
                  y={wristY - 3.4}
                  width={AVATAR_WIDTH}
                  height={3.4}
                  fill={shade(topColor, 0.84)}
                />
                <Line
                  x1={0}
                  y1={wristY - 3.4}
                  x2={AVATAR_WIDTH}
                  y2={wristY - 3.4}
                  stroke={topLine}
                  strokeWidth={0.6}
                  opacity={0.6}
                />
                {[geometry.elbowX, AVATAR_WIDTH - geometry.elbowX].map((ax) => (
                  <Path
                    key={ax}
                    d={`M${ax - 2.4} ${elbowY - 2} Q${ax} ${elbowY} ${ax + 2.2} ${elbowY - 2.6}`}
                    {...fold}
                    opacity={0.5}
                  />
                ))}
              </>
            ) : (
              <>
                <Rect
                  x={0}
                  y={geometry.shortSleeveY}
                  width={AVATAR_WIDTH}
                  height={2.2}
                  fill={SHADOW_TONE}
                  opacity={0.2}
                />
                <Rect
                  x={0}
                  y={geometry.shortSleeveY - 2.2}
                  width={AVATAR_WIDTH}
                  height={2.2}
                  fill={shade(topColor, 0.84)}
                />
              </>
            )}
          </G>
        </>
      ) : null}
    </G>
  );
}

/** Calça, legging, bermuda ou short: preenche tronco e pernas até o comprimento da peça. */
function Pants({
  style,
  id,
  ref_: ref,
  torso,
  legL,
  legR,
  geometry,
  params,
  color,
  footX,
  kneeY,
}: {
  readonly style: BottomStyle;
  readonly id: string;
  readonly ref_: Ref;
  readonly torso: { readonly d: string; readonly lit: string };
  readonly legL: { readonly d: string; readonly lit: string };
  readonly legR: { readonly d: string; readonly lit: string };
  readonly geometry: BodyGeometry;
  readonly params: BodyParams;
  readonly color: string;
  readonly footX: number;
  readonly kneeY: number;
}) {
  const cx = CENTER_X;
  const line = lineOf(color);
  const { beltY, hipY } = geometry;
  const pocket = params.hip * 0.86;
  return (
    <G clipPath={ref('bottomArea')}>
      <TwoTone clipId={`${id}btT`} {...torso} color={color} />
      <TwoTone clipId={`${id}btL`} {...legL} color={color} />
      <TwoTone clipId={`${id}btR`} {...legR} color={color} />
      <G clipPath={ref('torso')}>
        <Rect x={0} y={beltY} width={AVATAR_WIDTH} height={style.band} fill={shade(color, 0.8)} />
        {style.fly ? (
          <Path
            d={`M${cx + 1.4} ${beltY + style.band} V${hipY + 3} Q${cx + 1.4} ${hipY + 7} ${cx - 2} ${hipY + 7}`}
            stroke={line}
            strokeWidth={0.7}
            fill="none"
            opacity={0.6}
          />
        ) : null}
        {style.pockets
          ? [-1, 1].map((s) => (
              <Path
                key={s}
                d={`M${cx + s * pocket} ${beltY + style.band} Q${cx + s * pocket * 0.8} ${beltY + 8} ${cx + s * pocket * 0.55} ${beltY + style.band}`}
                stroke={line}
                strokeWidth={0.7}
                fill="none"
                opacity={0.55}
              />
            ))
          : null}
        {style.drawstring
          ? [-1, 1].map((s) => (
              <Line
                key={s}
                x1={cx + s * 1.6}
                y1={beltY + style.band - 0.6}
                x2={cx + s * 2.4}
                y2={beltY + style.band + 4.5}
                stroke={WHITE}
                strokeWidth={0.9}
                strokeLinecap="round"
                opacity={0.85}
              />
            ))
          : null}
      </G>
      <G clipPath={ref('legs')}>
        {style.folds
          ? [footX + 1, AVATAR_WIDTH - footX - 1].map((lx) => (
              <Path
                key={lx}
                d={`M${lx - 3} ${kneeY - 1} Q${lx} ${kneeY + 1.2} ${lx + 2.8} ${kneeY - 1.6}`}
                stroke={line}
                strokeWidth={0.7}
                strokeLinecap="round"
                fill="none"
                opacity={0.4}
              />
            ))
          : null}
        {style.cuffs ? (
          <Rect
            x={0}
            y={geometry.ankleY - 7}
            width={AVATAR_WIDTH}
            height={7}
            fill={shade(color, 0.84)}
          />
        ) : null}
        {style.length === 'knee' || style.length === 'short' ? (
          <Rect
            x={0}
            y={(style.length === 'knee' ? geometry.shortsY : geometry.sportShortsY) - 2.4}
            width={AVATAR_WIDTH}
            height={2.4}
            fill={shade(color, 0.78)}
          />
        ) : null}
      </G>
    </G>
  );
}

/** Tênis visto de frente: cabedal em 2 tons, cadarço, brilho na biqueira e solado claro. */
function Sneaker({
  cx,
  cy,
  rx,
  ry,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}) {
  const top = cy - ry - 0.6;
  const bottom = cy + ry;
  const upper = `M${cx - rx * 0.5} ${top} C${cx - rx * 0.98} ${top} ${cx - rx * 1.08} ${cy + 0.5} ${cx - rx * 1.04} ${bottom - 2.2} H${cx + rx * 1.04} C${cx + rx * 1.08} ${cy + 0.5} ${cx + rx * 0.98} ${top} ${cx + rx * 0.5} ${top} Z`;
  return (
    <G>
      <Path d={upper} fill={SHOE} stroke={lineOf(SHOE)} strokeWidth={LINE} />
      <Path
        d={`M${cx + rx * 0.55} ${top + 1} C${cx + rx * 0.95} ${top + 1.5} ${cx + rx} ${cy + 1} ${cx + rx * 0.96} ${bottom - 2.4} H${cx + rx * 0.35} Z`}
        fill={shadowOf(SHOE, 0.35)}
      />
      {[0, 1].map((i) => (
        <Line
          key={i}
          x1={cx - rx * 0.34}
          y1={top + 1.9 + i * 1.8}
          x2={cx + rx * 0.34}
          y2={top + 1.9 + i * 1.8}
          stroke={LACE}
          strokeWidth={0.8}
          strokeLinecap="round"
        />
      ))}
      <Ellipse
        cx={cx - rx * 0.42}
        cy={cy + 1.6}
        rx={rx * 0.26}
        ry={0.8}
        fill={WHITE}
        opacity={0.22}
      />
      <Rect
        x={cx - rx * 1.1}
        y={bottom - 3.2}
        width={rx * 2.2}
        height={3.6}
        rx={1.8}
        fill={SOLE}
        stroke={lineOf(SOLE)}
        strokeWidth={LINE * 0.8}
      />
    </G>
  );
}

/**
 * Definição muscular sutil e limpa, que aparece com a Força, em traços suaves do tom de sombra:
 * - silhueta masculina: a curva sob cada peitoral, as bordas laterais do abdômen e, no topo, os
 *   oblíquos (sem traços horizontais: nada de "+" no meio da barriga);
 * - feminina: só uma linha central curta e os oblíquos, bem leves.
 * Sobre a roupa fica ainda mais discreta.
 */
function Definition({
  params,
  geometry,
  chest,
  belly,
  fabric,
}: {
  readonly params: BodyParams;
  readonly geometry: BodyGeometry;
  /** Cor do que cobre o peito e a barriga (pele, top ou roupa). */
  readonly chest: string;
  readonly belly: string;
  readonly fabric: boolean;
}) {
  const level = params.definition;
  if (level <= 0) return null;
  const { chestY, waistY } = geometry;
  const cx = CENTER_X;
  const female = params.bust > 0;
  const opacity = (0.2 + level * 0.35) * (fabric ? 0.55 : 1);
  const line = (color: string) => ({
    stroke: shadowOf(color, 0.55),
    strokeWidth: 0.9,
    strokeLinecap: 'round' as const,
    fill: 'none',
  });
  const half = params.chest * 0.7;
  const absTop = female ? geometry.braBottom + 3 : chestY + 7;
  const absSide = params.waist * 0.42;
  return (
    <G>
      {female
        ? null
        : [-1, 1].map((s) => (
            <Path
              key={s}
              d={`M${cx + s * half} ${chestY - 1.5} Q${cx + s * half * 0.42} ${chestY + 4.5} ${cx + s * 1.6} ${chestY + 1.2}`}
              {...line(chest)}
              opacity={opacity}
            />
          ))}
      {level > 0.4 ? (
        <Line
          x1={cx}
          y1={absTop}
          x2={cx}
          y2={female ? waistY + 1 : waistY - 4}
          {...line(belly)}
          opacity={opacity * (female ? 0.45 : 0.4)}
        />
      ) : null}
      {level > 0.4 && !female
        ? [-1, 1].map((s) => (
            <Path
              key={s}
              d={`M${cx + s * (absSide - 0.6)} ${absTop + 1} Q${cx + s * (absSide + 0.8)} ${(absTop + waistY) / 2} ${cx + s * (absSide - 1.2)} ${waistY + 2}`}
              {...line(belly)}
              opacity={opacity * 0.6}
            />
          ))
        : null}
      {level > (female ? 0.6 : 0.7)
        ? [-1, 1].map((s) => (
            <Path
              key={s}
              d={`M${cx + s * (params.waist - 2)} ${waistY - 12} Q${cx + s * (params.waist - 2.6)} ${waistY - 2} ${cx + s * params.waist * 0.55} ${waistY + 8}`}
              {...line(belly)}
              opacity={opacity * (female ? 0.45 : 0.7)}
            />
          ))
        : null}
    </G>
  );
}

/** Barriga dos corpos mais cheios: uma curva de sombra suave por baixo, caindo sobre o cós. */
function Belly({
  params,
  geometry,
  base,
}: {
  readonly params: BodyParams;
  readonly geometry: BodyGeometry;
  readonly base: string;
}) {
  if (params.belly < 0.3) return null;
  const cx = CENTER_X;
  const side = (params.waist + params.belly * 2.5) * 0.72;
  const y = geometry.waistY + 4;
  const low = geometry.underwearTop + 1 + params.belly * 1.5;
  return (
    <Path
      d={`M${cx - side} ${y} Q${cx - side * 0.5} ${low} ${cx} ${low} Q${cx + side * 0.5} ${low} ${cx + side} ${y}`}
      stroke={shadowOf(base, 0.55)}
      strokeWidth={0.9}
      strokeLinecap="round"
      fill="none"
      opacity={0.2 + params.belly * 0.3}
    />
  );
}

/**
 * Contorno natural do busto (silhueta feminina): cada seio com a curva arredondada embaixo e
 * subindo pela lateral (meia-lua de sombra), e um leve vão no meio.
 */
function Bust({
  params,
  geometry,
  base,
}: {
  readonly params: BodyParams;
  readonly geometry: BodyGeometry;
  readonly base: string;
}) {
  const b = params.bust;
  if (b <= 0) return null;
  const cx = CENTER_X;
  const { chestY } = geometry;
  const w = params.chest * 0.9;
  const dark = shadowOf(base, 0.5);
  const low = chestY + b * 0.8;
  return (
    <G>
      {[-1, 1].map((s) => {
        const inner = cx + s * 1.4;
        const outer = cx + s * w;
        const mid = cx + s * (w * 0.55 + 0.6);
        return (
          <Path
            key={s}
            d={`M${inner} ${chestY - 1.5} Q${mid} ${low + 2.6} ${outer} ${chestY - 2} Q${outer + s * 0.6} ${chestY - 6} ${outer - s * 0.4} ${chestY - 9} Q${outer - s * 0.6} ${chestY - 5} ${outer - s * 1.2} ${chestY - 2.6} Q${mid} ${low - 0.6} ${inner} ${chestY - 1.5} Z`}
            fill={dark}
            opacity={0.55}
          />
        );
      })}
      <Line
        x1={cx}
        y1={chestY - 2}
        x2={cx}
        y2={chestY + b * 0.3}
        stroke={dark}
        strokeWidth={0.8}
        strokeLinecap="round"
        opacity={0.45}
      />
    </G>
  );
}
