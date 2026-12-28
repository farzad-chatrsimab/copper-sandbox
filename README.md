<div align="center">

```
 ██  █  ██  ██  ███ ██       ██  █  ██  ██  ██   █  █ █
█   █ █ █ █ █ █ █   █ █     █   █ █ █ █ █ █ █ █ █ █ █ █
█   █ █ ██  ██  ██  ██       █  ███ █ █ █ █ ██  █ █  █
█   █ █ █   █   █   █ █       █ █ █ █ █ █ █ █ █ █ █ █ █
 ██  █  █   █   ███ █ █     ██  █ █ █ █ ██  ██   █  █ █
```

**A sandbox for building and breaking circuits.**

[**▶ Play it in your browser**](https://farzad-chatrsimab.github.io/copper-sandbox/)

</div>

---

Copper Sandbox is an open-ended, 8-bit retro workbench where you build, break and measure electronic circuits to
understand how they work. It is not a course and it has no levels: it is a construction toy and a real circuit
simulator in one. Put parts on a breadboard, wire them up, switch the power on and watch the current flow.

It is the sister app of [Silicon Sandbox](https://github.com/farzad-chatrsimab/silicon-sandbox), a sandbox for
building and breaking computers. Silicon starts at logic gates; Copper is what the gates are made of.

<!-- Screenshot / GIF placeholder: replace with a capture of the first circuit running. -->
<p align="center"><em>[ screenshot coming soon ]</em></p>

## Features

- **A real workbench.** Breadboards with their hidden metal strips, jumper wires, batteries, a bench power supply
  with a current limit, a solar panel, and a drawer of parts: resistors with real colour bands, capacitors,
  inductors, diodes, LEDs, transistors, MOSFETs, relays, bulbs, buzzers, speakers, motors and fuses, 7-segment
  displays, light and temperature sensors, and chips: a 555 timer, an op-amp and voltage regulators.
- **A real analog simulator.** Modified nodal analysis with a DC operating point and transient simulation,
  Newton-Raphson for diodes, LEDs and transistors, and companion models for capacitors and inductors. The circuit
  that runs is exactly the one you built.
- **Watch it work.** Animated current (conventional or electron flow), wires coloured by voltage, glowing LEDs,
  spinning motors and buzzing speakers.
- **Breaking things is a feature.** An LED with no resistor burns out, an overloaded resistor glows and smokes, a
  reversed electrolytic pops, a short drains the battery and blows the fuse. Every failure explains itself in plain
  language and suggests a fix worked out from your circuit: _"7.1 V ÷ 20 mA = 355 Ω, and 390 Ω is the next size up."_
  Most fixes are one click, while the circuit keeps running. Rewind to before it happened and the part is whole again.
- **Measure everything:** a multimeter that behaves like a real one (measure a battery on its mA setting and the
  fuse is gone), a two-channel oscilloscope with a big screen, a function generator, voltage flags and current
  clamps, and live readouts of voltage, current and heat: just point at a part.
- **Three ways to look:** the breadboard; the schematic, drawn up from your own wiring; and a landscape in which
  height is voltage, where batteries lift charges up and everything else lets them come down. And you can look inside
  a part: see electrons fall into holes and light fly off in an LED, or the crowd on the plates of a capacitor.
- **Share circuits** as a link and remix other people's.
- **Optional learning layers:** Field Guide, starter scenarios, challenges, live narration, discoveries, and a bridge
  to Silicon Sandbox: build logic gates out of transistors.
- **Chiptune sound effects, a CRT mode and palette themes.**

## Controls

| Do this                                     | How                                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Place a part                                | Drag it from the drawer, or click it (Enter on a keyboard)                               |
| Run a wire                                  | Drag from a hole or a loose leg; or click, click the mat for bends, click the end        |
| Move, turn, delete                          | Drag; <kbd>R</kbd> (<kbd>Shift</kbd>+<kbd>R</kbd> the other way); <kbd>Delete</kbd>      |
| Nudge                                       | Arrow keys (<kbd>Shift</kbd> for 5 holes)                                                |
| Visit each part, change it                  | <kbd>[</kbd> <kbd>]</kbd>, then <kbd>Enter</kbd> or double-click                         |
| Copy, cut, paste, duplicate, select all     | <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>X</kbd> / <kbd>V</kbd> / <kbd>D</kbd> / <kbd>A</kbd> |
| Undo, redo, save                            | <kbd>Ctrl</kbd>+<kbd>Z</kbd>, <kbd>Ctrl</kbd>+<kbd>Y</kbd>, <kbd>Ctrl</kbd>+<kbd>S</kbd> |
| Pan, zoom, fit                              | Drag the mat (or hold <kbd>Space</kbd>), scroll or pinch, <kbd>0</kbd>                   |
| Power on and off, pause, step, step back    | <kbd>P</kbd>, <kbd>K</kbd>, <kbd>.</kbd>, <kbd>,</kbd>                                   |
| Work a button, switch or knob while powered | Press and hold, click, or drag up and down (Shift-drag moves it)                         |
| Measure                                     | Point at a part, hole or wire while powered; or wire up a multimeter or an oscilloscope  |
| Set a multimeter, oscilloscope or generator | Click its dial and buttons, scroll over it or its knobs, or use the panel on the right   |
| Find out why a part broke, and replace it   | **Why?** in the message, the Problems bar under the bench, or double-click the part      |
| Look at the circuit another way             | <kbd>1</kbd> bench, <kbd>2</kbd> schematic, <kbd>3</kbd> charges                         |
| Look inside the selected part               | <kbd>I</kbd>, or **Look inside** in the panel on the right                               |

## Tech stack

| Area            | Choice                                                             |
| --------------- | ------------------------------------------------------------------ |
| Build           | Vite 8 (static output)                                             |
| Language        | TypeScript 6 (strict)                                              |
| UI              | Svelte 5 with runes (no SvelteKit)                                 |
| Bench rendering | HTML Canvas 2D, pixel-perfect, hand-written hit-testing and wiring |
| Simulation      | Pure TypeScript analog engine in a Web Worker (typed protocol)     |
| Persistence     | IndexedDB (idb-keyval), localStorage, lz-string share links        |
| Audio           | Web Audio API, synthesised on the fly                              |
| Fonts           | Press Start 2P, Pixelify Sans, VT323 (self-hosted, OFL)            |
| Tests           | Vitest (engine, solver, editor) and Playwright (end-to-end)        |
| Quality         | ESLint, Prettier, svelte-check                                     |

## Run it locally

You need Node.js 24 LTS (`nvm use` reads `.nvmrc`) and npm.

```bash
npm install
npm run dev
```

Then open http://localhost:5174/copper-sandbox/. (The dev server uses port 5174 so it can run next to Silicon
Sandbox, which uses 5173.)

| Script             | What it does                       |
| ------------------ | ---------------------------------- |
| `npm run dev`      | Dev server with hot reload         |
| `npm run build`    | Production build into `dist/`      |
| `npm run preview`  | Serve the production build locally |
| `npm test`         | Unit tests (Vitest)                |
| `npm run test:e2e` | End-to-end tests (Playwright)      |
| `npm run lint`     | ESLint and Prettier check          |
| `npm run format`   | Format all files                   |
| `npm run check`    | Type-check Svelte and TypeScript   |

The first time you run the end-to-end tests, install a browser with `npx playwright install chromium`, or use the
Chrome you already have with `PW_CHANNEL=chrome npm run test:e2e`.

## Deploy to GitHub Pages

Every push to `main` runs `.github/workflows/deploy.yml`, which installs, lints, type-checks, tests, builds and
publishes `dist/` to GitHub Pages.

**One-time setup:** in your repository go to **Settings → Pages → Build and deployment → Source** and choose
**GitHub Actions**. The site then appears at `https://<username>.github.io/copper-sandbox/`.

If you fork the project under a different repository name, change `base` in `vite.config.ts` to match.

## Roadmap

- [x] Phase 1: scaffold, palette, boot screen, start menu, deployment
- [x] Phase 2: analog engine (netlist compiler, MNA, DC operating point, transient, device models)
- [x] Phase 3: workbench editor (breadboards, parts drawer, wiring, inspector, undo/redo, save/share)
- [x] Phase 4: power on (live simulation, current flow, voltage colours, interaction, rewind)
- [x] Phase 5: breaking things (heat, damage, diagnostics with fixes, Problems panel)
- [x] Phase 6: instruments and chips (multimeter, oscilloscope, function generator, probes, bench supply, 555,
      op-amp, regulators)
- [x] Phase 7: views (schematic, charges, part close-ups)
- [ ] Phase 8: learning layers and polish (Field Guide, scenarios, challenges, narration, discoveries)

## Contributing

Contributions are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the engine and the app fit together.

## License

[MIT](LICENSE). Fonts are licensed under the SIL Open Font License; see [LICENSE-FONTS.md](LICENSE-FONTS.md).
