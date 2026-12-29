<script lang="ts">
  import type { Component } from 'svelte';
  import { sfx } from './audio/sfx';
  import BootScreen from './ui/BootScreen.svelte';
  import { router } from './ui/router.svelte';
  import { settings } from './ui/state/settings.svelte';

  // Show the self-test only on a cold start of the menu (shared links jump straight in).
  let booted = $state(!settings.data.showBoot || router.route.name !== 'menu');

  // Everything else is one big file. It arrives while the self-test is running, so that there is
  // something to see at once, and nothing to wait for later.
  let Pages = $state.raw<Component | null>(null);
  let missing = $state(false);
  import('./ui/Pages.svelte').then(
    (m) => (Pages = m.default),
    () => (missing = true),
  );

  $effect(() => {
    sfx.setEnabled(settings.data.sound);
    sfx.setVolume(settings.data.volume);
  });

  function unlockAudio(): void {
    sfx.unlock();
  }
</script>

<svelte:window onpointerdown={unlockAudio} onkeydown={unlockAudio} />

{#if !booted}
  <BootScreen onDone={() => (booted = true)} />
{:else if Pages}
  <Pages />
{:else if missing}
  <main class="wait">
    <h1>Bad connection</h1>
    <p>The bench could not be loaded. Are you online?</p>
    <button class="btn btn-primary" onclick={() => location.reload()}>Try again</button>
  </main>
{:else}
  <main class="wait late" role="status">
    <p>Warming up the soldering iron<span class="cursor-blink"></span></p>
  </main>
{/if}

{#if settings.data.crt}
  <div class="crt-overlay" aria-hidden="true"></div>
{/if}

<style>
  .wait {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    padding: 24px;
    text-align: center;
  }
  /* (Usually it is there in no time, and then this would only flicker.) */
  .late {
    animation: appear 0.1s 0.5s steps(1) backwards;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
