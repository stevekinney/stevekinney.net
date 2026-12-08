<script lang="ts">
  import { formatCompactTokenCount as formatTokens } from '$lib/experiments/format';
  import Disclosure from '$lib/experiments/disclosure.svelte';

  import { formatFractionField, formatNumberField, parseFieldText } from './field-parsing';
  import { fieldClasses, hintClasses, labelClasses } from './field-styles';
  import { modelLabel } from './pricing';
  import type { WorkerModel } from './pricing';
  import { ranges } from './scenario';
  import type { NumericField, Scenario } from './scenario';
  import SliderField from './slider-field.svelte';

  type Props = {
    scenario: Scenario;
    models: WorkerModel[];
    onChange: (patch: Partial<Scenario>) => void;
  };

  const { scenario, models, onChange }: Props = $props();

  type FieldSpec = {
    field: NumericField;
    id: string;
    label: string;
    kind: 'tokens' | 'minutes' | 'fraction' | 'whole';
    example: string;
    hint?: string;
  };

  const mainFields: FieldSpec[] = [
    {
      field: 'soloMinutes',
      id: 'solo-minutes',
      label: 'Task minutes in one session',
      kind: 'minutes',
      example: '60',
    },
    {
      field: 'serialFraction',
      id: 'serial-fraction',
      label: 'Serial share',
      kind: 'fraction',
      example: '40% or 0.4',
      hint: 'The part that can’t run in parallel.',
    },
    { field: 'workers', id: 'workers', label: 'Workers', kind: 'whole', example: '4' },
    {
      field: 'integrationMinutes',
      id: 'integration-minutes',
      label: 'Integration minutes per worker',
      kind: 'minutes',
      example: '3',
      hint: 'Reading and reconciling one worker’s report.',
    },
    {
      field: 'sharedTokens',
      id: 'shared-tokens',
      label: 'Shared context every worker reads',
      kind: 'tokens',
      example: '50k',
      hint: 'Shorthand such as 50k or 1.5M works.',
    },
  ];

  const assumptionFields: FieldSpec[] = [
    {
      field: 'spawnTokens',
      id: 'spawn-tokens',
      label: 'Spawn overhead per worker',
      kind: 'tokens',
      example: '20k',
      hint: 'System prompt and tools, before a worker does anything.',
    },
    {
      field: 'uniqueTokens',
      id: 'unique-tokens',
      label: 'Unique work input',
      kind: 'tokens',
      example: '300k',
      hint: 'Split evenly across workers.',
    },
    {
      field: 'outputTokens',
      id: 'output-tokens',
      label: 'Total task output',
      kind: 'tokens',
      example: '20k',
      hint: 'The same total for one session or any number of workers.',
    },
    {
      field: 'reportTokens',
      id: 'report-tokens',
      label: 'Report length per worker',
      kind: 'tokens',
      example: '2k',
      hint: 'The coordinator reads every one.',
    },
  ];

  const formatFor = (kind: FieldSpec['kind']): ((value: number) => string) => {
    if (kind === 'tokens') return formatTokens;
    if (kind === 'fraction') return formatFractionField;

    return formatNumberField;
  };
</script>

{#snippet fields(specs: FieldSpec[])}
  {#each specs as spec (spec.id)}
    <SliderField
      id={spec.id}
      label={spec.label}
      value={scenario[spec.field]}
      range={ranges[spec.field]}
      format={formatFor(spec.kind)}
      parse={(text) => parseFieldText(spec.field, text)}
      onChange={(value) => onChange({ [spec.field]: value })}
      hint={spec.hint}
      example={spec.example}
    />
  {/each}
{/snippet}

<div class="space-y-6">
  <div class="grid gap-x-6 gap-y-5 md:grid-cols-2">
    {@render fields(mainFields)}
  </div>

  <Disclosure summary="Assumptions">
    <div class="grid gap-x-6 gap-y-5 md:grid-cols-2">
      {@render fields(assumptionFields)}
      <div class="min-w-0 space-y-1.5">
        <label for="model" class={labelClasses}>Worker model</label>
        <select
          id="model"
          value={scenario.modelId}
          onchange={(event) => onChange({ modelId: event.currentTarget.value })}
          aria-describedby="model-hint"
          class="{fieldClasses} w-full"
        >
          {#each models as model (model.id)}
            <option value={model.id}>{modelLabel(model)}</option>
          {/each}
        </select>
      </div>
      <div class="min-w-0 space-y-1.5">
        <label for="solo-model" class={labelClasses}>Solo and coordinator model</label>
        <select
          id="solo-model"
          value={scenario.soloModelId ?? ''}
          onchange={(event) => onChange({ soloModelId: event.currentTarget.value || undefined })}
          aria-describedby="model-hint"
          class="{fieldClasses} w-full"
        >
          <option value="">Same as workers</option>
          {#each models as model (model.id)}
            <option value={model.id}>{modelLabel(model)}</option>
          {/each}
        </select>
      </div>
      <p id="model-hint" class="{hintClasses} md:col-span-2">
        Uses uncached API rates. In the fan-out, the coordinator reads all worker reports.
      </p>
    </div>
  </Disclosure>
</div>
