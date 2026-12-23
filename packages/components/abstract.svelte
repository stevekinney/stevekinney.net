<script lang="ts">
  type Props = {
    /** Says what this introduces, such as "About this lesson". */
    label: string;
    text: string;
  };

  const { label, text }: Props = $props();
</script>

<section class="abstract" aria-label={label}>
  <p class="label" aria-hidden="true">{label}</p>
  <p class="introduction">{text}</p>
</section>

<style>
  .abstract {
    padding-bottom: 44px;
  }

  .label {
    padding: 7px 0 10px;
    font-size: 15px;
    font-weight: 700;
    line-height: 21px;
    color: var(--soft);
  }

  @media (max-width: 899px) {
    .abstract {
      padding-bottom: 30px;
    }
  }
</style>
