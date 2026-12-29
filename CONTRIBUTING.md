# Contributing to Copper Sandbox

Thanks for wanting to make the bench better! Copper Sandbox is a playground for learning how electronics works by
building and breaking circuits, so every contribution should make experimenting more fun or more understandable.

## Ground rules

- **Sandbox first.** Nothing should be locked, gated or forced into a fixed order. Learning content is optional.
- **The circuit is the simulation.** Behaviour must come from what is placed and wired on the bench, never from a
  hardcoded picture. If an LED lights up, it is because current really flows through it.
- **Breaking things is a feature.** When something fails, it should fail the way the real part would and explain
  why, with a fix.
- **Real numbers.** Part models should behave like the real thing: forward voltages, internal resistance, power
  ratings, tolerances. Cite a datasheet or a textbook in the code when you tune one.
- **Original art only.** Draw sprites yourself; don't copy art, characters or music from existing games.
- **Be kind.** See the [Code of Conduct](CODE_OF_CONDUCT.md).

## Getting started

```bash
nvm use            # Node 24 LTS (see .nvmrc)
npm install
npm run dev        # http://localhost:5174/copper-sandbox/
```

Useful scripts:

| Script             | What it does                                  |
| ------------------ | --------------------------------------------- |
| `npm run dev`      | Start the Vite dev server                     |
| `npm test`         | Run the Vitest unit tests (engine, solver, …) |
| `npm run test:e2e` | Run the Playwright tests (builds first)       |
| `npm run lint`     | ESLint + Prettier check                       |
| `npm run format`   | Format everything with Prettier               |
| `npm run check`    | `svelte-check` + TypeScript in strict mode    |
| `npm run build`    | Production build into `dist/`                 |

Before opening a pull request, please make sure `npm run lint`, `npm run check`, `npm test` and `npm run build` pass.

## Where things live

| Folder                 | Contents                                                                  |
| ---------------------- | ------------------------------------------------------------------------- |
| `src/engine/`          | Pure TypeScript simulation: netlist compiler, solver, device models       |
| `src/engine/diagnose/` | Why things break and what would help: the words, and the search for a fix |
| `src/ui/bench/`        | The bench canvas: geometry, sprites, renderer, camera, pointer controller |
| `src/ui/`              | Svelte 5 components (menus, drawer, inspector, instruments, panels…)      |
| `src/content/`         | Field Guide, ready-made circuits, challenges, narrator and discoveries    |
| `src/audio/`           | Web Audio chiptune sound effects                                          |
| `src/styles/`          | The 16-colour palette, themes and design tokens                           |
| `docs/`                | Architecture and engine notes                                             |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how a bench turns into a running circuit.

## Adding a part

1. Define it in `src/engine/parts/` (legs, properties, ratings, docs) and give it a device model that stamps
   itself into the circuit matrix.
2. Let it break the way the real one does. Say how it heats up and what it can stand in
   `src/engine/parts/heat.ts`, with the datasheet, and explain what went wrong (and a way out) in
   `src/engine/diagnose/explain.ts`.
3. Draw its sprite using palette slots only, whole and broken (`src/ui/bench/sprites.ts`). The other views need
   something, too: a symbol for the schematic (`src/ui/schematic/`), its piece of the landscape
   (`src/ui/charges/pieces.ts`) and, if there is something to see in it, a look inside (`src/ui/inside/`).
4. Add a Field Guide entry in `src/content/guide/`: a plain explanation, an analogy, "Under the hood", and a
   small circuit that shows it at work.
5. Use it in a ready-made circuit (`src/content/scenarios/`), and give the narrator a word for what it does
   (`src/content/story/observer.ts`).
6. Add unit tests for its behaviour in `tests/unit/engine/`, checked against a hand calculation.

Many tests go through all parts there are, so they tell you what is still missing.

## Adding a circuit or a challenge

Both are a few lines of text and a bench in words: `b.across('led', 'e5', 'e6')` puts an LED into the holes e5 and
e6 (see `src/circuits/bench.ts`). Wires find their own way.

- What a ready-made circuit says has to be true. Its test tries out every step and checks the numbers.
- A challenge judges what a circuit does, never how it is built. Test it with a solution you didn't have in mind,
  and with one that is nearly right.

## Commit messages

Use short, imperative subjects (`Add Zener breakdown`, `Fix LED colour on blue theme`). Explain the _why_ in the
body when it isn't obvious.

## Reporting bugs

Share links are the best bug reports: use the **Share** button at the top right and paste the link into the issue.
