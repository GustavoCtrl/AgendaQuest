import type { Ref as ReactRef } from 'react';
import { useId, useMemo } from 'react';
import Svg, { G } from 'react-native-svg';

import { DEFAULT_AVATAR } from '@/core/gamification/avatarCatalog';
import { attributeTier, bodyParams, disciplinePosture } from '@/core/gamification/avatarBody';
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
import type { AttributeXp, AvatarConfig } from '@/core/gamification/types';

import {
  Belt,
  CapeBack,
  CapeCollar,
  GroundRing,
  IntellectAura,
  IntellectHalo,
  Medal,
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
 * gola da capa e a medalha, e a cabeça (AvatarHead). Peças dos atributos: AvatarAttributes.
 */

const NO_XP: AttributeXp = { strength: 0, intellect: 0, discipline: 0 };

/** A cabeça é reduzida a partir do queixo (proporção de ilustração estilizada, ~5 cabeças). */
function headMatrix(face: FaceBox): string {
  const s = HEAD_SCALE;
  const chin = face.cy + face.ry;
  return `matrix(${s} 0 0 ${s} ${round(CENTER_X * (1 - s))} ${round(chin * (1 - s))})`;
}

/**
 * O personagem (spec 5.2, Passo 14): corpo inteiro em SVG, calculado por medidas a partir do
 * tipo de corpo, da silhueta, do biotipo e da Força. `portrait` mostra o mesmo desenho recortado
 * no rosto e nos ombros (barra da Agenda). `config` null = ainda não personalizado: desenha o
 * padrão. `size` é a altura. `svgRef` dá acesso ao <Svg> (assar o PNG: avatarBake.ts).
 */
export function CharacterAvatar({
  config,
  xp = NO_XP,
  size,
  variant = 'full',
  svgRef,
}: {
  readonly config: AvatarConfig | null;
  readonly xp?: AttributeXp;
  readonly size: number;
  readonly variant?: 'full' | 'portrait';
  readonly svgRef?: ReactRef<Svg>;
}) {
  const avatar = config ?? DEFAULT_AVATAR;
  const params = useMemo(
    () =>
      bodyParams(avatar.bodyType, avatar.silhouette, xp.strength, {
        frame: avatar.frame,
        posture: disciplinePosture(xp.discipline),
      }),
    [avatar.bodyType, avatar.silhouette, avatar.frame, xp.strength, xp.discipline],
  );
  const intellect = attributeTier(xp.intellect);
  const discipline = attributeTier(xp.discipline);
  const geometry = useMemo(() => bodyGeometry(params), [params]);
  // Ids de recorte únicos por desenho: vários avatares podem estar na mesma tela.
  const id = useId().replace(/[^A-Za-z0-9]/g, '');
  const ref: Ref = (name) => `url(#${id}${name})`;
  const face = faceBox(avatar.parts.face, geometry.headDrop);
  const head = headMatrix(face);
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
      <IntellectAura tier={intellect} />
      {discipline >= 4 ? <GroundRing params={params} geometry={geometry} /> : null}
      {discipline >= 3 ? <CapeBack params={params} geometry={geometry} id={id} /> : null}
      {/* Cabelo de trás antes do corpo: o pescoço e os ombros ficam na frente dele. */}
      <G transform={head}>
        <IntellectHalo tier={intellect} face={face} />
        <HairBack kind={avatar.parts.hair} face={face} hair={avatar.hairColor} />
      </G>
      <AvatarBodyArt
        avatar={avatar}
        params={params}
        geometry={geometry}
        chinY={face.cy + face.ry}
        id={id}
        ref_={ref}
        beforeArms={discipline >= 1 ? <Belt geometry={geometry} ref_={ref} /> : null}
      />
      {discipline >= 3 ? <CapeCollar params={params} geometry={geometry} /> : null}
      {discipline >= 2 ? <Medal geometry={geometry} id={id} /> : null}
      <AvatarHead avatar={avatar} face={face} id={id} ref_={ref} transform={head} />
    </Svg>
  );
}
