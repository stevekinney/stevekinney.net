import { createColor, minimumContrastRatio, mixOklch } from './color-math';
import type { Color } from './color-math';
import type { SemanticColorName } from './configuration';
import { circularHueDistance, namedColors } from './palette';
import type { NamedColorName } from './palette';
import { scaleSteps } from './scales';
import type { Scale, ScaleStep } from './scales';

export type ThemeMode = 'light' | 'dark';

/** Every variable shadcn's stylesheet defines for color, in the order it lists them. */
export const shadcnRoleNames = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'border',
  'input',
  'ring',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
  'sidebar',
  'sidebar-foreground',
  'sidebar-primary',
  'sidebar-primary-foreground',
  'sidebar-accent',
  'sidebar-accent-foreground',
  'sidebar-border',
  'sidebar-ring',
] as const;

/**
 * Roles shadcn does not ship. `success`, `warning` and `info` follow its documented pattern for
 * adding a color.
 */
export const addedRoleNames = [
  'success',
  'success-foreground',
  'warning',
  'warning-foreground',
  'info',
  'info-foreground',
] as const;

/**
 * Nova uses the destructive color as text on a translucent fill. The preview also shows a
 * custom solid badge, so it keeps a separate foreground for that badge only.
 */
export const previewOnlyRoleNames = ['destructive-foreground'] as const;

export const roleNames = [...shadcnRoleNames, ...addedRoleNames, ...previewOnlyRoleNames] as const;
export type RoleName = (typeof roleNames)[number];

export const roleDescriptions: Record<RoleName, string> = {
  background: 'Page background.',
  foreground: 'Default text on the page background.',
  card: 'Card surface.',
  'card-foreground': 'Text on cards.',
  popover: 'Popover, menu and dialog surface.',
  'popover-foreground': 'Text on popovers.',
  primary: 'High-emphasis actions and brand surfaces.',
  'primary-foreground': 'Text and icons on primary.',
  secondary: 'Lower-emphasis filled actions and supporting surfaces.',
  'secondary-foreground': 'Text on secondary.',
  muted: 'Subtle surfaces and lower-emphasis content.',
  'muted-foreground': 'Secondary text, readable on the background, cards, and muted.',
  accent: 'Interactive hover, focus, and active surfaces.',
  'accent-foreground': 'Text on accent.',
  destructive: 'Destructive actions and error states.',
  border: 'Dividers and borders.',
  input: 'Form control borders.',
  ring: 'Focus ring.',
  'chart-1': 'First chart series.',
  'chart-2': 'Second chart series.',
  'chart-3': 'Third chart series.',
  'chart-4': 'Fourth chart series.',
  'chart-5': 'Fifth chart series.',
  sidebar: 'Sidebar surface.',
  'sidebar-foreground': 'Text on the sidebar.',
  'sidebar-primary': 'High-emphasis items in the sidebar.',
  'sidebar-primary-foreground': 'Text on sidebar-primary.',
  'sidebar-accent': 'Hover and active surface in the sidebar.',
  'sidebar-accent-foreground': 'Text on sidebar-accent.',
  'sidebar-border': 'Sidebar dividers.',
  'sidebar-ring': 'Focus ring inside the sidebar.',
  success: 'Positive outcomes and confirmations.',
  'success-foreground': 'Text on success.',
  warning: 'Cautions that need attention but are not errors.',
  'warning-foreground': 'Text on warning.',
  info: 'Neutral notices and hints.',
  'info-foreground': 'Text on info.',
  'destructive-foreground':
    'Readable text on destructive. shadcn has no such variable; this is recorded for the preview.',
};

/** Where a color came from, so a token file can alias it instead of repeating its value. */
export type ColorReference = { scale: string; step: ScaleStep };

export type Role = { name: RoleName; color: Color; reference: ColorReference | null };
export type RoleSet = Record<RoleName, Role>;

export type ContrastKind = 'text' | 'non-text';

export type ContrastEntry = {
  foreground: RoleName;
  background: RoleName;
  kind: ContrastKind;
  /** 4.5 for text, 3 for non-text. */
  threshold: number;
  /** The measured ratio, floored to two decimals so a shown pass is a real pass. */
  ratio: number;
  passes: boolean;
  /** Required shortfalls change the verdict. Advisory pairs provide additional context. */
  required: boolean;
  description: string;
  /** The CSS background used for a simulated interaction state. */
  backgroundCss?: string;
};

export type ThemeScales = {
  brand: Scale;
  brandSecondary: Scale | null;
  brandTertiary: Scale | null;
  neutral: Scale;
  semantic: Record<SemanticColorName, Scale>;
  named: Record<NamedColorName, Scale>;
};

