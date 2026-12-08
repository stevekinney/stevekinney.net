<script lang="ts">
  import type { SourceFile } from '$lib/experiments/dropped-files';
  import FileDropZone from '$lib/experiments/file-drop-zone.svelte';

  import { isSessionFile } from './session-files';

  type Props = {
    /** The file being read and how many there are, while reading. */
    progress: { current: number; total: number } | null;
    /** True from the drop until reading finishes, including while a dropped folder is being walked. */
    busy: boolean;
    /** What happened with the last files read, announced once reading finishes. */
    message: string | null;
    /** Why the last files could not be used, shown in red under the zone. */
    error: string | null;
    onFiles: (files: Promise<SourceFile[]>) => void;
  };

  const { progress, busy, message, error, onFiles }: Props = $props();
</script>

<FileDropZone
  title="Drop Claude Code or Codex session files here"
  draggingTitle="Drop to read the session"
  accept=".jsonl"
  keepFile={isSessionFile}
  captureWindowDrops
  {busy}
  progress={progress
    ? `Reading file ${progress.current} of ${progress.total}…`
    : busy
      ? 'Collecting files…'
      : null}
  status={message}
  {error}
  {onFiles}
>
  <ul class="space-y-1">
    <li>
      <span class="font-semibold text-slate-600 dark:text-slate-300">Claude Code:</span>
      <code>~/.claude/<wbr />projects/<wbr />&lt;project&gt;/<wbr />&lt;session&gt;.jsonl</code>.
      Drop the folder with the same name too, to include subagents.
    </li>
    <li>
      <span class="font-semibold text-slate-600 dark:text-slate-300">Codex:</span>
      <code
        >~/.codex/<wbr />sessions/<wbr />&lt;year&gt;/<wbr />&lt;month&gt;/<wbr />&lt;day&gt;/</code
      >.
    </li>
    <li>
      Both folders are hidden. In the macOS file picker, press ⌘⇧. to show them. On Windows,
      <code>~</code> is <code>%USERPROFILE%</code>.
    </li>
  </ul>
</FileDropZone>
