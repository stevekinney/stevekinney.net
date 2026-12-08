import type { ExperimentMetadata } from '$lib/experiments/registry';

const formattedDescription =
  'Write or load a `SKILL.md`, set every frontmatter option with best-practice checks as you go, and export it for Claude Code or Codex.';

export const experiment: ExperimentMetadata = {
  title: 'Skill Editor',
  description: formattedDescription.replaceAll('`', ''),
  formattedDescription,
  added: '2026-10-06',
};
