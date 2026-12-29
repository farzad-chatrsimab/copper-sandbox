<script lang="ts">
  /** What the little signs in a close-up stand for. */
  import { onPaletteChange } from '../../styles/tokens';
  import { drawSign, SIGN, SIGNS, type Sign } from '.';

  interface Props {
    signs: readonly Sign[];
  }
  let { signs }: Props = $props();

  /** The arrow for the current is in all of them. */
  const all = $derived<Sign[]>([...signs.filter((s) => s !== 'current'), 'current']);

  function sign(el: HTMLCanvasElement, which: Sign) {
    const paint = (): void => {
      const k = Math.round(2 * Math.max(1, window.devicePixelRatio || 1));
      el.width = SIGN.w * k;
      el.height = SIGN.h * k;
      const ctx = el.getContext('2d', { alpha: false });
      if (ctx) drawSign(ctx, which, k);
    };
    paint();
    return { destroy: onPaletteChange(paint) };
  }
</script>

<ul aria-label="What is in the picture">
  {#each all as s (s)}
    <li><canvas use:sign={s} aria-hidden="true"></canvas> {SIGNS[s]}</li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 6px 0 2px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    font-size: 15px;
    color: var(--ui-text-dim);
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  canvas {
    flex: none;
    width: 26px;
    height: 18px;
  }
</style>