export const textThreshold = 4.5;
export const nonTextThreshold = 3;

/** The step each semantic color's fill uses when the reader has not picked the color by hand. */
export const semanticDefaultSteps: Record<SemanticColorName, Record<ThemeMode, ScaleStep>> = {
  success: { light: '600', dark: '500' },
  warning: { light: '400', dark: '400' },
  info: { light: '600', dark: '500' },
  destructive: { light: '600', dark: '400' },
};

const semanticRoleNames = [
  ['success', 'success-foreground'],
  ['warning', 'warning-foreground'],
  ['info', 'info-foreground'],
  ['destructive', 'destructive-foreground'],
] as const satisfies readonly (readonly [SemanticColorName, RoleName])[];

const chartDefaultSteps: Record<ThemeMode, ScaleStep> = { light: '600', dark: '400' };
const brandDefaultSteps: Record<ThemeMode, ScaleStep> = { light: '600', dark: '400' };

/** Order in which the common colors are offered to a chart when two hues are equally far apart. */
const chartPreference: readonly NamedColorName[] = [
  'blue',
  'orange',
  'emerald',
  'violet',
  'amber',
  'rose',
  'cyan',
  'lime',
  'fuchsia',
  'teal',
  'sky',
  'indigo',
  'purple',
  'pink',
  'yellow',
  'green',
  'red',
];

const white = (): Color => createColor(1, 0, 0);
const black = (): Color => createColor(0, 0, 0);

const scaleRole = (name: RoleName, scale: Scale, step: ScaleStep): Role => ({
  name,
  color: scale.steps[step],
  reference: { scale: scale.name, step },
});

const literalRole = (name: RoleName, color: Color): Role => ({ name, color, reference: null });

/**
 * A brand-like fill is the scale's seed step in light mode, so the brand the reader typed is the
 * primary they get. In dark mode a seed darker than step 400 is lifted to 400 so it reads on a dark
 * surface; a lighter seed stays. A scale with no seed uses its default step.
 */
const fillStep = (
  scale: Scale,
  mode: ThemeMode,
  defaults: Record<ThemeMode, ScaleStep>,
): ScaleStep => {
  if (scale.seed && scale.seedStep) {
    if (mode === 'light') return scale.seedStep;
    return scale.seed.l < scale.steps['400'].l ? '400' : scale.seedStep;
  }
  return defaults[mode];
};

/**
 * Walks a scale from a starting step, toward its dark end or its light end, to the first step
 * `accepts` approves. A walk that runs out stops at the end of the scale.
 */
const walkScale = (
  scale: Scale,
  start: ScaleStep,
  direction: 'darker' | 'lighter',
  accepts: (color: Color) => boolean,
): ScaleStep => {
  const delta = direction === 'darker' ? 1 : -1;
  let index = scaleSteps.indexOf(start);
  for (;;) {
    const step = scaleSteps[index];
    if (accepts(scale.steps[step])) return step;
    const next = index + delta;
    if (next < 0 || next >= scaleSteps.length) return step;
    index = next;
  }
};

const destructiveHoverOpacity = (mode: ThemeMode): number => (mode === 'light' ? 0.2 : 0.3);

export const destructiveFillStep = (scale: Scale, mode: ThemeMode, background: Color): ScaleStep =>
  walkScale(
    scale,
    semanticDefaultSteps.destructive[mode],
    mode === 'light' ? 'darker' : 'lighter',
    (color) =>
      minimumContrastRatio(color, { ...color, alpha: destructiveHoverOpacity(mode) }, background) >=
      textThreshold,
  );

/**
 * Picks readable text for a filled role: the lighter or darker tinted neutral end, whichever
 * reaches 4.5:1 with more to spare. When neither does (a fill near relative luminance 0.18),
 * pure white or pure black is used, since one of them always reaches at least 4.58:1. The fill
 * never moves, so the brand and a hand-picked color stay exactly as chosen.
 */
