<script lang="ts">
  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';

  import { skillVerdict, targetNames } from './skill-document';
  import type { SkillIssue, Target } from './skill-document';

  type Props = {
    target: Target;
    issues: readonly SkillIssue[];
    /** What this target's export leaves out. */
    notWritten: readonly string[];
    /** Frontmatter keys neither tool reads, written back unchanged. */
    kept: readonly string[];
    /** Nothing has been written yet, so there is nothing to call ready. */
    blank?: boolean;
    /** The skill's folder, for the step that says where to save it. */
    directory: string;
    /** An edit hasn't been checked yet. */
    checking?: boolean;
    /** How many files the export writes. */
    fileCount?: number;
  };

  const {
    target,
    issues,
    notWritten,
    kept,
    blank = false,
    directory,
    checking = false,
    fileCount = 1,
  }: Props = $props();

  const verdict = $derived(skillVerdict(target, issues, blank, directory, fileCount));

  // "Nothing to check yet" over a list of warnings about the empty form would say two things.
  const listed = $derived(
    blank && !issues.some((issue) => issue.severity === 'error') ? [] : issues,
  );

  /** Keys and file names as code: `a`, `b`, and `c`. */
  const asCode = (items: readonly string[]): string =>
    items.map((item) => `\`${item}\``).join(', ');
</script>

<VerdictPanel {verdict} label="Verdict" busy={checking}>
  {#if listed.length > 0}
    <ul class="space-y-1.5 text-sm" data-testid="verdict-issues">
      {#each listed as issue, index (index)}
        <li
          class={[
            '[overflow-wrap:anywhere]',
            issue.severity === 'error'
              ? 'text-red-800 dark:text-red-300'
              : 'text-amber-900 dark:text-amber-200',
          ]}
        >
          <span class="font-semibold"
            >{issue.severity === 'error'
              ? 'Error'
              : issue.severity === 'warning'
                ? 'Warning'
                : 'Tip'}:</span
          >
          <CodeText text={issue.message} />
        </li>
      {/each}
    </ul>
  {/if}

  {#if notWritten.length > 0}
    <p
      class="text-base [overflow-wrap:anywhere] text-slate-700 dark:text-slate-300"
      data-testid="not-written"
    >
      <span class="font-semibold">Not written for {targetNames[target]}:</span>
      <CodeText text={asCode(notWritten)} />. The editor keeps {notWritten.length === 1
        ? 'it'
        : 'them'} for when you switch back.
    </p>
  {/if}
  {#if kept.length > 0}
    <p
      class="text-base [overflow-wrap:anywhere] text-slate-700 dark:text-slate-300"
      data-testid="kept-keys"
    >
      <span class="font-semibold">Kept as-is:</span>
      <CodeText text={asCode(kept)} />. Neither tool reads {kept.length === 1
        ? 'this key'
        : 'these keys'}, and both exports write {kept.length === 1 ? 'it' : 'them'} back unchanged.
    </p>
  {/if}
</VerdictPanel>
