import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';

export interface ChartBar {
  readonly key: string;
  /** null = sem dado (barra vazia, sem nada negativo). */
  readonly value: number | null;
  /** O que aparece ao tocar na barra (e para o leitor de tela): "semana de 7 de dez.: 75 kg". */
  readonly label: string;
}

interface WeeklyBarChartProps {
  readonly bars: readonly ChartBar[];
  /** Uma série só: uma cor, sem legenda (o título da tela diz o que é). */
  readonly color: string;
  /** Rótulo da linha do maior valor: "75 kg". */
  readonly formatValue: (value: number) => string;
  /** Rótulos das pontas do eixo do tempo: "15 de set." … "esta semana". */
  readonly startLabel: string;
  readonly endLabel: string;
  /** Barra destacada (índice); a tela guarda a escolha. */
  readonly selected: number;
  readonly onSelect: (index: number) => void;
  /** Resumo do gráfico inteiro para o leitor de tela. */
  readonly accessibilityLabel: string;
}

const PLOT_HEIGHT = 120;
/** Barra com valor 0 (ex.: peso corporal num gráfico em kg) ainda aparece como um traço. */
const MIN_BAR_HEIGHT = 2;
const MAX_BAR_WIDTH = 24;

/**
 * Colunas de uma série só, a partir do zero (sem eixo cortado). Cada coluna é tocável numa faixa
 * da altura inteira, maior que a barra; o valor tocado aparece acima do gráfico. A lista de
 * sessões da tela é a versão em tabela dos mesmos dados.
 */
export function WeeklyBarChart({
  bars,
  color,
  formatValue,
  startLabel,
  endLabel,
  selected,
  onSelect,
  accessibilityLabel,
}: WeeklyBarChartProps) {
  const max = Math.max(0, ...bars.map((bar) => bar.value ?? 0));
  const current = bars[selected];

  return (
    <View style={styles.container}>
      <Text style={styles.caption} accessibilityLiveRegion="polite">
        {current?.label ?? ' '}
      </Text>
      <View style={styles.plot} accessible accessibilityLabel={accessibilityLabel}>
        {max > 0 ? (
          <View style={styles.maxLine} pointerEvents="none">
            <Text style={styles.axisText}>{formatValue(max)}</Text>
          </View>
        ) : null}
        <View style={styles.columns}>
          {bars.map((bar, index) => {
            const height =
              bar.value === null
                ? 0
                : Math.max(MIN_BAR_HEIGHT, max > 0 ? (bar.value / max) * PLOT_HEIGHT : 0);
            const isSelected = index === selected;
            return (
              <Pressable
                key={bar.key}
                style={styles.slot}
                onPress={() => onSelect(index)}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {bar.value !== null ? (
                  <View
                    style={[
                      styles.bar,
                      { height, backgroundColor: color },
                      !isSelected && styles.barDimmed,
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{startLabel}</Text>
        <Text style={styles.axisText}>{endLabel}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  caption: {
    fontSize: 14,
    color: colors.text,
  },
  plot: {
    height: PLOT_HEIGHT + spacing.lg,
    justifyContent: 'flex-end',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  // Linha fina no topo da escala, com o maior valor: o único número fixo no gráfico.
  maxLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: PLOT_HEIGHT,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    alignItems: 'flex-end',
  },
  columns: {
    height: PLOT_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  slot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
    // 2 px de espaço entre colunas vizinhas.
    paddingHorizontal: 1,
  },
  bar: {
    width: '100%',
    maxWidth: MAX_BAR_WIDTH,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  barDimmed: {
    opacity: 0.45,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  axisText: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
