import type { StrategyId } from './projection';

type StrategyStyle = {
  name: string;
  /** The name when the chart is too narrow for the full one. */
  shortName: string;
  stroke: string;
  fill: string;
  text: string;
  swatch: string;
  dash: string | undefined;
};

/**
 * Each strategy's name and colors. Blue, orange, and slate hold their
 * contrast against both the light and the dark background. The names carry
 * the meaning, so color is never the only signal: lines are labeled at their
 * ends and the verdict names the best strategy in words.
 */
export const strategyStyles: Record<StrategyId, StrategyStyle> = {
  keep: {
    name: 'Keep going',
    shortName: 'Keep',
    stroke: 'stroke-blue-600 dark:stroke-blue-400',
    fill: 'fill-blue-600 dark:fill-blue-400',
    text: 'fill-blue-700 dark:fill-blue-300',
    swatch: 'bg-blue-600 dark:bg-blue-400',
    dash: undefined,
  },
  compact: {
    name: 'Compact now',
    shortName: 'Compact',
    stroke: 'stroke-orange-600 dark:stroke-orange-400',
    fill: 'fill-orange-600 dark:fill-orange-400',
    text: 'fill-orange-700 dark:fill-orange-300',
    swatch: 'bg-orange-600 dark:bg-orange-400',
    dash: undefined,
  },
  switch: {
    name: 'Switch model',
    shortName: 'Switch',
    stroke: 'stroke-slate-600 dark:stroke-slate-400',
    fill: 'fill-slate-600 dark:fill-slate-400',
    text: 'fill-slate-700 dark:fill-slate-300',
    swatch: 'bg-slate-600 dark:bg-slate-400',
    dash: '7 4',
  },
};
