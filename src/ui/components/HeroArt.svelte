<script lang="ts">
  /**
   * The start-menu illustration: a battery, a resistor and an LED on a little breadboard,
   * with current dots running round the loop. Drawn at 64×30 art pixels and scaled up with
   * nearest-neighbour filtering for crisp pixels.
   */
  import { onMount } from 'svelte';
  import { drawText } from '../../assets/font3x5';
  import { SLOT } from '../../styles/palette';
  import { color, onPaletteChange } from '../../styles/tokens';

  interface Props {
    scale?: number;
    animate?: boolean;
  }

  let { scale = 6, animate = true }: Props = $props();

  const W = 64;
  const H = 30;
  let canvas: HTMLCanvasElement;

  /** The loop the current takes, as corner points: battery +, rail, resistor, LED, rail, battery −. */
  const LOOP: [number, number][] = [
    [7, 9],
    [7, 2],
    [27, 2],
    [27, 7],
    [31, 7],
    [31, 13],
    [43, 13],
    [43, 19],
    [47, 19],
    [47, 22],
    [53, 22],
    [53, 9],
    [56, 9],
    [56, 1],
    [11, 1],
    [11, 4],
    [11, 9],
  ];

  /** Every pixel along the loop, in order. */
  const PATH: [number, number][] = (() => {
    const out: [number, number][] = [];
    for (let i = 0; i < LOOP.length - 1; i++) {
      const [x0, y0] = LOOP[i]!;
      const [x1, y1] = LOOP[i + 1]!;
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 0; k < n; k++) {
        out.push([x0 + Math.sign(x1 - x0) * k, y0 + Math.sign(y1 - y0) * k]);
      }
    }
    return out;
  })();

  onMount(() => {
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    let frame = 0;
    let raf = 0;
    let last = 0;

    function draw(): void {
      const c = (i: number) => color(i);
      const px = (x: number, y: number, w = 1, h = 1) => ctx.fillRect(x, y, w, h);

      // The cutting mat and its grid.
      ctx.fillStyle = c(SLOT.MAT);
      px(0, 0, W, H);
      ctx.fillStyle = c(SLOT.GRID);
      for (let x = 2; x < W; x += 6) px(x, 0, 1, H);
      for (let y = 3; y < H; y += 6) px(0, y, W, 1);

      // The breadboard: rails, holes and the channel down the middle.
      ctx.fillStyle = c(SLOT.STEEL);
      px(25, 6, 36, 22);
      ctx.fillStyle = c(SLOT.BONE);
      px(24, 5, 36, 22);
      ctx.fillStyle = c(SLOT.BRICK);
      px(25, 6, 34, 1);
      ctx.fillStyle = c(SLOT.SKY);
      px(25, 10, 34, 1);
      ctx.fillStyle = c(SLOT.FOG);
      px(24, 17, 36, 1);
      ctx.fillStyle = c(SLOT.STEEL);
      for (let x = 27; x < 59; x += 2) {
        for (const y of [7, 9, 12, 14, 16, 19, 21, 23, 25]) px(x, y);
      }

      // Jumper wires: red to the + rail, blue back from the − rail.
      ctx.fillStyle = c(SLOT.BRICK);
      px(7, 2, 1, 8);
      px(7, 2, 21, 1);
      px(27, 2, 1, 6);
      px(27, 7, 5, 1);
      px(31, 7, 1, 6);
      ctx.fillStyle = c(SLOT.SKY);
      px(53, 9, 1, 14);
      px(53, 9, 4, 1);
      px(56, 1, 1, 9);
      px(11, 1, 46, 1);
      px(11, 1, 1, 9);

      // The resistor: blue metal-film body with orange, orange, brown, gold bands (330 Ω).
      ctx.fillStyle = c(SLOT.STEEL);
      px(31, 13, 13, 1);
      ctx.fillStyle = c(SLOT.SKY);
      px(34, 12, 7, 3);
      ctx.fillStyle = c(SLOT.COPPER);
      px(35, 12, 1, 3);
      px(36, 12, 1, 3);
      ctx.fillStyle = c(SLOT.BROWN);
      px(37, 12, 1, 3);
      ctx.fillStyle = c(SLOT.AMBER);
      px(39, 12, 1, 3);

      // The LED's legs, then its dome, glowing.
      ctx.fillStyle = c(SLOT.STEEL);
      px(43, 13, 1, 7);
      px(43, 19, 5, 1);
      px(47, 19, 1, 4);
      px(47, 22, 6, 1);
      const glow = 0.55 + 0.25 * Math.sin(frame / 3);
      ctx.fillStyle = c(SLOT.AMBER);
      ctx.globalAlpha = glow * 0.5;
      px(42, 13, 7, 7);
      ctx.globalAlpha = 1;
      ctx.fillStyle = c(SLOT.BRICK);
      px(44, 14, 3, 5);
      px(43, 15, 5, 3);
      ctx.fillStyle = c(SLOT.BONE);
      px(44, 15, 1, 1);

      // The battery: a copper top, of course.
      ctx.fillStyle = c(SLOT.STEEL);
      px(6, 9, 3, 2);
      px(10, 9, 3, 2);
      ctx.fillStyle = c(SLOT.COPPER);
      px(4, 11, 11, 4);
      ctx.fillStyle = c(SLOT.VOID);
      px(4, 15, 11, 12);
      ctx.fillStyle = c(SLOT.AMBER);
      px(4, 11, 11, 1);
      drawText(ctx, '9V', 6, 18, c(SLOT.BONE));
      drawText(ctx, '+', 3, 5, c(SLOT.BRICK));
      drawText(ctx, '-', 12, 5, c(SLOT.SKY));

      // Current: dots running from + round the loop to −.
      ctx.fillStyle = c(SLOT.AMBER);
      for (let i = frame % 6; i < PATH.length; i += 6) {
        const [x, y] = PATH[i]!;
        px(x, y);
      }
    }

    function loop(t: number): void {
      raf = requestAnimationFrame(loop);
      if (t - last < 80) return;
      last = t;
      frame++;
      draw();
    }

    draw();
    if (animate) raf = requestAnimationFrame(loop);
    const off = onPaletteChange(draw);
    return () => {
      cancelAnimationFrame(raf);
      off();
    };
  });
</script>

<canvas
  bind:this={canvas}
  width={W}
  height={H}
  style="width:{W * scale}px;height:{H * scale}px"
  aria-hidden="true"
></canvas>

<style>
  canvas {
    display: block;
    image-rendering: pixelated;
    max-width: 100%;
    height: auto;
  }
</style>
