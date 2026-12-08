<script lang="ts">
  import type { Theme } from './generate-theme';
  import PaleBrandWarning from './pale-brand-warning.svelte';
  import { previewStyle } from './display';
  import { bodyClasses, headingClasses } from './field-styles';
  import type { ThemeMode } from './roles';

  type Props = {
    theme: Theme;
    mode: ThemeMode;
    onmodechange: (mode: ThemeMode) => void;
  };

  const { theme, mode, onmodechange }: Props = $props();

  const style = $derived(previewStyle(theme, mode));
  const messages = [
    { from: 'Priya Raman', subject: 'Quarterly planning draft', unread: true },
    { from: 'Dev Patel', subject: 'Re: Invoice 2214', unread: true },
    { from: 'Maria Chen', subject: 'Lunch on Thursday?', unread: false },
  ];
  const alerts = [
    { name: 'success', label: 'Success', text: 'Your changes were saved.' },
    { name: 'warning', label: 'Warning', text: 'Your trial ends in three days.' },
    { name: 'info', label: 'Info', text: 'Drafts are kept for thirty days.' },
    { name: 'destructive', label: 'Destructive', text: 'The message could not be sent.' },
  ] as const;
  const typeSteps = ['xs', 'sm', 'base', 'lg', 'xl'] as const;
</script>

