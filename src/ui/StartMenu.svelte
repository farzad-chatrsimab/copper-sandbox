<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { IconName } from '../assets/icons';
  import { sfx } from '../audio/sfx';
  import { CHALLENGES } from '../content/challenges';
  import { DISCOVERIES } from '../content/story';
  import { SCENARIOS } from '../content/scenarios';
  import HeroArt from './components/HeroArt.svelte';
  import Icon from './components/Icon.svelte';
  import { href } from './route';
  import { doc } from './state/doc.svelte';
  import { loadAutosave } from './state/persist';
  import { progress } from './state/progress.svelte';
  import { settings } from './state/settings.svelte';
  import { discovered } from './state/story.svelte';

  interface Item {
    icon: IconName;
    title: string;
    blurb: string;
    href: string;
    primary?: boolean;
  }

  /** What is on the bench: the circuit in memory, or the one that was saved last time. */
  let bench = $state(doc.loads ? doc.circuit.name : null);

  /** The sister app: the same family, one level up from transistors. */
  const SISTER = 'https://farzad-chatrsimab.github.io/silicon-sandbox/';

  const solved = CHALLENGES.filter((c) => c.id in progress.data.solved).length;
  const found = discovered().length;

  const items: Item[] = $derived([
    ...(bench === null
      ? []
      : [
          {
            icon: 'play',
            title: 'Continue',
            blurb: `Back to your bench: ${bench}`,
            href: href('sandbox'),
            primary: true,
          } as Item,
        ]),
    {
      icon: 'led',
      title: 'First circuit',
      blurb: 'A battery, a resistor and an LED, ready to switch on',
      href: href('sandbox', [], { new: 'first' }),
      primary: bench === null,
    },
    {
      icon: 'breadboard',
      title: 'Empty bench',
      blurb: 'A breadboard, a battery and a drawer full of parts',
      href: href('sandbox', [], { new: 'empty' }),
    },
    {
      icon: 'layers',
      title: 'Starter scenarios',
      blurb: `${SCENARIOS.length} ready-made circuits to play with and rebuild`,
      href: href('scenarios'),
    },
    {
      icon: 'flag',
      title: 'Challenges',
      blurb: solved
        ? `${solved} of ${CHALLENGES.length} puzzles solved`
        : `${CHALLENGES.length} puzzles, just for fun`,
      href: href('challenges'),
    },
    {
      icon: 'star',
      title: 'Discoveries',
      blurb: found
        ? `${found} of ${DISCOVERIES.length} found so far`
        : `${DISCOVERIES.length} things that are worth seeing once`,
      href: href('discoveries'),
    },
    { icon: 'book', title: 'Field Guide', blurb: 'Read about any part or idea', href: href('guide') },
    { icon: 'settings', title: 'Settings', blurb: 'Sound, CRT, colours, motion', href: href('settings') },
  ]);

  let list: HTMLElement;

  function onKeydown(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % links.length : (i - 1 + links.length) % links.length;
    links[next]?.focus();
    sfx.play('hover');
    e.preventDefault();
  }

  const focusFirst = () => list.querySelector<HTMLAnchorElement>('a')?.focus();

  onMount(async () => {
    focusFirst();
    if (bench !== null) return;
    const first = document.activeElement;
    bench = (await loadAutosave())?.circuit.name ?? null;
    await tick();
    // (Unless somebody was faster and is already further down.)
    if (bench !== null && document.activeElement === first) focusFirst();
  });
</script>

<main class="start">
  <section class="hero">
    <h1 class="title"><span>COPPER</span><span>SANDBOX</span></h1>
    <p class="tag">A sandbox for building and breaking circuits.</p>
    <div class="art dither-shadow">
      <HeroArt animate={!settings.reducedMotion} />
    </div>
  </section>

  <nav class="menu" aria-label="Start menu">
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ul bind:this={list} onkeydown={onKeydown}>
      {#each items as item (item.title)}
        <li>
          <a
            class="item"
            class:primary={item.primary}
            href={item.href}
            onmouseenter={() => sfx.play('hover')}
            onclick={() => {
              sfx.unlock();
              sfx.play('select');
            }}
          >
            <span class="ico"><Icon name={item.icon} size={24} /></span>
            <span class="text">
              <span class="name">{item.title}</span>
              <span class="blurb">{item.blurb}</span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
    <p class="hint muted">
      Everything is unlocked. There is no wrong way to play: build, break, measure and see what happens.
    </p>
  </nav>

  <footer class="foot muted">
    <span>v0.1</span>
    <span aria-hidden="true">·</span>
    <a href="https://github.com/farzad-chatrsimab/copper-sandbox" target="_blank" rel="noopener">Source</a>
    <span aria-hidden="true">·</span>
    <span>MIT License</span>
    <span aria-hidden="true">·</span>
    <a href={SISTER} target="_blank" rel="noopener">Sister app: Silicon Sandbox</a>
    <span aria-hidden="true">·</span>
    <span>Use <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>Enter</kbd></span>
  </footer>
</main>

<style>
  .start {
    min-height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(300px, 420px);
    grid-template-rows: 1fr auto;
    gap: 24px 48px;
    align-items: center;
    padding: clamp(16px, 5vw, 64px);
    max-width: 1200px;
    margin: 0 auto;
  }
  .hero {
    display: flex;
    flex-direction: column;
    gap: 16px;
    align-items: flex-start;
  }
  .title {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: clamp(28px, 5.4vw, 56px);
    line-height: 1.1;
    margin: 0;
    color: var(--ui-accent);
    text-shadow:
      4px 4px 0 var(--c13),
      8px 8px 0 var(--c0);
  }
  .title span:last-child {
    color: var(--ui-accent-2);
    text-shadow:
      4px 4px 0 var(--c7),
      8px 8px 0 var(--c0);
  }
  .tag {
    font-size: 22px;
    color: var(--ui-text);
    margin: 0;
  }
  .art {
    margin-top: 8px;
    border: 4px solid var(--c0);
  }
  .menu ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 14px;
    text-decoration: none;
    color: var(--ui-text);
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
    box-shadow: 4px 4px 0 0 var(--c0);
  }
  .item:hover,
  .item:focus-visible {
    background: var(--ui-panel-hi);
    border-color: var(--ui-accent);
    transform: translate(-2px, -2px);
    box-shadow: 6px 6px 0 0 var(--c0);
  }
  .item.primary {
    border-color: var(--ui-accent);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    background: var(--c0);
    color: var(--ui-accent);
    flex: none;
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .name {
    font-family: var(--font-head);
    font-size: 12px;
    line-height: 1.6;
  }
  .blurb {
    color: var(--ui-text-dim);
    font-size: 17px;
  }
  .hint {
    margin-top: 14px;
    font-size: 16px;
  }
  .foot {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 16px;
  }
  @media (max-width: 820px) {
    .start {
      grid-template-columns: 1fr;
    }
  }
</style>
