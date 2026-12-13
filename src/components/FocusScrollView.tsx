import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useRef } from 'react';
import type {
  HostInstance,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Dimensions, Keyboard, ScrollView, StyleSheet, View } from 'react-native';

import { spacing } from './theme';

/** Mostra `target` inteiro acima do teclado (rolando o mínimo), sem tirar o topo dele da tela. */
export type RevealAboveKeyboard = (target: HostInstance | null) => void;

const RevealContext = createContext<RevealAboveKeyboard>(() => {});

/**
 * Para um formulário dentro de um FocusScrollView: ao focar um campo, chame com o contêiner do
 * formulário para os campos e os botões dele ficarem acima do teclado. Fora de um FocusScrollView,
 * não faz nada.
 */
export function useRevealAboveKeyboard(): RevealAboveKeyboard {
  return useContext(RevealContext);
}

/** Folga entre o formulário e o teclado (ou a borda da área visível). */
const MARGIN = spacing.md;
/** Espera o KeyboardAvoidingView reduzir a área visível depois que o teclado aparece. */
const SETTLE_MS = 80;
/** Se o teclado não aparecer nesse tempo (teclado físico), rola só para a área visível. */
const KEYBOARD_WAIT_MS = 700;

interface FocusScrollViewProps {
  readonly style?: StyleProp<ViewStyle>;
  readonly contentContainerStyle?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

/**
 * ScrollView do Modo Foco. O Android rola só até o cursor do campo focado, deixando os botões do
 * formulário atrás do teclado; os painéis usam useRevealAboveKeyboard para mostrar o formulário
 * inteiro.
 */
export function FocusScrollView({ style, contentContainerStyle, children }: FocusScrollViewProps) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportRef = useRef<HostInstance>(null);
  const offset = useRef(0);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  const reveal = useCallback<RevealAboveKeyboard>((target) => {
    if (target === null) return;
    const scrollIntoView = () => {
      const viewport = viewportRef.current;
      if (viewport === null) return;
      viewport.measureInWindow((_vx, viewportTop, _vw, viewportHeight) => {
        target.measureInWindow((_x, top, _w, height) => {
          const keyboardTop = Keyboard.isVisible()
            ? (Keyboard.metrics()?.screenY ?? Dimensions.get('window').height)
            : Dimensions.get('window').height;
          const visibleBottom = Math.min(viewportTop + viewportHeight, keyboardTop) - MARGIN;
          const overflow = top + height - visibleBottom;
          if (overflow <= 0) return;
          // Formulário mais alto que a área visível: o topo fica na tela (ali está o campo focado).
          const shift = Math.min(overflow, top - (viewportTop + MARGIN));
          if (shift <= 0) return;
          scrollRef.current?.scrollTo({ y: offset.current + shift, animated: true });
        });
      });
    };

    if (Keyboard.isVisible()) {
      setTimeout(scrollIntoView, SETTLE_MS);
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      subscription.remove();
      clearTimeout(fallback);
      setTimeout(scrollIntoView, SETTLE_MS);
    };
    const subscription = Keyboard.addListener('keyboardDidShow', finish);
    const fallback = setTimeout(finish, KEYBOARD_WAIT_MS);
  }, []);

  return (
    <RevealContext value={reveal}>
      <View ref={viewportRef} style={style} collapsable={false}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={contentContainerStyle}
          keyboardShouldPersistTaps="handled"
          onScroll={onScroll}
          scrollEventThrottle={32}
        >
          {children}
        </ScrollView>
      </View>
    </RevealContext>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});
