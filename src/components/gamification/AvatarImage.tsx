import { useEffect, useMemo, useState } from 'react';
import { Image, PixelRatio } from 'react-native';

import { avatarBakeJob } from '@/core/gamification/avatarBake';
import { bakedAvatarUris } from '@/core/gamification/avatarImageFiles';
import type { CharacterConditionId } from '@/core/gamification/characterCondition';
import type { AttributeXp, AvatarConfig } from '@/core/gamification/types';

import { useAvatarBaker } from './AvatarBakeProvider';
import { CharacterAvatar } from './CharacterAvatar';

/**
 * O avatar fora do Editor: mostra o PNG assado (avatarBake.ts) e, enquanto ele não existe ou se
 * não abrir, o SVG ao vivo; nesse caso pede o bake, e a imagem entra quando ficar pronta. Mesma
 * interface do CharacterAvatar (`size` é a altura; no retrato, o lado).
 */
export function AvatarImage({
  config,
  xp,
  condition,
  size,
  variant = 'full',
}: {
  readonly config: AvatarConfig | null;
  readonly xp: AttributeXp;
  readonly condition: CharacterConditionId;
  readonly size: number;
  readonly variant?: 'full' | 'portrait';
}) {
  const baker = useAvatarBaker();
  const job = useMemo(
    () => avatarBakeJob({ avatar: config, xp, condition, pixelRatio: PixelRatio.get() }),
    [config, xp, condition],
  );
  const latest = baker?.latest ?? null;
  // Checagem síncrona do arquivo, refeita quando a chave muda ou quando um bake termina.
  const uris = useMemo(
    () => (latest?.key === job.key ? latest.uris : bakedAvatarUris(job.key)),
    [latest, job.key],
  );
  const [broken, setBroken] = useState<string | null>(null);

  // Enquanto esta tela mostra a chave, nenhum bake (de outra tela) apaga a imagem dela.
  const retain = baker?.retain;
  useEffect(() => retain?.(job.key), [retain, job.key]);

  useEffect(() => {
    if (baker === null || uris !== null) return;
    // Falha ou pedido trocado por um mais novo: continua o SVG ao vivo, sem erro para o usuário.
    baker.bake(job).catch(() => undefined);
  }, [baker, uris, job]);

  const uri = uris === null ? null : variant === 'portrait' ? uris.portrait : uris.full;
  if (uri === null || uri === broken) {
    return (
      <CharacterAvatar
        config={config}
        xp={xp}
        condition={condition}
        size={size}
        variant={variant}
      />
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: variant === 'portrait' ? size : size / 2, height: size }}
      fadeDuration={0}
      onError={() => setBroken(uri)}
      accessibilityRole="image"
      accessibilityLabel="Avatar do personagem"
    />
  );
}
