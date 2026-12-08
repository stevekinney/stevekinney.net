<script lang="ts">
  import {
    CalendarClock,
    Check,
    CircleAlert,
    CircleCheck,
    Info,
    Mail,
    TriangleAlert,
  } from '@lucide/svelte';

  import { previewStyle } from './display';
  import { bodyClasses, headingClasses, hintClasses } from './field-styles';
  import { familyIsAvailable, familyNames, fontFallbacks } from './font-availability';
  import type { FontFallback } from './font-availability';
  import type { Theme } from './generate-theme';
  import { googleFonts } from './google-fonts';
  import './google-fonts.css';
  import ModeToggle from './mode-toggle.svelte';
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
    { from: 'Tomás Oliveira', subject: 'Notes from the design review', unread: false },
  ];
  const mailboxes = [
    { name: 'Inbox', count: '12', state: 'active' },
    { name: 'Drafts', count: '2', state: 'focused' },
    { name: 'Sent', count: '', state: '' },
    { name: 'Archive', count: '', state: '' },
  ];
  const alerts = [
    {
      name: 'success',
      icon: CircleCheck,
      title: 'Changes saved',
      text: 'Everyone on the thread sees the new subject.',
    },
    {
      name: 'warning',
      icon: TriangleAlert,
      title: 'Your trial ends in three days',
      text: 'Add a payment method to keep your drafts.',
    },
    {
      name: 'info',
      icon: Info,
      title: 'Drafts are kept for thirty days',
      text: 'After that they move to the trash.',
    },
    {
      name: 'destructive',
      icon: CircleAlert,
      title: 'The message could not be sent',
      text: 'Check the address and try again.',
    },
  ] as const;
  const typeSteps = ['xs', 'sm', 'base', 'lg', 'xl'] as const;

  // Which first-choice fonts this device cannot draw. Only a browser can say, so it starts empty.
  let fallbacks = $state.raw<FontFallback[]>([]);
  const sansFont = $derived(theme.configuration.fonts.sans);
  const headingFont = $derived(theme.configuration.fonts.heading);
  const monoFont = $derived(theme.configuration.fonts.mono);
  $effect(() => {
    const lists = [sansFont, headingFont, monoFont];
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return;

    const families = new Set(lists.flatMap(familyNames).map((family) => family.toLowerCase()));
    const requested = googleFonts.filter(({ family }) => families.has(family.toLowerCase()));
    const checkFonts = () => fontFallbacks(lists, (family) => familyIsAvailable(family, context));
    if (requested.length === 0) {
      fallbacks = checkFonts();
      return;
    }

    let current = true;
    fallbacks = [];
    void Promise.allSettled(
      requested.map(({ family }) => document.fonts.load(`400 16px "${family}"`)),
    ).then(() => {
      if (current) fallbacks = checkFonts();
    });
    return () => {
      current = false;
    };
  });
</script>

