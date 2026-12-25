<script lang="ts">
  /** A setting that goes through a row of fixed values, like the knobs of an oscilloscope. */
  interface Props {
    label: string;
    /** What it is set to now, in words. */
    value: string;
    atStart: boolean;
    atEnd: boolean;
    onstep: (by: 1 | -1) => void;
  }
  let { label, value, atStart, atEnd, onstep }: Props = $props();
</script>

<div class="stepper" role="group" aria-label={label}>
  <span class="label">{label}</span>
  <button class="btn btn-sm" disabled={atStart} aria-label="{label}: less" onclick={() => onstep(-1)}>
    −
  </button>
  <output class="mono">{value}</output>
  <button class="btn btn-sm" disabled={atEnd} aria-label="{label}: more" onclick={() => onstep(1)}>
    +
  </button>
</div>

<style>
  .stepper {
    display: grid;
    grid-template-columns: 1fr 26px 62px 26px;
    align-items: center;
    gap: 4px;
    font-size: 15px;
  }
  .label {
    color: var(--ui-text-dim);
  }
  .btn {
    padding: 0;
    height: 26px;
    justify-content: center;
  }
  output {
    text-align: center;
    font-size: 17px;
  }
</style>
