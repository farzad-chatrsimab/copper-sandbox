<script lang="ts">
  /** A resistor whose stripes can be read, for any value. */
  import type { Knob } from '../../content/guide';
  import { bandName, formatSI, resistorBands, type Band } from '../../engine';
  import { keepUnits } from '../describe';
  import { partPreview } from '../sandbox/preview';
  import KnobRow from './KnobRow.svelte';

  let ohms = $state(470);
  let tol = $state(5);

  const bands = $derived(resistorBands(ohms, tol));
  const digits = $derived(bands.flatMap((b) => (b.kind === 'digit' ? [b.digit] : [])).join(''));

  /** 1000, and not 1,000 or 1e3. */
  const times = (exp: number): string => (exp < 0 ? (10 ** exp).toFixed(-exp) : String(10 ** exp));

  const means = (b: Band): string =>
    b.kind === 'digit' ? String(b.digit) : b.kind === 'mult' ? `× ${times(b.exp)}` : `±${b.pct} %`;

  const factor = $derived(bands.flatMap((b) => (b.kind === 'mult' ? [times(b.exp)] : []))[0] ?? '1');

  const range = $derived(
    `${formatSI(ohms, 'Ω')}, so anything from ${formatSI(ohms * (1 - tol / 100), 'Ω')} to ${formatSI(ohms * (1 + tol / 100), 'Ω')}`,
  );

  const value: Knob = {
    kind: 'dial',
    label: 'Value',
    from: 1,
    to: 1e7,
    at: 470,
    unit: 'Ω',
    log: true,
    set: () => ({}),
  };
  const exact: Knob = {
    kind: 'choice',
    label: 'How exact it is',
    at: '5',
    choices: [
      ['5', '5 % (four bands)'],
      ['1', '1 % (five bands)'],
    ],
    set: () => ({}),
  };
</script>

<figure aria-label="Try it: colour bands">
  <div class="picture">
    <canvas use:partPreview={{ type: 'resistor', props: { ohms, tol }, box: 320 }} aria-hidden="true"
    ></canvas>
  </div>
  <figcaption>
    <ol>
      {#each bands as b, i (i)}
        <li><b>{means(b)}</b><span>{bandName(b)}</span></li>
      {/each}
    </ol>
    <p class="sum">{keepUnits(`${digits} × ${factor} = ${range}`)}</p>
    <KnobRow knob={value} value={ohms} onturn={(x) => (ohms = Number(x))} />
    <KnobRow knob={exact} value={String(tol)} onturn={(x) => (tol = Number(x))} />
  </figcaption>
</figure>

<style>
  figure {
    margin: 0;
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
    box-shadow: 4px 4px 0 0 var(--c0);
  }
  .picture {
    display: grid;
    place-items: center;
    min-height: 120px;
    padding: 12px;
    background: var(--c0);
  }
  figcaption {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 14px 12px;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  li {
    flex: 1 1 70px;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 6px;
    background: var(--c0);
    font-size: 16px;
  }
  li b {
    font-family: var(--font-mono);
    font-size: 24px;
    font-weight: 400;
    line-height: 1.1;
    color: var(--ui-accent);
    white-space: nowrap;
  }
  li span {
    color: var(--ui-text-dim);
  }
  .sum {
    margin: 0;
    padding: 4px 10px;
    background: var(--c0);
    border-left: 4px solid var(--c9);
    font-family: var(--font-mono);
    font-size: 1.12em;
    line-height: 1.2;
  }
</style>
