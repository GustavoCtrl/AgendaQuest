import { StyleSheet, View } from 'react-native';

import { colors } from '../theme';

/** Barra fina de progresso. `value` de 0 a 1 (fora disso é cortado). */
export function ProgressBar({
  value,
  color = colors.primary,
  height = 6,
}: {
  readonly value: number;
  readonly color?: string;
  readonly height?: number;
}) {
  const fraction = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }]}>
      <View
        style={{
          width: `${fraction * 100}%`,
          height,
          borderRadius: height / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: colors.border,
  },
});
