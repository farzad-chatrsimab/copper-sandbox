<script lang="ts" module>
  /** The symbols of a schematic, one of each, with the part it stands for. */
  import { entryOfPart } from '../../content/guide';
  import { CircuitBuilder, compileNetlist, PART_DEFS, PART_TYPES } from '../../engine';
  import { unitsOf, type Unit } from '../schematic/units';

  interface Cell {
    unit: Unit;
    name: string;
    entry: string;
  }

  /** Symbols that need another name than that of their part. */
  const NAMES: Record<string, string> = {
    coil: 'Relay (its coil)',
    schottky: 'Schottky diode',
    amp: 'Op-amp',
    changeover: 'Slide switch, relay contact',
  };

  const cells = ((): Cell[] => {
    const b = new CircuitBuilder('');
    PART_TYPES.forEach((type, k) => b.part(type, 0, 40 * k, {}, { id: type }));
    b.part('diode', 100, 0, { model: '1N5819' }, { id: 'schottky' });
    const nl = compileNetlist(b.circuit);
    const seen = new Set<string>(['box', 'flag']);
    return unitsOf(nl).flatMap((unit) => {
      if (seen.has(unit.shape)) return [];
      seen.add(unit.shape);
      const { type } = nl.parts[unit.part]!;
      return [{ unit, name: NAMES[unit.shape] ?? PART_DEFS[type]!.name, entry: entryOfPart(type)!.id }];
    });
  })();
</script>

<script lang="ts">
  import { drawText, textWidth } from '../../assets/font3x5';
  import { SLOT } from '../../styles/palette';
  import { color, onPaletteChange } from '../../styles/tokens';
  import { AP } from '../bench/painter';
  import GuideLink from '../components/GuideLink.svelte';
  import { symbolSprite } from '../schematic/symbols';
  import { settings } from '../state/settings.svelte';

  /** What stands in the circles. */
  const LETTERS: Record<string, string> = { motor: 'M', meter: 'V' };

  /** Room for the longest of them with its wires (art pixels). */
  const ROOM = { w: 44, h: 44 };
  const SCALE = 2;

  function paint(canvas: HTMLCanvasElement, unit: Unit) {
    const draw = (): void => {
      const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
      const k = SCALE * dpr;
      canvas.width = ROOM.w * k;
      canvas.height = ROOM.h * k;
      const ctx = canvas.getContext('2d');
      const s = symbolSprite(unit, {
        line: SLOT.BONE,
        fill: null,
        on: false,
        wave: 'sine',
        flip: false,
        mirror: false,
        swap: false,
        cells: 1,
        resistors: settings.data.resistors,
      });
      if (!ctx || !s) return;
      ctx.imageSmoothingEnabled = false;
      const [x, y] = [Math.round(ROOM.w / 2), Math.round((ROOM.h - unit.h * AP) / 2)];
      ctx.fillStyle = color(SLOT.COPPER);
      // A bit of wire at every leg.
      for (const pin of unit.pins) {
        const [far, py] = [unit.hw * AP, y + pin.y * AP];
        if (pin.side === 'up') ctx.fillRect((x - 1) * k, 0, 2 * k, y * k);
        else if (pin.side === 'down')
          ctx.fillRect((x - 1) * k, (y + unit.h * AP) * k, 2 * k, (ROOM.h - y - unit.h * AP) * k);
        else if (pin.side === 'left') ctx.fillRect(0, (py - 1) * k, (x - far) * k, 2 * k);
        else ctx.fillRect((x + far) * k, (py - 1) * k, (ROOM.w - x - far) * k, 2 * k);
      }
      ctx.drawImage(s.canvas, (x - s.ox) * k, (y - s.oy) * k, s.w * k, s.h * k);
      const letter = LETTERS[unit.shape];
      if (letter)
        drawText(ctx, letter, (x - textWidth(letter)) * k, (ROOM.h / 2 - 5) * k, color(SLOT.BONE), 2 * k);
    };
    draw();
    return { destroy: onPaletteChange(draw) };
  }
</script>

<ul>
  {#each cells as { unit, name, entry } (unit.shape)}
    <li>
      <GuideLink id={entry}>
        <canvas use:paint={unit} style:width="{ROOM.w * SCALE}px" style:height="{ROOM.h * SCALE}px"></canvas>
        {name}
      </GuideLink>
    </li>
  {/each}
</ul>
<p class="muted">Chips and instruments are plain boxes, with the names of their legs inside.</p>

<style>
  ul {
    list-style: none;
    margin: 0 0 10px;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 8px;
  }
  li {
    display: flex;
  }
  li > :global(a) {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px 4px 8px;
    background: var(--c0);
    color: var(--ui-text);
    font-size: 15px;
    line-height: 1.1;
    text-align: center;
    text-decoration: none;
  }
  li > :global(a:hover) {
    background: var(--ui-panel-hi);
  }
  p {
    margin: 0;
    font-size: 16px;
  }
</style>
