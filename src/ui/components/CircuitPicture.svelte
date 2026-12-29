<script lang="ts" module>
  /** Pictures wait in line and are drawn one per frame, so a page full of them stays smooth. */
  const line: (() => void)[] = [];
  let busy = false;

  function next(): void {
    const draw = line.shift();
    busy = !!draw;
    if (!draw) return;
    draw();
    requestAnimationFrame(next);
  }

  /** Queue up a picture. Returns how to leave the line. */
  function queue(draw: () => void): () => void {
    line.push(draw);
    if (!busy) {
      busy = true;
      requestAnimationFrame(next);
    }
    return () => {
      const at = line.indexOf(draw);
      if (at >= 0) line.splice(at, 1);
    };
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import type { Lab } from '../../content/lab';
  import type { Circuit } from '../../engine';
  import { atMoment, Picture } from '../bench/picture';
  import { settings } from '../state/settings.svelte';

  interface Props {
    circuit: () => Circuit;
    /** Brings it to the moment to show. */
    moment?: (lab: Lab) => void;
  }
  let { circuit, moment }: Props = $props();

  let canvas: HTMLCanvasElement;
  let seen = $state(false);
  let width = $state(0);

  $effect(() => {
    void settings.data.theme;
    if (!seen || !width) return;
    const [w, h] = [width, canvas.clientHeight];
    return queue(() => {
      // Drawn twice as big at least, and scaled down smoothly: the parts are small here.
      const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d', { alpha: false });
      const { width, height } = canvas;
      const now = atMoment(circuit(), moment);
      if (ctx) new Picture(now.circuit, true).draw(ctx, { width, height, live: now.live });
    });
  });

  onMount(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen = true;
        watch.disconnect();
      },
      { rootMargin: '300px' },
    );
    watch.observe(canvas);
    return () => watch.disconnect();
  });
</script>

<div class="picture" bind:clientWidth={width}><canvas bind:this={canvas} aria-hidden="true"></canvas></div>

<style>
  .picture {
    aspect-ratio: 3 / 2;
    background: var(--c0);
    overflow: hidden;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: auto;
  }
</style>
