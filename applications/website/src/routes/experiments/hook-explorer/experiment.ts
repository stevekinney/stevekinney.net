import type { ExperimentMetadata } from '$lib/experiments/registry';

const formattedDescription =
  'See what every Claude Code and Codex hook event receives on `stdin` and can print on `stdout`, then check a payload of your own against it.';

export const experiment: ExperimentMetadata = {
  title: 'Hook Explorer',
  description: formattedDescription.replaceAll('`', ''),
  formattedDescription,
  added: '2026-10-06',
};