<section aria-labelledby="preview-heading" class="space-y-4">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <h2 id="preview-heading" class={headingClasses}>Live preview</h2>
    <fieldset class="flex items-center gap-4">
      <legend class="sr-only">Preview mode</legend>
      {#each ['light', 'dark'] as const as option (option)}
        <label
          class="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-100"
        >
          <input
            type="radio"
            name="preview-mode"
            value={option}
            checked={mode === option}
            onchange={() => onmodechange(option)}
            class="focus-visible:outline-primary-600 dark:focus-visible:outline-primary-400 accent-primary-600 dark:accent-primary-400 size-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
          />
          {option === 'light' ? 'Light' : 'Dark'}
        </label>
      {/each}
    </fieldset>
  </div>
  <p class={bodyClasses}>
    A preview of the tokens, drawn with plain markup. These are not shadcn components. It follows
    its own light and dark setting, not this site’s. Fonts that are not installed on your device
    fall back to the next family in the list.
  </p>

  <PaleBrandWarning {theme} {mode} />

  <div
    class="stage"
    data-testid="theme-preview"
    data-mode={mode}
    style="{style}; color-scheme: {mode}"
  >
    <div class="mock" inert aria-hidden="true">
      <div class="stack">
        <div>
          <p class="display">Display heading</p>
          <p class="muted measure">
            Body text in the sans font, with muted text for supporting detail. The spacing base sets
            every gap here.
          </p>
        </div>

        <div class="row">
          <span class="button primary">Primary</span>
          <span class="button secondary">Secondary</span>
          <span class="button outline">Outline</span>
          <span class="button ghost">Ghost</span>
          <span class="button destructive">Delete</span>
        </div>

        <div class="field">
          <p class="label">Subject</p>
          <p class="input invalid">Quarterly planning draft</p>
          <p class="error-text">Couldn’t save. A message with that subject already exists.</p>
        </div>

        <div class="field">
          <p class="label">Focus ring sample</p>
          <p class="input focused">Focused field</p>
        </div>

        <div class="card">
          <p class="card-title">Weekly summary</p>
          <p class="muted">Twelve messages, three replies waiting.</p>
          <div class="row">
            <span class="button primary">Open inbox</span>
            <span class="button secondary">Snooze</span>
          </div>
        </div>

        <div class="row">
          <span class="badge solid-primary">Primary</span>
          <span class="badge solid-secondary">Secondary</span>
          <span class="badge solid-success">Success</span>
          <span class="badge solid-warning">Warning</span>
          <span class="badge solid-info">Info</span>
          <span class="badge solid-destructive">Destructive</span>
        </div>

        <div class="stack tight">
          {#each alerts as alert (alert.name)}
            <div class="alert {alert.name}">
              <span class="badge solid-{alert.name}">{alert.label}</span>
              <span>{alert.text}</span>
            </div>
          {/each}
        </div>

        <div class="columns">
          <div class="card">
            <p class="card-title">Inbox</p>
            <ul class="list">
              {#each messages as message (message.subject)}
                <li class="message" class:unread={message.unread}>
                  <span class="dot" class:on={message.unread}></span>
                  <span class="grow">
                    <span class="from">{message.from}</span>
                    <span class="muted">{message.subject}</span>
                  </span>
                </li>
              {/each}
            </ul>
          </div>
          <div class="card empty">
            <p class="card-title">Inbox, empty</p>
            <p class="muted">You are all caught up. New messages show up here.</p>
          </div>
        </div>

        <div>
          <p class="label">Chart colors</p>
          <div class="chart">
            {#each [1, 2, 3, 4, 5] as number (number)}
              <div class="bar-cell">
                <div
                  class="bar chart-{number}"
                  style="height: calc(var(--spacing) * {6 + number * 4})"
                ></div>
                <span class="muted small">Chart {number}</span>
              </div>
            {/each}
          </div>
        </div>

        <div>
          <p class="label">Type scale</p>
          {#each typeSteps as step (step)}
            <p
              class="scale-line"
              style="font-size: var(--text-{step}); line-height: var(--text-{step}--line-height)"
            >
              text-{step}
            </p>
          {/each}
          <p class="mono">git commit -m "Add the theme"</p>
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  .stage {
    --gap: calc(var(--spacing) * 4);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--background);
    color: var(--foreground);
    font-family: var(--font-sans);
    font-size: var(--text-base);
    line-height: var(--text-base--line-height);
    padding: calc(var(--spacing) * 6);
    overflow-wrap: anywhere;
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 5);
  }
  .stack.tight {
    gap: calc(var(--spacing) * 2);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--spacing) * 2);
    align-items: center;
  }
  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--gap);
  }
  /* Only paragraphs inside the preview lose their margin. A bare `p` here would also match the
     description above the frame and take away the gap between the two. */
  .stage p {
    margin: 0;
  }
  .display {
    font-family: var(--font-heading);
    font-size: var(--text-3xl);
    line-height: var(--text-3xl--line-height);
    font-weight: 700;
  }
  .card-title {
    font-family: var(--font-heading);
    font-size: var(--text-lg);
    line-height: var(--text-lg--line-height);
    font-weight: 600;
  }
  .muted {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
  }
  /* Running text stops at a readable line length however wide the preview is. */
  .measure {
    max-width: 52ch;
  }
  .small {
    font-size: var(--text-xs);
    line-height: var(--text-xs--line-height);
  }
  .label {
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
    font-weight: 500;
    margin-bottom: calc(var(--spacing) * 1.5);
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-height: calc(var(--spacing) * 9);
    padding: 0 calc(var(--spacing) * 4);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    font-size: var(--text-sm);
    font-weight: 500;
    white-space: nowrap;
  }
  .primary {
    background: var(--primary);
    color: var(--primary-foreground);
  }
  .secondary {
    background: var(--secondary);
    color: var(--secondary-foreground);
  }
  .outline {
    border-color: var(--border);
    background: var(--background);
    color: var(--foreground);
  }
  .ghost {
    color: var(--foreground);
    background: transparent;
  }
  .destructive {
    background: var(--destructive);
    color: var(--destructive-foreground);
  }
  .input {
    min-height: calc(var(--spacing) * 9);
    display: flex;
    align-items: center;
    padding: 0 calc(var(--spacing) * 3);
    border: 1px solid var(--input);
    border-radius: var(--radius-lg);
    background: var(--background);
    font-size: var(--text-sm);
  }
  .input.invalid {
    border-color: var(--destructive);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--destructive) 25%, transparent);
  }
  .input.focused {
    border-color: var(--ring);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
  }
  .error-text {
    margin-top: calc(var(--spacing) * 1.5);
    color: var(--foreground);
    font-size: var(--text-sm);
    border-left: 3px solid var(--destructive);
    padding-left: calc(var(--spacing) * 2);
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 3);
    padding: calc(var(--spacing) * 5);
    border: 1px solid var(--border);
    border-radius: var(--radius-xl);
    background: var(--card);
    color: var(--card-foreground);
  }
  .card.empty {
    border-style: dashed;
    background: var(--muted);
    color: var(--muted-foreground);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    /* The stage lets long tokens break anywhere, which would let a flex row squeeze a badge
       until its one word splits. A badge keeps its width and its label on one line. */
    flex: none;
    white-space: nowrap;
    padding: calc(var(--spacing) * 0.5) calc(var(--spacing) * 2.5);
    border-radius: var(--radius-4xl);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .solid-primary {
    background: var(--primary);
    color: var(--primary-foreground);
  }
  .solid-secondary {
    background: var(--secondary);
    color: var(--secondary-foreground);
  }
  .solid-success {
    background: var(--success);
    color: var(--success-foreground);
  }
  .solid-warning {
    background: var(--warning);
    color: var(--warning-foreground);
  }
  .solid-info {
    background: var(--info);
    color: var(--info-foreground);
  }
  .solid-destructive {
    background: var(--destructive);
    color: var(--destructive-foreground);
  }
  /* A status row is a square block with a straight bar down its left edge. A thick left border
     on a rounded box bends around both corners, so these rows take no radius. */
  .alert {
    display: flex;
    align-items: center;
    gap: calc(var(--spacing) * 3);
    padding: calc(var(--spacing) * 3) calc(var(--spacing) * 4);
    border-left: 3px solid var(--tone);
    background: color-mix(in oklab, var(--tone) 8%, var(--card));
    color: var(--card-foreground);
    font-size: var(--text-sm);
  }
  .alert.success {
    --tone: var(--success);
  }
  .alert.warning {
    --tone: var(--warning);
  }
  .alert.info {
    --tone: var(--info);
  }
  .alert.destructive {
    --tone: var(--destructive);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 2);
  }
  .message {
    display: flex;
    gap: calc(var(--spacing) * 2);
    align-items: flex-start;
    padding: calc(var(--spacing) * 2);
    border-radius: var(--radius-md);
  }
  .message.unread {
    background: var(--accent);
    color: var(--accent-foreground);
  }
  .message.unread .muted {
    color: inherit;
  }
  .grow {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .from {
    font-weight: 600;
    font-size: var(--text-sm);
  }
  .dot {
    width: calc(var(--spacing) * 2);
    height: calc(var(--spacing) * 2);
    margin-top: calc(var(--spacing) * 1.5);
    border-radius: 9999px;
    border: 1px solid var(--muted-foreground);
    flex: none;
  }
  .dot.on {
    background: var(--primary);
    border-color: var(--primary);
  }
  .chart {
    display: flex;
    gap: calc(var(--spacing) * 3);
    align-items: flex-end;
  }
  .bar-cell {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 1);
    align-items: stretch;
    text-align: center;
  }
  .bar {
    border-radius: var(--radius-sm);
  }
  .chart-1 {
    background: var(--chart-1);
  }
  .chart-2 {
    background: var(--chart-2);
  }
  .chart-3 {
    background: var(--chart-3);
  }
  .chart-4 {
    background: var(--chart-4);
  }
  .chart-5 {
    background: var(--chart-5);
  }
  .scale-line {
    font-family: var(--font-heading);
  }
  .mono {
    margin-top: calc(var(--spacing) * 3);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    background: var(--muted);
    color: var(--foreground);
    padding: calc(var(--spacing) * 2) calc(var(--spacing) * 3);
    border-radius: var(--radius-md);
  }
</style>
