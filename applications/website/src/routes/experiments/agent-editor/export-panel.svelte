<script lang="ts">
  import ExportBlock from '$lib/experiments/export-block.svelte';

  import { installFolders } from './document';
  import type { Target } from './document';

  type Props = {
    target: Target;
    fileName: string;
    text: string;
    errors: number;
    disabled: boolean;
    onDownload: () => void;
    onCopy: () => Promise<boolean>;
  };

  const { target, fileName, text, errors, disabled, onDownload, onCopy }: Props = $props();
</script>

<section aria-labelledby="export-heading" class="max-w-3xl space-y-4">
  <div class="space-y-1">
    <h2 id="export-heading" class="text-xl font-bold text-balance text-slate-900 dark:text-white">
      Export
    </h2>
    <p class="text-base [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300">
      Save it as <code>{installFolders[target]}{fileName}</code> in your project{#if target === 'claude'},
        or in <code>~/.claude/agents/</code> to use it in every project{/if}.
      {#if errors > 0}
        It still has {errors === 1 ? 'an error' : `${errors} errors`}, listed in the checks above,
        but you can export it anyway.
      {/if}
    </p>
  </div>

  <ExportBlock {fileName} {text} {disabled} {onDownload} {onCopy} />
</section>
