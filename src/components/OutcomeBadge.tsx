import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { VisitOutcome } from '../types/Visit';

interface OutcomeBadgeProps {
  outcome: VisitOutcome;
}

const OUTCOME_STYLE: Record<VisitOutcome, { bg: string; text: string }> = {
  Successful: { bg: '#ECFDF5', text: '#047857' },
  'No One Available': { bg: '#F1F5F9', text: '#334155' },
  'Shop Closed': { bg: '#FEF2F2', text: '#B91C1C' },
  'Follow-up Required': { bg: '#EFF6FF', text: '#1D4ED8' },
};

export function OutcomeBadge({ outcome }: OutcomeBadgeProps) {
  const palette = OUTCOME_STYLE[outcome];

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.text }]}>{outcome}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