const chooseForeground = (
  name: RoleName,
  fill: Color,
  neutral: Scale,
  mode: ThemeMode,
  notes: string[],
  hoverSurfaces: readonly Color[] = [],
): Role => {
  const ratioOnFill = (color: Color): number => minimumContrastRatio(color, fill);
  const ratioAcrossStates = (color: Color): number =>
    Math.min(
      ratioOnFill(color),
      ...hoverSurfaces.map((surface) =>
        minimumContrastRatio(color, { ...fill, alpha: 0.8 }, surface),
      ),
    );
  const tinted = [scaleRole(name, neutral, '50'), scaleRole(name, neutral, '950')].sort(
    (first, second) => ratioOnFill(second.color) - ratioOnFill(first.color),
  );
  const pure = [literalRole(name, white()), literalRole(name, black())].sort(
    (first, second) => ratioOnFill(second.color) - ratioOnFill(first.color),
  );
  const matching = [...tinted, ...pure].find(
    (role) => ratioAcrossStates(role.color) >= textThreshold,
  );
  const best =
    matching ?? tinted.find((role) => ratioOnFill(role.color) >= textThreshold) ?? pure[0];
  if (!best.reference) {
    notes.push(
      `${mode}: ${name} uses pure ${best.color.l === 1 ? 'white' : 'black'} to improve contrast.`,
    );
  }
  return best;
};

const walkedRole = (
  name: RoleName,
  scale: Scale,
  start: ScaleStep,
  direction: 'darker' | 'lighter',
  accepts: (color: Color) => boolean,
  explanation: string,
  mode: ThemeMode,
  notes: string[],
): Role => {
  const step = walkScale(scale, start, direction, accepts);
  if (step !== start) {
    notes.push(
      `${mode}: ${name} is ${scale.name}-${step} instead of ${scale.name}-${start}, ${explanation}.`,
    );
  }
  return scaleRole(name, scale, step);
};

/**
 * The scales that feed the chart colors: the brand and any extra brand colors first, then the
 * common colors whose hues sit farthest from everything already chosen.
 */
export const chartScales = (scales: ThemeScales): Scale[] => {
  const chosen: Scale[] = [scales.brand, scales.brandSecondary, scales.brandTertiary].filter(
    (scale): scale is Scale => scale !== null,
  );
  const remaining = [...chartPreference];
  while (chosen.length < 5) {
    const anchors = chosen.flatMap((scale) => (scale.hue === null ? [] : [scale.hue]));
    let bestIndex = 0;
    let bestScore = -1;
    remaining.forEach((name, index) => {
      const hue = namedColors.find((color) => color.name === name)?.hue ?? 0;
      const score =
        anchors.length === 0
          ? 360
          : Math.min(...anchors.map((anchor) => circularHueDistance(anchor, hue)));
      if (score > bestScore + 1e-6) {
        bestScore = score;
        bestIndex = index;
      }
    });
    const [name] = remaining.splice(bestIndex, 1);
    chosen.push(scales.named[name]);
  }
  return chosen.slice(0, 5);
};

export type RoleAssignment = {
  roles: RoleSet;
  contrast: ContrastEntry[];
  notes: string[];
};

/**
 * Assigns every role for one mode. The neutral scale supplies surfaces and text, the brand
 * supplies primary, and each filled role gets the foreground that reads best on it.
 * Where a role equals a scale step it carries a reference, so token files can alias it.
 */
