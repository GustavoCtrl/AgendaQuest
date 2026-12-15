import type { Ref as ReactRef } from 'react';
import { useId, useMemo } from 'react';
import Svg, { G } from 'react-native-svg';

import { DEFAULT_AVATAR } from '@/core/gamification/avatarCatalog';
import { attributeTier, bodyParams } from '@/core/gamification/avatarBody';
import { characterPosture, EXPRESSIONS } from '@/core/gamification/avatarExpression';
import type { FaceBox } from '@/core/gamification/avatarGeometry';
import {
  AVATAR_HEIGHT,
  AVATAR_WIDTH,
  bodyGeometry,
  CENTER_X,
  faceBox,
  HEAD_SCALE,
  PORTRAIT_VIEWBOX,
} from '@/core/gamification/avatarGeometry';
import type { CharacterConditionId } from '@/core/gamification/characterCondition';
import type { AttributeXp, AvatarConfig } from '@/core/gamification/types';

import {
  Belt,
  CapeBack,
  CapeCollar,
  GroundRing,
  IntellectAura,
  IntellectHalo,
  Medal,
  SleepMarks,
} from './AvatarAttributes';
import { AvatarBodyArt } from './AvatarBodyArt';
import { HairBack } from './AvatarHair';
import { AvatarHead } from './AvatarHead';
import type { Ref } from './avatarStyle';
import { round } from './avatarStyle';

/*
 * Estilo: vetor editorial com cel-shading limpo. Cada peça tem 2 tons chapados: a cor base e uma
 * faixa de sombra sólida do lado oposto à luz (que vem de cima à esquerda). Contornos finos no tom
 * mais escuro da própria peça.
 *
 * Camadas, de trás para a frente: a aura do Intelecto, o anel de base e a capa da Disciplina, o
 * halo e o cabelo de trás, o corpo com as roupas (AvatarBodyArt, com o cinto antes dos braços), a
 * gola da capa e a medalha, a cabeça (AvatarHead) e o "z z" de quem descansa. Peças dos atributos:
 * AvatarAttributes.
 */

const NO_XP: AttributeXp = { strength: 0, intellect: 0, discipline: 0 };

/**
 * A cabeça é reduzida (proporção de ilustração estilizada, ~5 cabeças) e inclinada em volta do
 * queixo, que fica no lugar.
 */
function headMatrix(face: FaceBox, tilt: number): string {
  const angle = (tilt * Math.PI) / 180;
  const a = HEAD_SCALE * Math.cos(angle);
  const b = HEAD_SCALE * Math.sin(angle);
  const chin = face.cy + face.ry;
  const exact = (value: number) => Math.round(value * 10_000) / 10_000;
  return `matrix(${exact(a)} ${exact(b)} ${exact(-b)} ${exact(a)} ${round(CENTER_X * (1 - a) + chin * b)} ${round(chin * (1 - a) - CENTER_X * b)})`;
}

/**
 * O personagem (spec 5.2, Passo 14): corpo inteiro em SVG, calculado por medidas a partir do
 * tipo de corpo, da silhueta, do biotipo e da Força. `portrait` mostra o mesmo desenho recortado
 * no rosto e nos ombros (barra da Agenda). `config` null = ainda não personalizado: desenha o
 * padrão. `condition` é o estado (Passo 14d): expressão, postura e desgaste do equipamento; sem ele,
 * Tranquilo (o do Editor). `size` é a altura. `svgRef` dá acesso ao <Svg> (assar o PNG:
 * avatarBake.ts).
 */
export function CharacterAvatar({
  config,
  xp = NO_XP,
  condition = 'calm',
  size,
  variant = 'full',
  svgRef,
}: {
  readonly config: AvatarConfig | null;
  readonly xp?: AttributeXp;
  readonly condition?: CharacterConditionId;
  readonly size: number;
  readonly variant?: 'full' | 'portrait';
  readonly svgRef?: ReactRef<Svg>;
}) {
  const avatar = config ?? DEFAULT_AVATAR;
  const params = useMemo(
    () =>
      bodyParams(avatar.bodyType, avatar.silhouette, xp.strength, {
        frame: avatar.frame,
        posture: characterPosture(condition, xp.discipline),
      }),
    [avatar.bodyType, avatar.silhouette, avatar.frame, xp.strength, xp.discipline, condition],
  );
  const intellect = attributeTier(xp.intellect);
  const discipline = attributeTier(xp.discipline);
  const geometry = useMemo(() => bodyGeometry(params), [params]);
  // Ids de recorte únicos por desenho: vários avatares podem estar na mesma tela.
  const id = useId().replace(/[^A-Za-z0-9]/g, '');
  const ref: Ref = (name) => `url(#${id}${name})`;
  const face = faceBox(avatar.parts.face, geometry.headDrop);
  const expression = EXPRESSIONS[condition];
  const { worn } = expression;
  const head = headMatrix(face, expression.headTilt);
  const portrait = variant === 'portrait';
  const { x, y, size: box } = PORTRAIT_VIEWBOX;

  return (
    <Svg
      ref={svgRef}
      width={portrait ? size : size / 2}
      height={size}
      viewBox={portrait ? `${x} ${y} ${box} ${box}` : `0 0 ${AVATAR_WIDTH} ${AVATAR_HEIGHT}`}
      accessibilityRole="image"
      accessibilityLabel="Avatar do personagem"
    >
      <IntellectAura tier={intellect} worn={worn} />
      {discipline >= 4 ? <GroundRing params={params} geometry={geometry} worn={worn} /> : null}
      {discipline >= 3 ? (
        <CapeBack params={params} geometry={geometry} id={id} worn={worn} />
      ) : null}
      {/* Cabelo de trás antes do corpo: o pescoço e os ombros ficam na frente dele. */}
      <G transform={head}>
        <IntellectHalo tier={intellect} face={face} worn={worn} />
        <HairBack kind={avatar.parts.hair} face={face} hair={avatar.hairColor} />
      </G>
      <AvatarBodyArt
        avatar={avatar}
        params={params}
        geometry={geometry}
        chinY={face.cy + face.ry}
        id={id}
        ref_={ref}
        beforeArms={discipline >= 1 ? <Belt geometry={geometry} ref_={ref} worn={worn} /> : null}
      />
      {discipline >= 3 ? <CapeCollar params={params} geometry={geometry} worn={worn} /> : null}
      {discipline >= 2 ? <Medal geometry={geometry} id={id} worn={worn} /> : null}
      <AvatarHead
        avatar={avatar}
        face={face}
        expression={expression}
        id={id}
        ref_={ref}
        transform={head}
      />
      {expression.sleeping ? <SleepMarks /> : null}
    </Svg>
  );
}
