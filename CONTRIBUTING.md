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
| `npm run test:e2e` | Run the Playwright smoke tests (builds first) |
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
| `src/content/`         | Field Guide entries, scenarios and challenges (plain data)                |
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
3. Draw its sprite using palette slots only, whole and broken.
4. Add a Field Guide entry (a plain explanation, an analogy and "Under the hood").
5. Add unit tests for its behaviour in `tests/unit/engine/`, checked against a hand calculation.

## Commit messages

Use short, imperative subjects (`Add Zener breakdown`, `Fix LED colour on blue theme`). Explain the _why_ in the
body when it isn't obvious.

## Reporting bugs

Share links are the best bug reports: use **File → Share link** and paste the URL into the issue.