export const assignRoles = (mode: ThemeMode, scales: ThemeScales): RoleAssignment => {
  const notes: string[] = [];
  const { neutral } = scales;
  const light = mode === 'light';
  const roles = {} as RoleSet;
  const set = (role: Role): Role => {
    roles[role.name] = role;
    return role;
  };
  const fromNeutral = (name: RoleName, step: ScaleStep): Role =>
    set(scaleRole(name, neutral, step));

  const background = set(
    light ? literalRole('background', white()) : scaleRole('background', neutral, '950'),
  );
  fromNeutral('foreground', light ? '950' : '50');
  const card = set(light ? literalRole('card', white()) : scaleRole('card', neutral, '900'));
  fromNeutral('card-foreground', light ? '950' : '50');
  set(light ? literalRole('popover', white()) : scaleRole('popover', neutral, '900'));
  fromNeutral('popover-foreground', light ? '950' : '50');

  const primary = set(
    scaleRole('primary', scales.brand, fillStep(scales.brand, mode, brandDefaultSteps)),
  );

  // shadcn's own secondary and accent are quiet neutral surfaces, never brand hues.
  const surfaceStep: ScaleStep = light ? '100' : '800';
  const textOnSurfaceStep: ScaleStep = light ? '900' : '50';
  fromNeutral('secondary', surfaceStep);
  fromNeutral('secondary-foreground', textOnSurfaceStep);
  const muted = fromNeutral('muted', surfaceStep);
  fromNeutral('accent', surfaceStep);
  fromNeutral('accent-foreground', textOnSurfaceStep);

  const mutedSurfaces = [background, card, muted];
  set(
    chooseForeground(
      'primary-foreground',
      primary.color,
      neutral,
      mode,
      notes,
      mutedSurfaces.map(({ color }) => color),
    ),
  );
  set(
    walkedRole(
      'muted-foreground',
      neutral,
      light ? '500' : '400',
      light ? 'darker' : 'lighter',
      (color) =>
        mutedSurfaces.every(
          (surface) => minimumContrastRatio(color, surface.color) >= textThreshold,
        ),
      `to stay at ${textThreshold}:1 on the background, cards and muted`,
      mode,
      notes,
    ),
  );

  for (const [name, foregroundName] of semanticRoleNames) {
    const scale = scales.semantic[name];
    const start = fillStep(scale, mode, semanticDefaultSteps[name]);
    const step =
      name === 'destructive' && !scale.seed
        ? destructiveFillStep(scale, mode, background.color)
        : start;
    if (step !== start) {
      notes.push(
        `${mode}: destructive is ${scale.name}-${step} to keep Nova’s destructive button readable on hover.`,
      );
    }
    const fill = set(scaleRole(name, scale, step));
    set(chooseForeground(foregroundName, fill.color, neutral, mode, notes));
  }

  if (light) {
    fromNeutral('border', '200');
  } else {
    set(literalRole('border', createColor(1, 0, 0, 0.1)));
  }
  set(
    walkedRole(
      'input',
      neutral,
      light ? '500' : '600',
      light ? 'darker' : 'lighter',
      (color) =>
        mutedSurfaces.every(
          (surface) => minimumContrastRatio(color, surface.color) >= nonTextThreshold,
        ),
      `to reach ${nonTextThreshold}:1 against the page, cards and muted surfaces`,
      mode,
      notes,
    ),
  );
  set(
    walkedRole(
      'ring',
      neutral,
      light ? '400' : '500',
      light ? 'darker' : 'lighter',
      (color) => minimumContrastRatio(color, background.color) >= nonTextThreshold,
      `to reach ${nonTextThreshold}:1 against the background`,
      mode,
      notes,
    ),
  );

  chartScales(scales).forEach((scale, index) => {
    const name = `chart-${index + 1}` as RoleName;
    const start = fillStep(scale, mode, chartDefaultSteps);
    set(
      walkedRole(
        name,
        scale,
        start,
        light ? 'darker' : 'lighter',
        (color) => minimumContrastRatio(color, background.color) >= nonTextThreshold,
        `to reach ${nonTextThreshold}:1 against the background`,
        mode,
        notes,
      ),
    );
  });

  const sidebar = set(scaleRole('sidebar', neutral, light ? '50' : '900'));
  fromNeutral('sidebar-foreground', light ? '950' : '50');
  set({ ...primary, name: 'sidebar-primary' });
  set({ ...roles['primary-foreground'], name: 'sidebar-primary-foreground' });
  fromNeutral('sidebar-accent', surfaceStep);
  fromNeutral('sidebar-accent-foreground', textOnSurfaceStep);
  if (light) fromNeutral('sidebar-border', '200');
  else set(literalRole('sidebar-border', createColor(1, 0, 0, 0.1)));
  set(
    walkedRole(
      'sidebar-ring',
      neutral,
      light ? '400' : '500',
      light ? 'darker' : 'lighter',
      (color) => minimumContrastRatio(color, sidebar.color) >= nonTextThreshold,
      `to reach ${nonTextThreshold}:1 against the sidebar`,
      mode,
      notes,
    ),
  );

  const ordered = Object.fromEntries(roleNames.map((name) => [name, roles[name]])) as RoleSet;
  return { roles: ordered, contrast: reportContrast(ordered, mode), notes };
};

type PairDefinition = {
  foreground: RoleName;
  background: RoleName;
  kind: ContrastKind;
  required: boolean;
  description: string;
};

const textPair = (foreground: RoleName, background: RoleName): PairDefinition => ({
  foreground,
  background,
  kind: 'text',
  required: true,
  description: `${foreground} on ${background}`,
});

const nonTextPair = (
  foreground: RoleName,
  background: RoleName,
  required: boolean,
  description: string,
): PairDefinition => ({ foreground, background, kind: 'non-text', required, description });