<section aria-labelledby="preview-heading" class="space-y-4">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <h2 id="preview-heading" class={headingClasses}>Live preview</h2>
    <!-- The pair is taller than the heading. Pulling it in keeps this heading on the same line as
         the one that starts the controls beside it. -->
    <div class="-my-1.5">
      <ModeToggle label="Preview mode" {mode} onchange={onmodechange} />
    </div>
  </div>
  <p class={bodyClasses}>
    A sample app drawn with these tokens, the way shadcn/ui draws its components.
  </p>
  {#each fallbacks as fallback (`${fallback.family}\n${fallback.shown}`)}
    <p class={hintClasses} data-testid="font-fallback">
      <strong class="font-semibold text-slate-800 dark:text-slate-100">{fallback.family}</strong>
      isn’t installed on this device, so the preview shows {fallback.shown} in its place.
    </p>
  {/each}

  <div
    class="stage"
    data-testid="theme-preview"
    data-mode={mode}
    style="{style}; color-scheme: {mode}"
  >
    <!-- Every piece is drawn to the styles of the shadcn/ui component it stands for, so the
         preview shows what an app built on these tokens would look like. -->
    <div class="mock" inert aria-hidden="true">
      <div class="stack">
        <div class="intro">
          <p class="display">Good morning, Sam</p>
          <p class="muted measure">Three replies are waiting, and two drafts are ready to send.</p>
        </div>

        <div class="row">
          <span class="button primary">Compose</span>
          <span class="button secondary">Reply all</span>
          <span class="button outlined">Archive</span>
          <span class="button ghost">Snooze</span>
          <span class="button destructive">Delete</span>
        </div>

        <div class="columns">
          <div class="card">
            <div class="card-header">
              <p class="card-title">New message</p>
              <p class="muted">Send it now, or pick a day.</p>
            </div>
            <div class="card-content fields">
              <div class="field">
                <p class="label">To</p>
                <p class="input placeholder">name@example.com</p>
              </div>
              <div class="field">
                <p class="label">Subject</p>
                <p class="input focused">Quarterly planning</p>
              </div>
              <div class="field invalid">
                <p class="label">Send on</p>
                <p class="input">31 February</p>
                <p class="error-text">Pick a date that exists.</p>
              </div>
            </div>
            <div class="card-footer">
              <span class="button primary">Send</span>
              <span class="button outlined">Save draft</span>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <p class="card-title">Inbox</p>
              <p class="muted">Twelve messages, three replies waiting.</p>
            </div>
            <ul class="card-content list">
              {#each messages as message (message.subject)}
                <li class="message" class:unread={message.unread}>
                  <span class="dot" class:on={message.unread}></span>
                  <span class="message-text">
                    <span class="from">{message.from}</span>
                    <span class="muted">{message.subject}</span>
                  </span>
                </li>
              {/each}
            </ul>
            <div class="card-footer">
              <span class="button outlined">View all</span>
              <span class="muted trailing">4 of 12</span>
            </div>
          </div>
        </div>

        <div class="row">
          <span class="badge solid-primary">New</span>
          <span class="badge solid-secondary">Draft</span>
          <span class="badge outlined">Archived</span>
          <span class="badge solid-success">Delivered</span>
          <span class="badge solid-warning">Expiring</span>
          <span class="badge solid-info">Scheduled</span>
          <span class="badge solid-destructive">Failed</span>
        </div>

        <div class="columns">
          {#each alerts as alert (alert.name)}
            <div class="alert {alert.name}">
              <alert.icon class="alert-icon" />
              <p class="alert-title">{alert.title}</p>
              <p class="alert-description">{alert.text}</p>
            </div>
          {/each}
        </div>

        <div class="columns">
          <div class="sidebar">
            <div class="sidebar-header">
              <span class="sidebar-logo"><Mail /></span>
              <span>Mail</span>
            </div>
            <p class="sidebar-label">Mailboxes</p>
            <ul class="sidebar-menu">
              {#each mailboxes as mailbox (mailbox.name)}
                <li class="sidebar-item {mailbox.state}">
                  <span>{mailbox.name}</span>
                  <span class="sidebar-count">{mailbox.count}</span>
                </li>
              {/each}
            </ul>
          </div>

          <div class="menu">
            <p class="menu-label">Quarterly planning draft</p>
            <p class="menu-item highlighted">Reply <span class="menu-shortcut">R</span></p>
            <p class="menu-item">Forward <span class="menu-shortcut">F</span></p>
            <p class="menu-item">Mark as unread <span class="menu-shortcut">U</span></p>
            <span class="menu-separator"></span>
            <p class="menu-item danger">Delete</p>
          </div>
        </div>

        <div class="columns">
          <div class="card">
            <div class="card-header">
              <p class="card-title">Notifications</p>
              <p class="muted">Choose what reaches you.</p>
            </div>
            <div class="card-content settings">
              <p class="setting">
                <span class="label">Replies to my messages</span>
                <span class="switch on"><span class="thumb"></span></span>
              </p>
              <p class="setting">
                <span class="label">Weekly summary</span>
                <span class="switch"><span class="thumb"></span></span>
              </p>
              <p class="setting leading">
                <span class="checkbox checked"><Check /></span>
                <span class="label">Play a sound</span>
              </p>
              <p class="setting leading">
                <span class="checkbox"></span>
                <span class="label">Show the first line of the message</span>
              </p>
            </div>
          </div>

          <div class="empty">
            <span class="empty-media"><CalendarClock /></span>
            <p class="empty-title">Nothing scheduled</p>
            <p class="muted">Messages you schedule for later show up here.</p>
          </div>
        </div>

        <div class="section">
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

        <div class="section">
          <p class="label">Type scale</p>
          <div>
            {#each typeSteps as step (step)}
              <p
                class="scale-line"
                style="font-size: var(--text-{step}); line-height: var(--text-{step}--line-height)"
              >
                text-{step}
              </p>
            {/each}
          </div>
          <p class="mono">Message ID 4f1c-92ab-77e0</p>
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  .stage {
    --gap: calc(var(--spacing) * 4);
    /* Tailwind's shadow-xs and shadow-sm, which shadcn puts on inputs, outline buttons and cards. */
    --shadow-xs: 0 1px 2px 0 rgb(0 0 0 / 0.05);
    --shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1);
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
    gap: calc(var(--spacing) * 8);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--spacing) * 2);
    align-items: center;
  }
  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: var(--gap);
  }
  .section {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 3);
  }
  /* Only paragraphs inside the preview lose their margin. A bare `p` here would also match the
     description above the frame and take away the gap between the two. */
  .stage p {
    margin: 0;
  }
  /* The page is prerendered light and moves to the visitor's own scheme once it loads. On a dark
     screen that would flash a white panel first, so there the frame waits for the page. */
  @media (prefers-color-scheme: dark) {
    :global(html:not([data-hydrated])) .stage {
      visibility: hidden;
    }
  }
  .intro {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 2);
  }
  .display {
    font-family: var(--font-heading);
    font-size: var(--text-3xl);
    line-height: var(--text-3xl--line-height);
    font-weight: 700;
    letter-spacing: -0.025em;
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

  /* Button: h-9 px-4 rounded-md text-sm font-medium. */
  .button {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    min-height: calc(var(--spacing) * 9);
    padding: 0 calc(var(--spacing) * 4);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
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
  /* Not `.outline`: that is a Tailwind utility, and the site's stylesheet would draw a 1px
     outline in the text color around anything carrying it. */
  .button.outlined {
    border-color: var(--border);
    background: var(--background);
    color: var(--foreground);
    box-shadow: var(--shadow-xs);
  }
  .stage[data-mode='dark'] .button.outlined {
    border-color: var(--input);
    background: color-mix(in oklab, var(--input) 30%, transparent);
  }
  .ghost {
    color: var(--foreground);
    background: transparent;
  }
  .destructive {
    background: var(--destructive);
    color: var(--destructive-foreground);
  }

  /* Field: label, control and message 12px apart. Label: text-sm, leading-none, font-medium. */
  .fields {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 6);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 3);
  }
  .label {
    font-size: var(--text-sm);
    line-height: 1;
    font-weight: 500;
  }
  /* Input: h-9 px-3 rounded-md border-input, transparent with shadow-xs. */
  .input {
    display: flex;
    align-items: center;
    min-height: calc(var(--spacing) * 9);
    padding: calc(var(--spacing) * 1) calc(var(--spacing) * 3);
    border: 1px solid var(--input);
    border-radius: var(--radius-md);
    background: transparent;
    box-shadow: var(--shadow-xs);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
  }
  .stage[data-mode='dark'] .input {
    background: color-mix(in oklab, var(--input) 30%, transparent);
  }
  .input.placeholder {
    color: var(--muted-foreground);
  }
  .input.focused {
    border-color: var(--ring);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
  }
  /* An invalid field turns its label, border and message the destructive color. The glow around
     an invalid input only shows while it has focus, so a resting one has none. */
  .field.invalid .label {
    color: var(--destructive);
  }
  .field.invalid .input {
    border-color: var(--destructive);
  }
  .error-text {
    color: var(--destructive);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
  }

  /* Card: rounded-xl border shadow-sm, 24px of padding and 24px between its parts. */
  .card {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 6);
    padding: calc(var(--spacing) * 6) 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-xl);
    background: var(--card);
    color: var(--card-foreground);
    box-shadow: var(--shadow-sm);
  }
  .card-header {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 2);
    padding: 0 calc(var(--spacing) * 6);
  }
  .card-title {
    font-family: var(--font-heading);
    line-height: 1;
    font-weight: 600;
  }
  .card-content {
    padding: 0 calc(var(--spacing) * 6);
  }
  /* Two cards in a row stretch to one height. The footer takes the slack above it, so a shorter
     card ends on its footer and not on a blank band. */
  .card-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--spacing) * 2);
    margin-top: auto;
    padding: 0 calc(var(--spacing) * 6);
  }
  .trailing {
    margin-left: auto;
  }

  /* Badge: a pill at any radius setting, px-2 py-0.5 text-xs font-medium. */
  .badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    /* The stage lets long tokens break anywhere, which would let a flex row squeeze a badge
       until its one word splits. A badge keeps its width and its label on one line. */
    flex: none;
    white-space: nowrap;
    padding: calc(var(--spacing) * 0.5) calc(var(--spacing) * 2);
    border: 1px solid transparent;
    border-radius: 9999px;
    font-size: var(--text-xs);
    line-height: var(--text-xs--line-height);
    font-weight: 500;
  }
  .solid-primary {
    background: var(--primary);
    color: var(--primary-foreground);
  }
  .solid-secondary {
    background: var(--secondary);
    color: var(--secondary-foreground);
  }
  .badge.outlined {
    border-color: var(--border);
    color: var(--foreground);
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

  /* Alert: rounded-lg border px-4 py-3 text-sm on the card color, with a 16px icon, a medium
     title and a muted description. shadcn ships a default and a destructive alert; success,
     warning and info here are the default one with the icon in their color. */
  .alert {
    display: grid;
    grid-template-columns: calc(var(--spacing) * 4) minmax(0, 1fr);
    column-gap: calc(var(--spacing) * 3);
    row-gap: calc(var(--spacing) * 0.5);
    align-items: start;
    padding: calc(var(--spacing) * 3) calc(var(--spacing) * 4);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--card);
    color: var(--card-foreground);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
  }
  .alert :global(.alert-icon) {
    width: calc(var(--spacing) * 4);
    height: calc(var(--spacing) * 4);
    transform: translateY(2px);
    color: var(--tone);
  }
  .alert-title {
    grid-column: 2;
    font-weight: 500;
    letter-spacing: -0.025em;
  }
  .alert-description {
    grid-column: 2;
    color: var(--muted-foreground);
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
    color: var(--destructive);
  }
  .alert.destructive .alert-description {
    color: color-mix(in oklab, var(--destructive) 90%, transparent);
  }

  /* A list of items: rounded-md rows, a medium title over a muted description. */
  .list {
    list-style: none;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 1);
  }
  .message {
    display: flex;
    gap: calc(var(--spacing) * 2.5);
    align-items: flex-start;
    padding: calc(var(--spacing) * 2) calc(var(--spacing) * 3);
    margin: 0 calc(var(--spacing) * -3);
    border-radius: var(--radius-md);
  }
  .message.unread {
    background: var(--accent);
    color: var(--accent-foreground);
  }
  .message.unread .muted {
    color: inherit;
  }
  .message-text {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 0.5);
    min-width: 0;
  }
  .from {
    font-weight: 500;
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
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

  /* Empty: a dashed rounded-lg box, centered, with its icon on a muted tile. */
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(var(--spacing) * 2);
    padding: calc(var(--spacing) * 8) calc(var(--spacing) * 6);
    border: 1px dashed var(--border);
    border-radius: var(--radius-lg);
    text-align: center;
  }
  .empty-media {
    display: flex;
    align-items: center;
    justify-content: center;
    width: calc(var(--spacing) * 10);
    height: calc(var(--spacing) * 10);
    margin-bottom: calc(var(--spacing) * 2);
    border-radius: var(--radius-lg);
    background: var(--muted);
    color: var(--foreground);
  }
  .empty-media :global(svg) {
    width: calc(var(--spacing) * 6);
    height: calc(var(--spacing) * 6);
  }
  .empty-title {
    font-family: var(--font-heading);
    font-size: var(--text-lg);
    line-height: var(--text-lg--line-height);
    font-weight: 500;
    letter-spacing: -0.025em;
  }

  /* Sidebar: its own surface, text, border, accent and ring. Menu buttons are h-8 rounded-md
     p-2 text-sm; the current one sits on sidebar-accent, and a focused one gets a 2px ring. */
  .sidebar {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 2);
    padding: calc(var(--spacing) * 2);
    border: 1px solid var(--sidebar-border);
    border-radius: var(--radius-lg);
    background: var(--sidebar);
    color: var(--sidebar-foreground);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
  }
  .sidebar-header {
    display: flex;
    align-items: center;
    gap: calc(var(--spacing) * 2);
    padding: calc(var(--spacing) * 2);
    font-weight: 600;
  }
  .sidebar-logo {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: calc(var(--spacing) * 8);
    height: calc(var(--spacing) * 8);
    border-radius: var(--radius-lg);
    background: var(--sidebar-primary);
    color: var(--sidebar-primary-foreground);
  }
  .sidebar-logo :global(svg) {
    width: calc(var(--spacing) * 4);
    height: calc(var(--spacing) * 4);
  }
  .sidebar-label {
    padding: 0 calc(var(--spacing) * 2);
    color: color-mix(in oklab, var(--sidebar-foreground) 70%, transparent);
    font-size: var(--text-xs);
    line-height: var(--text-xs--line-height);
    font-weight: 500;
  }
  .sidebar-menu {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 1);
  }
  .sidebar-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--spacing) * 2);
    min-height: calc(var(--spacing) * 8);
    padding: calc(var(--spacing) * 1.5) calc(var(--spacing) * 2);
    border-radius: var(--radius-md);
  }
  .sidebar-item.active {
    background: var(--sidebar-accent);
    color: var(--sidebar-accent-foreground);
    font-weight: 500;
  }
  .sidebar-item.focused {
    box-shadow: 0 0 0 2px var(--sidebar-ring);
  }
  .sidebar-count {
    font-size: var(--text-xs);
    line-height: var(--text-xs--line-height);
    font-variant-numeric: tabular-nums;
  }

  /* Dropdown menu: bg-popover rounded-md border p-1 shadow-md. Items are rounded-sm px-2 py-1.5
     text-sm, and the one under the pointer sits on accent. */
  .menu {
    align-self: start;
    display: flex;
    flex-direction: column;
    padding: calc(var(--spacing) * 1);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--popover);
    color: var(--popover-foreground);
    box-shadow:
      0 4px 6px -1px rgb(0 0 0 / 0.1),
      0 2px 4px -2px rgb(0 0 0 / 0.1);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
  }
  .menu-label {
    padding: calc(var(--spacing) * 1.5) calc(var(--spacing) * 2);
    font-weight: 500;
  }
  .menu-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--spacing) * 2);
    padding: calc(var(--spacing) * 1.5) calc(var(--spacing) * 2);
    border-radius: var(--radius-sm);
  }
  .menu-item.highlighted {
    background: var(--accent);
    color: var(--accent-foreground);
  }
  .menu-item.danger {
    color: var(--destructive);
  }
  .menu-shortcut {
    color: var(--muted-foreground);
    font-size: var(--text-xs);
    line-height: var(--text-xs--line-height);
    letter-spacing: 0.1em;
  }
  .menu-separator {
    height: 1px;
    margin: calc(var(--spacing) * 1) calc(var(--spacing) * -1);
    background: var(--border);
  }

  /* Settings rows: a label with a switch at the far end, or a checkbox in front of its label. */
  .settings {
    display: flex;
    flex-direction: column;
    gap: calc(var(--spacing) * 4);
  }
  .setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--spacing) * 3);
  }
  .setting.leading {
    justify-content: flex-start;
    gap: calc(var(--spacing) * 2);
  }
  /* Switch: h-[1.15rem] w-8 rounded-full, bg-input when off and bg-primary when on, with a 16px
     thumb in the page color. */
  .switch {
    display: inline-flex;
    flex: none;
    align-items: center;
    width: calc(var(--spacing) * 8);
    height: 1.15rem;
    border: 1px solid transparent;
    border-radius: 9999px;
    background: var(--input);
    box-shadow: var(--shadow-xs);
  }
  .stage[data-mode='dark'] .switch {
    background: color-mix(in oklab, var(--input) 80%, transparent);
  }
  .stage .switch.on {
    background: var(--primary);
  }
  .thumb {
    width: calc(var(--spacing) * 4);
    height: calc(var(--spacing) * 4);
    border-radius: 9999px;
    background: var(--background);
  }
  .stage[data-mode='dark'] .thumb {
    background: var(--foreground);
  }
  .switch.on .thumb {
    transform: translateX(calc(100% - 2px));
  }
  .stage[data-mode='dark'] .switch.on .thumb {
    background: var(--primary-foreground);
  }
  /* Checkbox: size-4 rounded-[4px] border-input shadow-xs; checked, it fills with primary. */
  .checkbox {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: calc(var(--spacing) * 4);
    height: calc(var(--spacing) * 4);
    border: 1px solid var(--input);
    border-radius: 4px;
    box-shadow: var(--shadow-xs);
  }
  .stage[data-mode='dark'] .checkbox {
    background: color-mix(in oklab, var(--input) 30%, transparent);
  }
  .stage .checkbox.checked {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--primary-foreground);
  }
  .checkbox :global(svg) {
    width: 0.875rem;
    height: 0.875rem;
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
    gap: calc(var(--spacing) * 1.5);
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
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    line-height: var(--text-sm--line-height);
    background: var(--muted);
    color: var(--foreground);
    padding: calc(var(--spacing) * 2) calc(var(--spacing) * 3);
    border-radius: var(--radius-md);
  }
</style>
