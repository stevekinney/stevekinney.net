import type { ExtraColorConfiguration, Harmony, SemanticColorName } from './configuration';

export type ExtraColorName = 'secondary' | 'tertiary';
export type FontRole = 'sans' | 'heading' | 'mono';

/**
 * Everything a control can change. Each action either applies the change and returns `null`, or
 * leaves the theme as it was and returns a sentence saying why, so a field can show the problem
 * next to the input without losing the last good theme.
 */
export type ConfigurationActions = {
  setBrand: (hex: string) => string | null;
  setHarmony: (harmony: Harmony) => string | null;
  setExtraColor: (which: ExtraColorName, next: ExtraColorConfiguration) => string | null;
  setSemanticOverride: (name: SemanticColorName, hex: string | null) => string | null;
  setNeutralTint: (value: number) => string | null;
  setRadius: (value: number) => string | null;
  setFont: (role: FontRole, value: string) => string | null;
  setTypeBaseSize: (value: number) => string | null;
  setTypeRatio: (value: number) => string | null;
  setSpacing: (value: number) => string | null;
  reset: () => void;
};
