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
export type SetupPromptTarget = 'tailwind' | 'tokens';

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
    'In your global stylesheet, the file that imports Tailwind (often `src/app.css`, `src/index.css`, or `app/globals.css`), replace the theme’s `@custom-variant dark`, `@theme inline`, `:root`, and `.dark` rules. Keep the existing imports and `@layer base` rules. Put any Google Fonts import from this file before the Tailwind import. For a custom font stack, load any fonts your app needs.',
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

export const buildSetupPrompt = (
  file: OutputFile,
  target: SetupPromptTarget,
  fontsStylesheet: string | null,
): string => {
  const instructions =
    target === 'tailwind'
      ? [
          'Apply the design theme below to my Tailwind CSS 4 and shadcn/ui project.',
          'Inspect the repository first. Check the installed Tailwind and shadcn versions, find the global CSS entry and dark-mode toggle, and follow the project’s conventions. If this project does not use Tailwind CSS 4 with shadcn-style CSS variables, explain what you found before changing the stack.',
          'Merge the supplied theme into the global CSS entry. Replace the existing definitions for the tokens in the supplied theme and preserve unrelated declarations, imports, plugins, base styles, and the existing dark-mode toggle. Put any supplied Google Fonts import before Tailwind’s import, and deduplicate font loading using the project’s existing mechanism.',
          'Run the project’s relevant checks and verify in both light and dark mode that existing components resolve the new colors, spacing, radius, and fonts. Report the files changed, the checks you ran, and any unresolved issue.',
        ]
      : [
          'Integrate the Design Tokens Community Group 2025.10 theme below into my project.',
          'Inspect the repository first and use its existing framework, file layout, token pipeline, and dark-mode mechanism. Store the supplied document in the project’s existing design-token location. Preserve the primitives and role aliases, and use the light and dark roles for semantic styling in each mode. Connect the generated typography, spacing, and radius to the existing styles alongside the colors.',
          ...(fontsStylesheet
            ? [
                `Load the Google Fonts used by this theme through the project’s existing font-loading mechanism. This stylesheet identifies the selected families and weights. ${fontsStylesheet}`,
              ]
            : []),
          'Run the project’s relevant checks and verify that the token aliases resolve and existing components use the intended values in both modes. Report the files changed, the checks you ran, and any unresolved issue.',
        ];
  const language = target === 'tailwind' ? 'css' : 'json';
  return [...instructions, `## ${file.fileName}\n\n\`\`\`${language}\n${file.content}\`\`\``].join(
    '\n\n',
  );
};
