<script lang="ts">
  import Button from '$lib/components/button';
  import Disclosure from '$lib/experiments/disclosure.svelte';

  import ColorField from './color-field.svelte';
  import type { ConfigurationActions } from './configuration-actions';
  import { semanticColorNames } from './configuration';
  import type { Configuration, SemanticColorName } from './configuration';
  import { derivedSemanticHex, semanticFillHex } from './display';
  import { hintClasses } from './field-styles';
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
</script>

<Disclosure summary="Semantic colors">
  <div class="space-y-4">
    <p class={hintClasses}>
      Success, warning, info, and destructive start from green, amber, blue, and red, each leaning a
      few degrees toward the brand. Set one by hand if you need an exact color.
    </p>
    {#each semanticColorNames as name (name)}
      {@const overridden = configuration.semanticOverrides[name] !== undefined}
      <div class="space-y-2">
        <ColorField
          id="semantic-{name}"
          label="{titles[name]} color"
          value={semanticFillHex(theme, name)}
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
</Disclosure>
