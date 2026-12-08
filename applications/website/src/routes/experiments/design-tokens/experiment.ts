import type { ExperimentMetadata } from '$lib/experiments/registry';

const formattedDescription =
  'Pick a brand color and get a starter token set for a `Tailwind CSS 4` and `shadcn/ui` app: color scales, light and dark roles checked for contrast, radius, type, and spacing, as a stylesheet and as Design Tokens files.';

export const experiment: ExperimentMetadata = {
  title: 'Design Token Generator',
  description: formattedDescription.replaceAll('`', ''),
  formattedDescription,
  added: '2026-12-07',
};
