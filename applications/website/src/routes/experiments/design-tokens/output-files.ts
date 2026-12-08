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
  'combined',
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
  combined:
    'Paste it into an agent’s context. It holds the primitives and both modes in one document, so the agent needs no other file.',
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
    tokenFile(
      'combined',
      'theme.tokens.json (one file, for an agent)',
      designTokenFileNames.combined,
    ),
  ];
};
