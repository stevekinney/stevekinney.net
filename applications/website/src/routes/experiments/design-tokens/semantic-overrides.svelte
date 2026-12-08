<script lang="ts">
  import Button from '$lib/components/button';

  import ColorField from './color-field.svelte';
  import type { ConfigurationActions } from './configuration-actions';
  import { semanticColorNames } from './configuration';
  import type { Configuration, SemanticColorName } from './configuration';
  import { derivedSemanticHex, semanticFillHex } from './display';
  import type { Theme } from './generate-theme';

  type Props = {
    configuration: Configuration;
    theme: Theme;
    actions: Pick<ConfigurationActions, 'setSemanticOverride'>;
  };

  const { configuration, theme, actions }: Props = $props();

  const titles: Record<SemanticColorName, string> = {
    success: 'Success',
    warning: 'Warning',
    info: 'Info',
    destructive: 'Destructive',
  };
  const conventions: Record<SemanticColorName, string> = {
    success: 'green',
    warning: 'amber',
    info: 'blue',
    destructive: 'red',
  };
</script>

<details class="space-y-4">
  <summary
    class="cursor-pointer text-sm font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
  >
    Semantic colors
  </summary>
  <p class="text-sm text-slate-600 dark:text-slate-300">
    Each starts from its conventional hue and leans a few degrees toward the brand. Set one by hand
    if you need an exact color.
  </p>
  <div class="space-y-4">
    {#each semanticColorNames as name (name)}
      {@const overridden = configuration.semanticOverrides[name] !== undefined}
      <div class="space-y-2">
        <ColorField
          id="semantic-{name}"
          label="{titles[name]} color"
          value={semanticFillHex(theme, name)}
          description={overridden
            ? 'Set by hand.'
            : `Derived from ${conventions[name]}, nudged toward your brand.`}
          onchange={(hex) => actions.setSemanticOverride(name, hex)}
        />
        {#if overridden}
          <Button
            variant="secondary"
            size="small"
            onclick={() => actions.setSemanticOverride(name, null)}
          >
            Reset {titles[name].toLowerCase()} to {derivedSemanticHex(theme, name)}
          </Button>
        {/if}
      </div>
    {/each}
  </div>
</details>
