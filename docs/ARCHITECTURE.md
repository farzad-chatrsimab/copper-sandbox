# Architecture

Copper Sandbox is a static web app: Vite builds it, GitHub Pages serves it, and everything
runs in the browser. There is no server.

```
 ┌──────────────── main thread ────────────────┐        ┌──────── Web Worker ─────────┐
 │ Svelte 5 UI (runes)                          │        │ engine (pure TypeScript)    │
 │  bench canvas · inspector · instruments      │ typed  │  compile → Circuit → solve  │
 │  commands (undo/redo) · persistence · audio  │◀──────▶│  frames of voltages,        │
 └──────────────────────────────────────────────┘protocol│  currents, heat and damage  │
                                                          └─────────────────────────────┘
```

The engine never touches the DOM, so the same code runs in the worker, in unit tests
(synchronously, no worker) and headless.

## Source layout

| Path                                      | What lives there                                                     |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `src/styles/`                             | The 16-colour palette, themes, design tokens and global CSS          |
| `src/assets/`                             | The 3×5 pixel font and the 12×12 pixel-art icons                     |
| `src/audio/`                              | Chiptune sound effects, synthesised with the Web Audio API           |
| `src/ui/`                                 | Screens: boot screen, start menu, settings, routing                  |
| `src/ui/components/`                      | Shared pieces: icons, pixel art, modal, toasts, page shell, hero art |
| `src/ui/state/`                           | App state with Svelte runes: settings, toasts                        |
| `src/engine/` _(Phase 2)_                 | The analog engine: circuit format, compiler, solver, device models   |
| `src/ui/board/`, `src/ui/sandbox/` _(3+)_ | The bench canvas and the workbench screen                            |
| `src/content/` _(Phase 8)_                | Field Guide entries, scenarios and challenges                        |

## Colours

Every theme is exactly 16 colours in fixed semantic slots (`src/styles/palette.ts`): slot 11
is always the red of the + rail, slot 12 the blue of the − rail, slot 10 copper. The slots
also cover the resistor colour code (black, brown, red, orange, yellow, green, blue, violet,
grey, white, with gold and silver), so a resistor's bands stay readable in every colourful
theme. `src/styles/tokens.ts` maps roles onto slots (`--ui-accent` is copper, `--sig-plus` is
red) and writes them as CSS variables; the canvas reads the very same slots through
`color()`, so switching theme re-skins the page and the bench together.

Pixelify Sans and VT323 have no Greek letters, so a small `Pixel Symbols` face borrows Ω, Δ
and π from Press Start 2P (`src/styles/global.css`). The on-board pixel font has its own Ω
and µ glyphs.

## Screens and routing

Routes live after `#` (`src/ui/route.ts`), so GitHub Pages only ever serves `index.html`
and a refresh never 404s. `public/404.html` sends any unknown path home. Settings are plain
data, sanitised on load (`src/ui/state/settings-data.ts`) and saved to localStorage; the
theme, CRT and reduced-motion classes are applied to `<html>` as they change.

## The engine (Phase 2)

The plan for the simulator, filled in as each phase lands:

- **Compile.** Part positions become nets with union-find: legs in the same breadboard
  strip, coincident legs and wire ends, and wires. Static checks run here: open loops, a
  part shorted out by a breadboard strip, floating gates, no ground.
- **Solve.** Modified nodal analysis: node voltages plus branch currents for voltage
  sources, in a small dense matrix solved by LU decomposition with partial pivoting.
- **DC operating point.** Newton-Raphson with SPICE-style junction voltage limiting, gmin
  stepping and source stepping.
- **Transient.** Trapezoidal companion models for capacitors and inductors (backward Euler
  after switching events), with an adaptive time step.
- **Heat and damage.** Each part has a small thermal model and ratings; past them it
  smokes, burns or pops, and stays broken until replaced.
- **Determinism.** No wall clock and no `Math.random` in the engine: the same circuit and
  inputs always give the same waveforms.

## Testing

- **Unit tests** (Vitest) cover the palette (every theme keeps text readable, the colour
  code stays distinct), the pixel font, settings sanitising and routing.
- **End-to-end tests** (Playwright) boot the app, check the start menu and that settings
  survive a reload.
- `npm run lint`, `npm run check` (svelte-check and `tsc`) and `npm run build` run in CI on
  every push.
