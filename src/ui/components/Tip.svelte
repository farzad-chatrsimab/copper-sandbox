<script lang="ts">
  /** A tooltip beside the pointer on a canvas: on whichever side of it there is room. */
  interface Props {
    x: number;
    y: number;
    /** The size of what it lies on. */
    width: number;
    height: number;
    /** A live reading, on top of the text. */
    reading?: string;
    text: string;
  }
  let { x, y, width, height, reading = '', text }: Props = $props();

  const MAX = 340;
  const left = $derived(x + 14 + MAX > width && x > width / 2);
  const above = $derived(y + 130 > height && y > height / 2);
</script>

<div
  class="tip"
  style:max-width="min({MAX}px, {Math.max(120, left ? x - 14 : width - x - 20)}px)"
  style:left={left ? null : `${x + 14}px`}
  style:right={left ? `${width - x + 10}px` : null}
  style:top={above ? null : `${y + 18}px`}
  style:bottom={above ? `${height - y + 10}px` : null}
  role="tooltip"
>
  {#if reading}<b class="reading mono">{reading}</b>{/if}
  {text}
</div>

<style>
  .tip {
    position: absolute;
    width: max-content;
    padding: 4px 8px;
    background: var(--c0);
    color: var(--ui-text);
    border: 2px solid var(--ui-border);
    font-size: 16px;
    pointer-events: none;
    z-index: 5;
    box-shadow: 3px 3px 0 0 rgb(0 0 0 / 0.5);
  }
  .reading {
    display: block;
    font-size: 19px;
    color: var(--ui-ok);
  }
</style>
