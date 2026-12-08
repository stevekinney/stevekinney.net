import { formatOklch } from './color-math';
import { roleNames } from './roles';
import { designTokenFileNames, generateDesignTokenFiles } from './design-token-files';
import type { Theme } from './generate-theme';
import { generateStylesheet } from './stylesheet';
import type { StylesheetOptions } from './stylesheet';

export const outputFileIds = [
  'stylesheet',
  'primitives',
  'light',
  'dark',
  'resolver',
  'brief',
] as const;
export type OutputFileId = (typeof outputFileIds)[number];

export type OutputFile = {
  id: OutputFileId;
  /** What the picker shows. */
  label: string;
  /** The name a download saves it under. */
  fileName: string;
  /** The file's text. */
  content: string;
  mimeType: string;
  /** Where the file goes in a project, in a sentence. */
  destination: string;
};

export const stylesheetFileName = 'app.css';

const tokensMimeType = 'application/design-tokens+json';

const destinations: Record<OutputFileId, string> = {
  stylesheet:
    'In your global stylesheet, the file that imports Tailwind (often `src/app.css`, `src/index.css`, or `app/globals.css`), replace the `@custom-variant dark` line, the `@theme inline` block, `:root`, and `.dark` with this file. Keep the `@import` lines at the top and the `@layer base` block at the end. It adds a second `@theme` block for the scales, spacing, and type. A sans font other than Geist needs its own `@import`.',
  primitives:
    'Save it where your tools read tokens, such as a `design-tokens/` folder at the project root. It holds the scales, radius, type, and spacing. The two mode files alias into it, so keep the four files together.',
  light:
    'Save it next to `primitives.tokens.json`. Each role is an alias into the primitives where it is exactly a scale step.',
  dark: 'Save it next to `primitives.tokens.json`. It has the same roles as the light file, with dark values.',
  resolver:
    'Save it next to the three token files. It picks between light and dark with a `theme` modifier and names the files by relative path. Tools that read the Design Tokens resolver module use it.',
  brief:
    'Give this brief to the agent implementing the theme. Keep app.css available for the full scales.',
};

const agentBrief = (theme: Theme): string => {
  const { configuration, roles, contrast } = theme;
  const checks = (['light', 'dark'] as const).flatMap((mode) =>
    contrast[mode]
      .filter((pair) => pair.required && !pair.passes)
      .map(
        (pair) => `- ${mode}: ${pair.description}, ${pair.ratio}:1 (needs ${pair.threshold}:1).`,
      ),
  );
  const advisory = (['light', 'dark'] as const).flatMap((mode) =>
    contrast[mode]
      .filter((pair) => !pair.required && !pair.passes && pair.kind === 'text')
      .map(
        (pair) => `- ${mode}: ${pair.description}, ${pair.ratio}:1 (needs ${pair.threshold}:1).`,
      ),
  );
  return [
    '# Theme brief',
    '',
    'Use shadcn/ui Nova components and the existing Tailwind setup. Apply app.css for the complete theme. Use semantic roles for surfaces, text, states, and focus.',
    '',
    `Brand ${theme.brand.hex}. Base radius ${configuration.radius}rem. Spacing unit ${configuration.spacing}rem. Type starts at ${configuration.typeScale.baseSize}rem with a ${configuration.typeScale.ratio} scale ratio.`,
    `Fonts: ${configuration.fonts.sans} for body, ${configuration.fonts.heading} for headings, ${configuration.fonts.mono} for code.`,
    '',
    '| Role | Light | Dark |',
    '| --- | --- | --- |',
    ...roleNames.map(
      (name) =>
        `| ${name} | ${formatOklch(roles.light[name].color)} | ${formatOklch(roles.dark[name].color)} |`,
    ),
    '',
    '## Contrast',
    '',
    ...(checks.length ? checks : ['Every required contrast check passes in both modes.']),
    ...(advisory.length
      ? ['', 'Optional button treatments with insufficient contrast', ...advisory]
      : []),
    '',
  ].join('\n');
};

/** Every file the page offers, in the order the picker lists them. */
export const buildOutputFiles = (
  theme: Theme,
  stylesheetOptions: StylesheetOptions,
): OutputFile[] => {
  const tokenFiles = new Map(generateDesignTokenFiles(theme).map((file) => [file.fileName, file]));
  const tokenContent = (fileName: string): string => tokenFiles.get(fileName)?.content ?? '';
  const tokenFile = (id: OutputFileId, label: string, fileName: string): OutputFile => ({
    id,
    label,
    fileName,
    content: tokenContent(fileName),
    mimeType: tokensMimeType,
    destination: destinations[id],
  });

  return [
    {
      id: 'stylesheet',
      label: 'app.css (Tailwind and shadcn)',
      fileName: stylesheetFileName,
      content: generateStylesheet(theme, stylesheetOptions),
      mimeType: 'text/css',
      destination: destinations.stylesheet,
    },
    tokenFile('primitives', 'primitives.tokens.json', designTokenFileNames.primitives),
    tokenFile('light', 'light.tokens.json', designTokenFileNames.light),
    tokenFile('dark', 'dark.tokens.json', designTokenFileNames.dark),
    {
      ...tokenFile('resolver', 'theme.resolver.json', designTokenFileNames.resolver),
      mimeType: 'application/json',
    },
    {
      id: 'brief',
      label: 'Theme brief for an agent',
      fileName: 'theme-brief.md',
      content: agentBrief(theme),
      mimeType: 'text/markdown',
      destination: destinations.brief,
    },
  ];
};
