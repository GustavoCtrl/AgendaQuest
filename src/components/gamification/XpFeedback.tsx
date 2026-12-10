import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useDatabase } from '@/core/database/DatabaseProvider';
import type { XpChange } from '@/core/gamification/eventXp';
import { levelProgress } from '@/core/gamification/level';
import { totalXp, xpTotalsFromCache } from '@/core/gamification/xpLedgerRepository';
import { xpChangeDelta, xpChangeText } from '@/core/gamification/xpText';

import { colors, radius, spacing } from '../theme';

/**
 * Aviso no Modo Foco depois de Concluir ou Reabrir: "+25 XP · Força +20 · Disciplina +5" e, se
 * subiu de nível, "Subiu para o nível 5!". Não aparece se o XP não mudou.
 */
export function XpFeedback({ change }: { readonly change: XpChange | null }) {
  const db = useDatabase();
  const text = change === null ? null : xpChangeText(change);
  const [levelUp, setLevelUp] = useState<number | null>(null);

  useEffect(() => {
    if (change === null || change.granted.length === 0) return;
    let active = true;
    // O total já inclui esta mudança (gravada na mesma transação, antes deste aviso).
    xpTotalsFromCache(db).then(
      (totals) => {
        const after = levelProgress(totalXp(totals)).level;
        const before = levelProgress(totalXp(totals) - xpChangeDelta(change)).level;
        if (active) setLevelUp(after > before ? after : null);
      },
      () => undefined,
    );
    return () => {
      active = false;
      setLevelUp(null);
    };
  }, [db, change]);

  if (text === null) return null;
  const gained = change !== null && change.granted.length > 0;
  return (
    <View
      style={[styles.box, gained ? styles.gained : styles.removed]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.text, gained && styles.gainedText]}>{text}</Text>
      {gained && levelUp !== null ? (
        <Text style={styles.levelUp}>Subiu para o nível {levelUp}!</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    gap: 2,
  },
  gained: {
    backgroundColor: '#E8F3EA',
  },
  removed: {
    backgroundColor: colors.surface,
  },
  text: {
    fontSize: 14,
    color: colors.textMuted,
  },
  gainedText: {
    color: colors.success,
    fontWeight: '600',
  },
  levelUp: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
});
