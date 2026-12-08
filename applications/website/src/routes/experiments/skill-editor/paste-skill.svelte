<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';

  import Button from '$lib/components/button';

  type Props = {
    /** Reads the pasted text. Resolves true when it loaded, so the box can empty. */
    onLoad: (text: string) => Promise<boolean>;
    disabled?: boolean;
  };

  const { onLoad, disabled = false }: Props = $props();

  const id = $props.id();

  const placeholder = '---\nname: release-notes\ndescription: …\n---';

  let text = $state('');

  const load = async (): Promise<void> => {
    if (await onLoad(text)) text = '';
  };
</script>

<details
  class="group rounded-lg border border-slate-200 dark:border-slate-700"
  data-testid="paste-skill"
>
  <summary
    class="focus-visible:outline-primary-600 flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-3 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 dark:text-slate-100 dark:hover:bg-slate-800/60"
  >
    <ChevronRight
      aria-hidden="true"
      class="size-4 flex-none transition-transform group-open:rotate-90"
    />
    Paste a SKILL.md instead
  </summary>
  <div class="space-y-3 border-t border-slate-200 px-4 py-4 dark:border-slate-700">
    <label for="{id}-text" class="block text-sm text-slate-700 dark:text-slate-200">
      Paste the text of a <code>SKILL.md</code>, from a gist, a chat, or a pull request. A code
      fence around it is fine.
    </label>
    <textarea
      id="{id}-text"
      rows="8"
      bind:value={text}
      {disabled}
      spellcheck="false"
      aria-describedby="{id}-privacy"
      {placeholder}
      class="focus-visible:ring-primary-600 dark:focus-visible:ring-primary-400 w-full resize-y rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus-visible:ring-2 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
    ></textarea>
    <p id="{id}-privacy" class="text-sm text-slate-500 dark:text-slate-400">
      What you paste is read in your browser and never sent anywhere.
    </p>
    <Button variant="secondary" {disabled} onclick={load}>Load pasted text</Button>
  </div>
</details>
