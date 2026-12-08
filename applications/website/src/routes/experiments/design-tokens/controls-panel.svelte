<script lang="ts">
  import { RotateCcw } from '@lucide/svelte';

  import Button from '$lib/components/button';

  import ColorField from './color-field.svelte';
  import { configurationLimits, defaultFontFamilies, harmonyNames } from './configuration';
  import type { Configuration, Harmony } from './configuration';
  import type { ConfigurationActions } from './configuration-actions';
  import { extraColorHex } from './display';
  import ExtraColorControl from './extra-color-control.svelte';
  import { bodyClasses, fieldClasses, headingClasses, labelClasses } from './field-styles';
  import FontField from './font-field.svelte';
  import type { Theme } from './generate-theme';
  import RangeField from './range-field.svelte';
  import SemanticOverrides from './semantic-overrides.svelte';

  type Props = {
    configuration: Configuration;
    theme: Theme;
    actions: ConfigurationActions;
  };

  const { configuration, theme, actions }: Props = $props();

  const harmonyLabels: Record<Harmony, string> = {
    analogous: 'Analogous (30° either side)',
    complementary: 'Complementary (opposite, and a neighbor)',
    'split-complementary': 'Split-complementary (150° and 210°)',
    triadic: 'Triadic (120° and 240°)',
  };

  const percent = (value: number): string => `${Math.round(value * 100)}%`;
  const remAndPixels = (value: number): string =>
    `${Number(value.toFixed(4))} rem (${Number((value * 16).toFixed(2))} px)`;
  const extrasOn = $derived(
    configuration.secondary.mode !== 'off' || configuration.tertiary.mode !== 'off',
  );
</script>

<form class="space-y-8" onsubmit={(event) => event.preventDefault()} aria-label="Theme controls">
  <section aria-labelledby="brand-heading" class="space-y-4">
    <h2 id="brand-heading" class={headingClasses}>Brand color</h2>
    <ColorField
      id="brand-color"
      label="Brand color"
      value={theme.brand.hex}
      description="Paste hex with or without the #. This exact color becomes brand-{theme.brand
        .step} and your primary color in light mode. Dark mode uses a lighter step of the same scale."
      onchange={actions.setBrand}
    />

    <div class="space-y-5">
      <ExtraColorControl
        id="secondary-color"
        label="Second brand color"
        extra={configuration.secondary}
        hex={extraColorHex(theme.scales.brandSecondary)}
        onchange={(next) => actions.setExtraColor('secondary', next)}
      />
      <ExtraColorControl
        id="tertiary-color"
        label="Third brand color"
        extra={configuration.tertiary}
        hex={extraColorHex(theme.scales.brandTertiary)}
        onchange={(next) => actions.setExtraColor('tertiary', next)}
      />

      {#if extrasOn}
        <div class="space-y-1.5">
          <label for="harmony" class={labelClasses}>Harmony</label>
          <select
            id="harmony"
            class="{fieldClasses} w-full"
            value={configuration.harmony}
            onchange={(event) => actions.setHarmony(event.currentTarget.value as Harmony)}
          >
            {#each harmonyNames as name (name)}
              <option value={name}>{harmonyLabels[name]}</option>
            {/each}
          </select>
          <p class={bodyClasses}>
            Picks the hues of the second and third colors that you have not set by hand.
          </p>
        </div>
      {/if}
    </div>

    <SemanticOverrides {configuration} {theme} {actions} />
  </section>

  <section aria-labelledby="shape-heading" class="space-y-4">
    <h2 id="shape-heading" class={headingClasses}>Neutral, shape, and spacing</h2>
    <RangeField
      id="neutral-tint"
      label="Neutral tint"
      value={configuration.neutralTint}
      minimum={configurationLimits.neutralTint.minimum}
      maximum={configurationLimits.neutralTint.maximum}
      step={0.05}
      format={percent}
      description="How far the grays lean toward the brand. 0% is pure gray."
      onchange={actions.setNeutralTint}
    />
    <RangeField
      id="radius"
      label="Corner radius"
      value={configuration.radius}
      minimum={configurationLimits.radius.minimum}
      maximum={configurationLimits.radius.maximum}
      step={0.025}
      format={remAndPixels}
      description="shadcn’s --radius. Every other radius is a multiple of it."
      onchange={actions.setRadius}
    />
    <RangeField
      id="spacing"
      label="Spacing base"
      value={configuration.spacing}
      minimum={configurationLimits.spacing.minimum}
      maximum={configurationLimits.spacing.maximum}
      step={0.01}
      format={remAndPixels}
      description="Tailwind’s --spacing. Every p-4 and gap-2 is a multiple of it."
      onchange={actions.setSpacing}
    />
  </section>

  <section aria-labelledby="type-heading" class="space-y-4">
    <h2 id="type-heading" class={headingClasses}>Type</h2>
    <FontField
      id="font-sans"
      label="Sans font"
      value={configuration.fonts.sans}
      description="A CSS font-family list. The default is {defaultFontFamilies.sans}."
      onchange={(value) => actions.setFont('sans', value)}
    />
    <FontField
      id="font-heading"
      label="Heading font"
      value={configuration.fonts.heading}
      onchange={(value) => actions.setFont('heading', value)}
    />
    <FontField
      id="font-mono"
      label="Mono font"
      value={configuration.fonts.mono}
      onchange={(value) => actions.setFont('mono', value)}
    />
    <RangeField
      id="type-base-size"
      label="Type base size"
      value={configuration.typeScale.baseSize}
      minimum={configurationLimits.typeBaseSize.minimum}
      maximum={configurationLimits.typeBaseSize.maximum}
      step={0.0625}
      format={remAndPixels}
      description="The size of text-base."
      onchange={actions.setTypeBaseSize}
    />
    <RangeField
      id="type-ratio"
      label="Type scale ratio"
      value={configuration.typeScale.ratio}
      minimum={configurationLimits.typeRatio.minimum}
      maximum={configurationLimits.typeRatio.maximum}
      step={0.001}
      format={(value) => value.toFixed(3)}
      description="Each step up multiplies the size by this. 1.067 is tight, 1.5 is dramatic."
      onchange={actions.setTypeRatio}
    />
  </section>

  <Button variant="secondary" icon={RotateCcw} onclick={actions.reset}>Reset to defaults</Button>
</form>
