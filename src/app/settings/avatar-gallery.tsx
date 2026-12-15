import { router, Stack, useLocalSearchParams } from 'expo-router';

import { AvatarGallery } from '@/devtools/avatar/AvatarGallery';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/**
 * Galeria do avatar (só em desenvolvimento; o link fica nas Configurações). A página vem no link:
 * agendaquest://settings/avatar-gallery?page=hair-2 abre direto nela.
 */
export default function AvatarGalleryScreen() {
  const { page } = useLocalSearchParams<{ page?: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Galeria do avatar' }} />
      {__DEV__ ? (
        <AvatarGallery pageId={page} onNavigate={(id) => router.setParams({ page: id })} />
      ) : null}
    </>
  );
}
