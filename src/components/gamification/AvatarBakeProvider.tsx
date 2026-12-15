import type { ReactNode } from 'react';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type Svg from 'react-native-svg';

import type { AvatarBakeJob } from '@/core/gamification/avatarBake';
import { BAKED_FULL_HEIGHT, BAKED_PORTRAIT_SIZE } from '@/core/gamification/avatarBake';
import type { BakedAvatarUris } from '@/core/gamification/avatarImageFiles';
import { bakedAvatarUris, saveBakedAvatar } from '@/core/gamification/avatarImageFiles';

import { CharacterAvatar } from './CharacterAvatar';

/** Tempo máximo para o Android desenhar e devolver um PNG (o desenho leva bem menos). */
const CAPTURE_TIMEOUT_MS = 10_000;

export interface AvatarBaker {
  /** A última imagem assada nesta sessão (o AvatarImage troca o SVG por ela). */
  readonly latest: { readonly key: string; readonly uris: BakedAvatarUris } | null;
  /**
   * Assa as duas imagens da chave, se ainda não existirem. Resolve quando estiverem gravadas. Uma
   * chave que falhou não é tentada de novo nesta sessão (fica o SVG ao vivo).
   */
  bake(job: AvatarBakeJob): Promise<BakedAvatarUris>;
  /**
   * Marca a chave como em uso por uma tela enquanto ela a mostra: um bake nunca apaga a pasta de
   * uma chave em uso. Devolve a função que libera a reserva.
   */
  retain(key: string): () => void;
}

const AvatarBakerContext = createContext<AvatarBaker | null>(null);

/** null fora do provedor (testes, galeria): aí o avatar é sempre o SVG ao vivo. */
export function useAvatarBaker(): AvatarBaker | null {
  return use(AvatarBakerContext);
}

interface Waiter {
  resolve(uris: BakedAvatarUris): void;
  reject(error: unknown): void;
}

/**
 * Assa o avatar em PNG (avatarBake.ts). O react-native-svg só gera o PNG de um <Svg> que foi
 * realmente desenhado na tela, no tamanho dele: por isso o desenho é montado ATRÁS do conteúdo do
 * app (que é opaco), no tamanho final, só enquanto assa. Uma chave por vez; pedidos que chegam
 * durante um bake esperam, e só o mais recente é feito (os anteriores já estariam velhos).
 */
export function AvatarBakeProvider({ children }: { readonly children: ReactNode }) {
  const [current, setCurrent] = useState<AvatarBakeJob | null>(null);
  const [latest, setLatest] = useState<AvatarBaker['latest']>(null);
  const waiters = useRef(new Map<string, Waiter[]>());
  const pending = useRef<AvatarBakeJob | null>(null);
  const running = useRef<string | null>(null);
  const failed = useRef(new Set<string>());
  /** Chave → quantas telas a mostram agora. */
  const retained = useRef(new Map<string, number>());

  const retain = useCallback((key: string) => {
    retained.current.set(key, (retained.current.get(key) ?? 0) + 1);
    return () => {
      const count = (retained.current.get(key) ?? 1) - 1;
      if (count > 0) retained.current.set(key, count);
      else retained.current.delete(key);
    };
  }, []);
  const inUse = useCallback(() => new Set(retained.current.keys()), []);

  const startNext = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    running.current = next?.key ?? null;
    setCurrent(next);
  }, []);

  const bake = useCallback(
    (job: AvatarBakeJob) =>
      new Promise<BakedAvatarUris>((resolve, reject) => {
        const ready = bakedAvatarUris(job.key);
        if (ready !== null) return resolve(ready);
        if (failed.current.has(job.key)) return reject(new Error('Avatar bake failed before'));
        const list = waiters.current.get(job.key) ?? [];
        waiters.current.set(job.key, [...list, { resolve, reject }]);
        if (running.current === job.key) return;
        pending.current = job;
        if (running.current === null) startNext();
      }),
    [startNext],
  );

  const finish = useCallback(
    (key: string, result: { uris: BakedAvatarUris } | { error: unknown }) => {
      const list = waiters.current.get(key) ?? [];
      waiters.current.delete(key);
      if ('uris' in result) {
        setLatest({ key, uris: result.uris });
        list.forEach((waiter) => waiter.resolve(result.uris));
      } else {
        failed.current.add(key);
        list.forEach((waiter) => waiter.reject(result.error));
      }
      // Quem esperava por um pedido que foi trocado por um mais novo também é avisado.
      for (const [staleKey, staleList] of waiters.current) {
        if (staleKey === pending.current?.key) continue;
        waiters.current.delete(staleKey);
        staleList.forEach((waiter) => waiter.reject(new Error('Avatar bake superseded')));
      }
      startNext();
    },
    [startNext],
  );

  const value = useMemo(() => ({ latest, bake, retain }), [latest, bake, retain]);

  return (
    <AvatarBakerContext value={value}>
      <View style={styles.root}>
        {current !== null && (
          <BakeCanvas key={current.key} job={current} inUse={inUse} onFinish={finish} />
        )}
        {children}
      </View>
    </AvatarBakerContext>
  );
}

function capture(svg: Svg | null): Promise<string> {
  return new Promise((resolve, reject) => {
    if (svg === null) return reject(new Error('Avatar canvas not mounted'));
    const timer = setTimeout(
      () => reject(new Error('Avatar capture timed out')),
      CAPTURE_TIMEOUT_MS,
    );
    svg.toDataURL((base64) => {
      clearTimeout(timer);
      resolve(base64);
    });
  });
}

/** Os dois desenhos do bake, atrás do app, invisíveis para o usuário e para o leitor de tela. */
function BakeCanvas({
  job,
  inUse,
  onFinish,
}: {
  readonly job: AvatarBakeJob;
  readonly inUse: () => ReadonlySet<string>;
  readonly onFinish: (key: string, result: { uris: BakedAvatarUris } | { error: unknown }) => void;
}) {
  const full = useRef<Svg>(null);
  const portrait = useRef<Svg>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const images = {
        full: await capture(full.current),
        portrait: await capture(portrait.current),
      };
      return saveBakedAvatar(job.key, images, inUse());
    };
    run().then(
      (uris) => {
        if (!cancelled) onFinish(job.key, { uris });
      },
      (error: unknown) => {
        if (!cancelled) onFinish(job.key, { error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [job, inUse, onFinish]);

  return (
    <View
      style={styles.canvas}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <CharacterAvatar
        config={job.avatar}
        xp={job.xp}
        condition={job.condition}
        size={BAKED_FULL_HEIGHT}
        svgRef={full}
      />
      <CharacterAvatar
        config={job.avatar}
        xp={job.xp}
        condition={job.condition}
        size={BAKED_PORTRAIT_SIZE}
        variant="portrait"
        svgRef={portrait}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  canvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
});
