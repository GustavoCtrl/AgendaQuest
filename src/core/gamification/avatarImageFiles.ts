import { Directory, File, Paths } from 'expo-file-system';

import { AVATAR_FULL_FILE, AVATAR_PORTRAIT_FILE, staleBakeFolders } from './avatarBake';

/*
 * PNGs assados do avatar (avatarBake.ts) no diretório privado do app: Paths.document/avatar/<chave>/.
 * Ficam fora do backup do Android (allowBackup: false no app.json) e não são criptografados como o
 * banco; mostram só o desenho do personagem.
 */

const TEMP_PREFIX = 'tmp-';

function root(): Directory {
  return new Directory(Paths.document, 'avatar');
}

export interface BakedAvatarUris {
  readonly full: string;
  readonly portrait: string;
}

/** As duas imagens de uma chave, se já foram assadas (checagem síncrona e barata). */
export function bakedAvatarUris(key: string): BakedAvatarUris | null {
  const folder = new Directory(root(), key);
  const full = new File(folder, AVATAR_FULL_FILE);
  const portrait = new File(folder, AVATAR_PORTRAIT_FILE);
  if (!full.exists || !portrait.exists) return null;
  return { full: full.uri, portrait: portrait.uri };
}

/**
 * Grava as duas imagens (PNG em base64) numa pasta temporária e só então dá a ela o nome da chave:
 * se o app fechar no meio, nunca sobra uma pasta com a chave e um PNG pela metade. Depois apaga as
 * pastas das chaves antigas que nenhuma tela está mostrando (`inUse`; staleBakeFolders).
 */
export async function saveBakedAvatar(
  key: string,
  images: { readonly full: string; readonly portrait: string },
  inUse: ReadonlySet<string>,
): Promise<BakedAvatarUris> {
  const base = root();
  base.create({ intermediates: true, idempotent: true });
  const temp = new Directory(base, `${TEMP_PREFIX}${key}`);
  if (temp.exists) temp.delete();
  temp.create();
  await new File(temp, AVATAR_FULL_FILE).write(images.full, { encoding: 'base64' });
  await new File(temp, AVATAR_PORTRAIT_FILE).write(images.portrait, { encoding: 'base64' });
  const target = new Directory(base, key);
  if (target.exists) target.delete();
  temp.rename(key);
  const entries = base.list();
  const stale = new Set(
    staleBakeFolders(
      entries.map((entry) => entry.name),
      key,
      inUse,
    ),
  );
  for (const entry of entries) {
    if (stale.has(entry.name)) entry.delete();
  }
  const uris = bakedAvatarUris(key);
  if (uris === null) throw new Error('Avatar images missing right after saving them');
  return uris;
}
