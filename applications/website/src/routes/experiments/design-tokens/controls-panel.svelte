<script lang="ts">
  import type { Snippet } from 'svelte';

  import ColorField from './color-field.svelte';
  import { configurationLimits, defaultFontFamilies, harmonyNames } from './configuration';
  import type { Configuration, Harmony } from './configuration';
  import type { ConfigurationActions } from './configuration-actions';
  import { extraColorHex } from './display';
  import ExtraColorControl from './extra-color-control.svelte';
  import { fieldClasses, headingClasses, hintClasses, labelClasses } from './field-styles';
  import FontField from './font-field.svelte';
  import type { Theme } from './generate-theme';
  import RangeField from './range-field.svelte';
  import SemanticOverrides from './semantic-overrides.svelte';

  type Props = {
    configuration: Configuration;
    theme: Theme;
    actions: ConfigurationActions;
    /** The live preview, which sits right after the brand color so a phone shows it next. */
    preview: Snippet;
    /** A way to bring colors in from elsewhere. It closes the colors section. */
    paste?: Snippet;
    /** The sample resets the colors and other settings. */
    start?: Snippet;
    answer?: Snippet<[brandInvalid: boolean]>;
  };

  const { configuration, theme, actions, preview, paste, start, answer }: Props = $props();
  let brandError = $state<string | null>(null);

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
  const anExtraIsOff = $derived(
    configuration.secondary.mode === 'off' || configuration.tertiary.mode === 'off',
  );
</script>

<!--
  One grid holds the controls and the preview. On a wide screen the controls run down the left and
  the preview fills the right. On a narrow one they follow the order of the markup: the brand
  color, the preview, then everything else, so a new color shows its effect without a long scroll.
-->
<form
  class="grid items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]"
  onsubmit={(event) => event.preventDefault()}
  aria-label="Theme controls"
>
  <section aria-labelledby="brand-heading" class="space-y-4 lg:col-start-1 lg:row-start-1">
    <h2 id="brand-heading" class={headingClasses}>Colors</h2>
    <ColorField
      id="brand-color"
      bind:error={brandError}
      label="Brand color"
      value={theme.brand.hex}
      description="Becomes brand-{theme.brand
        .step} and the primary color. Dark mode uses a lighter step."
      onchange={actions.setBrand}
    />

    {@render start?.()}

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
          <p class={hintClasses}>
            Picks the hues of the second and third colors that you have not set by hand.
          </p>
        </div>
      {/if}
      {#if anExtraIsOff}
        <p class={hintClasses}>
          A color that is off has no scale. The chart colors fill in from the common colors.
        </p>
      {/if}
    </div>

    <SemanticOverrides {configuration} {theme} {actions} />
    {@render paste?.()}
  </section>

  <div class="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
    {@render preview()}
  </div>

  <div class="space-y-10 lg:col-start-1 lg:row-start-2">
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
        description="Scales every padding and gap."
        onchange={actions.setSpacing}
      />
    </section>

    <section aria-labelledby="type-heading" class="space-y-4">
      <h2 id="type-heading" class={headingClasses}>Type</h2>
      <p class={hintClasses}>Choose a system font, a Google Font, or your own CSS font stack.</p>
      <FontField
        id="font-sans"
        label="Sans font"
        value={configuration.fonts.sans}
        systemStack={defaultFontFamilies.sans}
        onchange={(value) => actions.setFont('sans', value)}
      />
      <FontField
        id="font-heading"
        label="Heading font"
        value={configuration.fonts.heading}
        systemStack={defaultFontFamilies.heading}
        onchange={(value) => actions.setFont('heading', value)}
      />
      <FontField
        id="font-mono"
        label="Mono font"
        value={configuration.fonts.mono}
        systemStack={defaultFontFamilies.mono}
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
        description="Each step up multiplies the size by this."
        onchange={actions.setTypeRatio}
      />
    </section>
  </div>
  <div class="lg:col-span-2">
    {@render answer?.(brandError !== null)}
  </div>
</form>