const pairDefinitions: readonly PairDefinition[] = [
  textPair('foreground', 'background'),
  textPair('card-foreground', 'card'),
  textPair('popover-foreground', 'popover'),
  textPair('primary-foreground', 'primary'),
  textPair('secondary-foreground', 'secondary'),
  textPair('accent-foreground', 'accent'),
  textPair('muted-foreground', 'muted'),
  textPair('muted-foreground', 'background'),
  textPair('muted-foreground', 'card'),
  textPair('destructive-foreground', 'destructive'),
  textPair('success-foreground', 'success'),
  textPair('warning-foreground', 'warning'),
  textPair('info-foreground', 'info'),
  textPair('sidebar-foreground', 'sidebar'),
  textPair('sidebar-primary-foreground', 'sidebar-primary'),
  textPair('sidebar-accent-foreground', 'sidebar-accent'),
  nonTextPair('ring', 'background', true, 'focus ring on the background'),
  nonTextPair('sidebar-ring', 'sidebar', true, 'focus ring on the sidebar'),
  ...(['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const).map((name) =>
    nonTextPair(name, 'background', true, `${name} on the background`),
  ),
  nonTextPair('primary', 'background', false, 'primary fill on the background'),
  nonTextPair('border', 'background', false, 'border on the background (shadcn keeps it quiet)'),
  ...(['background', 'card', 'muted'] as const).map((surface) =>
    nonTextPair('input', surface, true, `input border on ${surface}`),
  ),
];

type ContrastState = {
  pair: PairDefinition;
  background: Color;
  backdrop?: Color;
  backgroundCss?: string;
};

const measurePair = (
  { pair, background, backdrop, backgroundCss }: ContrastState,
  roles: RoleSet,
): ContrastEntry => {
  const threshold = pair.kind === 'text' ? textThreshold : nonTextThreshold;
  const measured = minimumContrastRatio(roles[pair.foreground].color, background, backdrop);
  return {
    ...pair,
    threshold,
    ratio: Math.floor(measured * 100) / 100,
    passes: measured >= threshold,
    ...(backgroundCss && { backgroundCss }),
  };
};

const linkButtonPair = (roles: RoleSet): ContrastState => ({
  pair: {
    ...textPair('primary', 'background'),
    required: false,
    description: 'Nova link button text on the page',
  },
  background: roles.background.color,
});

/** The paints in shadcn/ui’s Nova button variants. Opacity is composited over the named surface. */
const novaButtonStates = (roles: RoleSet, mode: ThemeMode): ContrastState[] => {
  const dark = mode === 'dark';
  const solid = (
    foreground: RoleName,
    background: RoleName,
    description: string,
  ): ContrastState => ({
    pair: { ...textPair(foreground, background), description },
    background: roles[background].color,
  });
  const translucent = (
    foreground: RoleName,
    fill: RoleName,
    surface: RoleName,
    percent: number,
    description: string,
  ): ContrastState => {
    const normal = solid(foreground, fill, description);
    const paint = `color-mix(in oklab, var(--${fill}) ${percent}%, transparent)`;
    return {
      ...normal,
      background: { ...normal.background, alpha: normal.background.alpha * (percent / 100) },
      backdrop: roles[surface].color,
      backgroundCss: `linear-gradient(${paint}, ${paint}), var(--${surface})`,
    };
  };
  return [
    ...(['background', 'card', 'muted'] as const).map((surface) =>
      translucent(
        'primary-foreground',
        'primary',
        surface,
        80,
        `Nova primary button on hover over ${surface}`,
      ),
    ),
    {
      ...solid('secondary-foreground', 'secondary', 'Nova secondary button on hover'),
      background: mixOklch(roles.secondary.color, roles.foreground.color, 0.05),
      backgroundCss: 'color-mix(in oklch, var(--secondary), var(--foreground) 5%)',
    },
    dark
      ? translucent('foreground', 'input', 'background', 30, 'Nova outline button at rest')
      : solid('foreground', 'background', 'Nova outline button at rest'),
    dark
      ? translucent('foreground', 'input', 'background', 50, 'Nova outline button on hover')
      : solid('foreground', 'muted', 'Nova outline button on hover'),
    dark
      ? translucent('foreground', 'muted', 'background', 50, 'Nova ghost button on hover')
      : solid('foreground', 'muted', 'Nova ghost button on hover'),
    translucent(
      'destructive',
      'destructive',
      'background',
      dark ? 20 : 10,
      'Nova destructive button at rest',
    ),
    translucent(
      'destructive',
      'destructive',
      'background',
      destructiveHoverOpacity(mode) * 100,
      'Nova destructive button on hover',
    ),
    linkButtonPair(roles),
  ];
};

const reportContrast = (roles: RoleSet, mode: ThemeMode): ContrastEntry[] =>
  [
    ...pairDefinitions.map((pair) => ({ pair, background: roles[pair.background].color })),
    ...novaButtonStates(roles, mode),
  ].map((state) => measurePair(state, roles));
