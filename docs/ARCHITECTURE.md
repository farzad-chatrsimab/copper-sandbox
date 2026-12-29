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

| Path                   | What lives there                                                     |
| ---------------------- | -------------------------------------------------------------------- |
| `src/styles/`          | The 16-colour palette, themes, design tokens and global CSS          |
| `src/assets/`          | The 3×5 pixel font and the 12×12 pixel-art icons                     |
| `src/audio/`           | Chiptune sound effects, synthesised with the Web Audio API           |
| `src/ui/`              | Screens: boot screen, start menu, settings, routing                  |
| `src/ui/components/`   | Shared pieces: icons, pixel art, modal, toasts, page shell, hero art |
| `src/ui/state/`        | App state: settings, toasts, the open circuit, undo, saves, links    |
| `src/ui/pages/`        | The guide, the ready-made circuits, the challenges, the discoveries  |
| `src/ui/guide/`        | A page of the Field Guide: its text, its moving picture, its knobs   |
| `src/engine/`          | The analog engine: circuit format, compiler, solver, device models   |
| `src/engine/diagnose/` | Why things break, and fixes worked out from the circuit              |
| `src/ui/bench/`        | The bench: camera, scene and hit tests, edits, sprites, renderer     |
| `src/ui/sandbox/`      | The workbench screen: canvas, drawer, inspector, top bar, dialogs    |
| `src/ui/views/`        | The schematic and the charges as views: camera, pointer, tooltips    |
| `src/ui/schematic/`    | Drawing up a schematic from a netlist, and its symbols               |
| `src/ui/charges/`      | The landscape in which height is voltage                             |
| `src/ui/inside/`       | Close-ups: what goes on inside each kind of part                     |
| `src/circuits/`        | Benches in code: parts and wires in words, and tidy ways for wires   |
| `src/content/`         | What there is to learn, as plain data, and the `Lab` that tries it   |

## Colours

Every theme is exactly 16 colours in fixed semantic slots (`src/styles/palette.ts`): slot 11
is always the red of the + rail, slot 12 the blue of the − rail, slot 10 copper. The slots
also cover the resistor colour code (black, brown, red, orange, yellow, green, blue, violet,
grey, white, with gold and silver), so a resistor's bands stay readable in every colourful
theme. `src/styles/tokens.ts` maps roles onto slots (`--ui-accent` is copper, `--sig-plus` is
red) and writes them as CSS variables; the canvas reads the very same slots through
`color()`, so switching theme re-skins the page and the bench together.

Pixelify Sans and VT323 have no Greek letters, so a small `Pixel Symbols` face borrows Ω, Δ
and π from Press Start 2P (`src/styles/global.css`). A 5 in Pixelify Sans looks just like an
S, so running text takes its digits from VT323 in the same way. The on-board pixel font has
its own Ω and µ glyphs.

## Screens and routing

Routes live after `#` (`src/ui/route.ts`), so GitHub Pages only ever serves `index.html`
and a refresh never 404s. `public/404.html` sends any unknown path home. Settings are plain
data, sanitised on load (`src/ui/state/settings-data.ts`) and saved to localStorage; the
theme, CRT and reduced-motion classes are applied to `<html>` as they change.

`App.svelte` is small and there at once: it shows the boot screen and fetches everything else
(`ui/Pages.svelte`) behind it. If that can't be fetched, it says so and tries again when asked.
The bench only appears once its circuit is there (from the autosave, a link or the ready-made ones),
or after 1.5 s at the latest, so nobody begins to work on a bench that is about to be replaced.

On small screens the panels lie over the bench and step aside when something else needs the room.
There are two limits, the same everywhere: `narrow` is less than 900 px wide, `flat` less than 500 px
high. A lesson and a close-up take turns there. The view keeps 180 px or more, and where there isn't
even room for that, a close-up covers it until it is closed.

## The engine

`src/engine` is plain TypeScript with no DOM, so the same code runs in the simulation
worker, in tests and (for the netlist and static checks) in the UI.

### Circuits and parts

A circuit (`copper-sandbox/circuit` v1) is parts, wires and notes. Positions are grid
cells: one cell is one breadboard hole pitch, 0.1" (2.54 mm). A part has a type, an anchor
`(x, y)` (always its first leg), a rotation in quarter turns and props. A wire has two end
points and optional bends.

`parts/defs.ts` is the catalog: each part's legs (offsets from the anchor), the props the
inspector edits (with defaults, ranges and choices; `live` props change without a
rebuild), groups of legs joined inside the part (a push button's pairs) and groups that are
electrically separate (a relay's coil and contacts). `parts/models.ts` holds the numbers
behind each model, taken from datasheets and published SPICE models.

`circuit.ts` validates anything loaded from a file or a share link (`normalizeCircuit`):
unknown parts, bad ids and out-of-range values are dropped or clamped with a note.

### Compiling a netlist

`netlist.ts` turns positions into nets with union-find:

- a leg or wire end in a breadboard hole joins that hole's metal strip (columns of five,
  rails along the edges; see `geometry.ts` for the hole layouts);
- anything at exactly the same grid point touches;
- a wire joins its two ends, and never what it merely crosses;
- legs joined inside a part are one net.

Each net also keeps the geometry of its metal (points, and the wire, strip and bridge
segments between them), so the UI can show current flowing along wires and under the
board. One net in each separate circuit is 0 V: a ground symbol if there is one, else a
battery's − terminal. The compiler also runs the static checks (a part with both legs in
one strip, a short-circuited battery, legs that lead nowhere, a floating MOSFET gate) and
computes a signature of the wiring, so the runner can tell a moved part (nothing changes)
from a rewired one.

### Solving

`sim/simulator.ts` does modified nodal analysis: one unknown per net voltage, plus branch
currents (batteries, inductors, motors) and internal nodes (a diode's junction behind its
series resistance). Devices (`devices/`) stamp themselves into a small dense matrix,
solved by LU decomposition with partial pivoting (`sim/matrix.ts`); when the matrix is
exactly the same as last time, the factorisation is reused.

- **Nonlinear parts** are linearised and solved by Newton-Raphson, with SPICE's junction
  voltage limiting (`pnjlim`, `fetlim`, `limvds`) and exponentials that grow linearly
  past e^80 instead of overflowing. A tiny conductance (gmin) from every node to 0 V keeps
  floating nets solvable. A node whose currents already balance counts as solved, even if its
  voltage still wanders a little: a leg that hangs on next to nothing can't be pinned down.
- **DC operating point**: plain Newton first, then gmin stepping, then source stepping.
- **Transient**: power-on starts from nothing (capacitors empty, coils still), like real
  life. Capacitors and inductors become companion models: trapezoidal rule normally,
  backward Euler for the first two steps after anything jumps (a switch, a fuse). The step size
  adapts to the local truncation error of every capacitor voltage and inductor current
  (estimated against a quadratic predictor), grows when nothing is happening and restarts
  tiny after a jump, so a coil's kick when its current is cut is caught in detail. The
  trapezoidal rule can leave an echo that flips sign at every step; a capacitor or coil that
  hears one takes a single backward Euler step, which ends it.
- **Time always moves on**: steps that won't solve are cut shorter. If even the shortest one
  doesn't settle the last answer is held, and after a few of those in a row the steps grow
  again. A circuit the solver can't pin down gets rough for a moment instead of freezing.
- **Slow physics** rides along each accepted step: how hot each part is, filament temperature
  (bulbs), fuse heating, battery charge, motor speed (solved implicitly with the armature
  current), relay armatures with their operate and release times.
- **Determinism**: no wall clock and no `Math.random` in the engine. `run(dt)` never cuts a
  step short to land on a frame: the overshoot is taken off the next call, so the steps
  and the answers are the same however time is chopped into frames. Snapshots capture the
  whole state for rewinding.

Device models in brief: diodes, Zeners and LEDs are Shockley junctions with series
resistance and an exponential reverse breakdown (LED saturation currents are fitted so each
colour has its rated forward voltage at 20 mA); bipolar transistors are Ebers-Moll
(transport form) with collector avalanche far above their rating; MOSFETs are square-law
with a smooth (softplus) turn-on and a bend instead of a corner where they saturate, a gate
capacitance that holds charge when the gate floats, and an avalanching body diode; batteries
have an EMF and internal resistance that both sag as they discharge; capacitors have a
little resistance in series (more in an electrolytic, whose liquid conducts poorly);
inductors have winding resistance and a little capacitance between turns, which bounds the
flyback spike; the load on a motor's shaft is a brake, so it can stall the motor but never
drive it.

Chips (`devices/chips.ts`) are modelled from the outside: what goes in and comes out at their
legs, not the transistors within. An output is a voltage behind a `Limiter`, a voltage drop in
straight pieces that is small up to the chip's current limit and steep past it, and the current
it gives really comes out of the chip's + supply leg (or goes into its − one). So the currents
into a chip always add up, and the heat in it is simply what goes in minus what comes out. The
op-amp is a leaky integrator with a slew rate, solved implicitly, so feedback circuits settle
(or oscillate) the way they do on a real bench. The 555 switches between steps, and it asks for
shorter ones as its capacitor nears a threshold, so it switches on time. The
bench supply and the phototransistor use the same `Limiter`; the solar panel is a current made by
light in parallel with its own junctions.

### Instruments

The instruments are parts like any other, so measuring does to a circuit what it does on a real
bench (`devices/instruments.ts`). A multimeter on volts is 10 MΩ, and drags down a voltage behind big
resistors; on mA it is a small resistance and a fuse, which melts across a battery; on ohms it sends a
small current of its own through whatever is between its leads. An oscilloscope is 1 MΩ at each input, and a
function generator has 50 Ω inside.

- The **multimeter** smooths what it sees the way a real one does (true RMS on AC, with the square of the
  voltage averaged over each step), and picks its own range. `meterDisplay` turns the reading into what a
  6000-count display can show, `OL` included.
- The **oscilloscope** keeps the lowest and highest voltage of both channels for every column of its
  screen, so nothing quick falls between two samples. It waits for its trigger level, draws one screen, and
  starts again; a slow signal rolls by instead. A finished screen is a `Trace`, which the runner only sends
  when it is a new one. How many volts a square stands for is only a matter of drawing: such `view`
  properties never touch the simulation, so turning that knob keeps the past to rewind to. `autoset` picks
  the settings that show a signal, from what the scope measured.
- The **function generator** jumps at the edges of a square wave, and asks for steps that end exactly there.
- A **voltage flag** and a **current clamp** aren't in the circuit at all: the bench reads their numbers
  from the frame, like everything else it draws.

`sim/currents.ts` spreads leg currents along a net's metal (unit resistance per segment:
exact along chains, sensible around loops), for drawing current flow in any view.

### Heat and damage

Every part that minds heat is one lump of it (`devices/wear.ts`): each watt makes it so many
degrees hotter than the room once it has settled, and it gets there with one time constant.
`parts/heat.ts` holds those numbers, from datasheets, with three temperatures: the hottest the
part is made for, where it starts to smoke, and where it breaks. So a gross overload kills a
part at once and a mild one takes its time, without a rule for either.

Heat isn't the only way to go. An electrolytic the wrong way round leaks, boils and pops, the
kick of a coil wears a transistor out, too many volts punch a hole in a MOSFET's gate, a
filament or fuse wire melts. Each device decides that for itself and calls `fail()`, which
reports what happened as a code with numbers (`led-burnt`, 1.2 A), never as words.

An LED or a MOSFET in backwards does no harm at first, it just doesn't do its job. It is only
called a mistake if it hasn't carried current the right way since it was wired up, and wiring
it up differently starts that over.

A part with several lights in it (an RGB LED, a 7-segment display) loses them one at a time, each
with a heat of its own; `lost` has a bit for every one that is gone.

What is broken is a property of the part (`dead: 'burnt' | 'short' | 'popped' | 'gate'`, or
`blown` for a fuse; see `parts/damage.ts`), so damage is saved, shared and drawn like anything
else about it, and a melted diode really is a short circuit in the next solution. Replacing a
part clears the mark.

### Explaining what went wrong

`diagnose/` turns those codes and numbers into an explanation: what happened, why, and what
would help.

- **`explain.ts`** has one function per kind of trouble, used both for parts that broke and for
  parts that are still suffering.
- **`whatif.ts`** tries fixes out. The simulator keeps the whole circuit as it was at the step
  that broke the part (`Moment`); a `Scene` is a copy of it with that part in working order,
  and a `Trial` changes something (a resistor's value, a part turned round, an extra resistor)
  and solves again. `Case.resistor()` searches for the value that brings the trouble down to
  its limit, then takes the next standard size up that can stand its own heat, with knobs and
  light sensors at their worst settings. If something else is dragging the battery down just
  then, the value is worked out for all of its volts: that won't last.
- **Fixes have to last**, so a trial can also let a few seconds go by and report the first part
  that comes to harm (`Trial.harm`). When a fuse blows, everything that is broken is mended on
  the copy and the fuse swapped for one that never blows. If a part would suffer for it, that
  part is explained and cured first; if not, a bigger fuse may be the answer, provided it holds
  from that moment on and also when the power comes on again, because a motor takes far more to
  start. In the same way, when a part that melted shorts out the battery, the first thing to
  know is whether a new one would melt too.
- **On alternating voltage** both ends of the wave count: a resistor has to be enough at the top and
  at the bottom of it, and turning a part round is no help when the voltage turns round as well. The
  advice is then something that is: a bridge rectifier, a capacitor that works either way.
- So the numbers in a fix belong to this circuit: they were measured in it or tried out on the
  copy. Remedies that need new wiring (a diode across a coil, a Zener at a gate) are the
  standard ones. A fix is a sentence, with the sum in it where there is one, and usually data
  as well (`FixAction`: change these parts, or fetch this one from the drawer), so the
  workbench can offer it as a button.
- **`monitor.ts`** watches parts that are being pushed too hard. Devices report strains with a
  ratio (1 = right at the limit); a warning starts just above it and stops just below, so it
  doesn't flicker, waits for a blinking part to be on before it measures, and has to prove
  itself again after an edit. One trouble is one warning, even if it shows in two readings (too
  much current, and the heat of it) or in every LED of a row.

### The runner

`session/runner.ts` owns the simulator: it advances simulated time against the real clock
(at a chosen speed, from 0.0001× slow motion to 10×), takes rewind snapshots, applies
edits while running (props live, rewiring by rebuilding and carrying each part's state
across) and sends frames: net voltages, leg currents and heat averaged since the last
frame (so a blinking LED's brightness is its average), and per-part readouts. It runs in a
Web Worker (`worker.ts`) or on the main thread (`host.ts`, used by tests), behind the
typed protocol in `protocol.ts`.

When a part breaks, the runner sends the explanation along with the properties to write back
to the circuit, and rewinding past that moment sends the properties that make it whole again.
Edits travel the other way at the same time, so each breakage has a number and every circuit
the workbench sends says which one it has seen: an edit that was already on its way can't
bring a burnt LED back to life.

## The workbench editor

The open circuit lives in `ui/state/doc.svelte.ts`. It is plain data (`$state.raw`)
changed in place only through **commands** (`ui/state/commands.ts`): add, remove and
change items, rename. Every command can revert itself, so `History` gives undo and redo;
quick edits with the same merge key (arrow-key nudges, typing a value) become one step.
A running circuit changes parts by itself (a switch is flipped, an LED burns out), also in the
middle of a drag or between an edit and its undo. So an edit only writes the properties it is
about: undoing a move puts a part back where it was, and leaves it as burnt as it is.
Each change bumps a version number, which rebuilds the **scene** (`ui/bench/scene.ts`)
lazily: part shapes, breadboard holes and strips, legs and wire ends by point, and the
hit test (`pick`) that decides what is under the pointer, in priority order (wire ends,
bends, loose legs, wires, parts, holes, boards, notes). After a short pause the circuit is
compiled again and its static checks go to the Problems panel.

Connections come only from positions, exactly as on a real bench: two legs or wire ends
on one point touch, and holes in one breadboard strip are joined underneath. So moving
things has to follow the bench's physical rules (`ui/bench/edits.ts`): a breadboard
carries the parts plugged into it and the wire ends in its holes; a part drags the wire
ends clipped onto its free legs, but not ends sitting in the holes of a board that stays;
a wire moved whole keeps its shape, and one stretched by one end keeps its bends. Drags
preview live and record a single undo step when the pointer comes up.

The **controller** (`ui/bench/controller.svelte.ts`) turns pointer, touch and keyboard
input into those commands (place, move, turn, wire, bend, paste, nudge, pan and zoom).
A part that is put down or moved goes where it is held if every leg over a breadboard has a
hole there, and otherwise slips into the nearest place where all of them do (`Scene.landing`),
a chip astride the groove.

**Fingers** do what the mouse does, with a few differences:

- A finger hides what it points at. So a part, some copies or the end of a wire can be seen for as
  long as the finger is held, and land when it is lifted.
- Two fingers always move and enlarge the picture. Whatever the first of them had begun is undone,
  and what was waiting to be put down goes on waiting.
- A finger is thick. It may miss a hole by 20 px, a stroke over a breadboard moves the picture
  unless the board is selected, and where the holes are less than 14 px apart it is told to
  enlarge the bench first.
- It can't point at things without touching them, so a tap says what a mouse would have read before.
  Two taps are a double-click. The controller notices them itself, and opens the settings only once
  the second one is over, or the end of it would press a button in there.

The **renderer** (`ui/bench/render.ts`) draws the mat, boards, parts, wires, notes and
overlays onto one canvas each frame it is asked for, using pixel-art sprites
(`ui/bench/sprites.ts`) painted once per part type and properties into offscreen
canvases at 8 art pixels per hole, redrawn when the theme changes.

The circuit is autosaved to IndexedDB (`ui/state/persist.ts`) a second after each change
and when the tab is hidden. **My circuits** keeps named saves in the same store. A share
link carries the whole circuit as compressed JSON in the URL (`ui/state/share.ts`), and
everything that comes back in, from links, files or saves, is checked and repaired by
`normalizeCircuit` before it is used.

## Power on

`ui/state/sim.svelte.ts` connects the workbench to the runner. **Power on** starts a
module Web Worker (or, where workers are missing or the worker's file can't be fetched, runs the
runner on the page) and sends it the circuit; from then on every edit is sent too, at most once
a frame, and the runner applies it without a restart: property changes live, rewiring by
rebuilding with the charges, speeds and temperatures carried across. Frames come back about 30
times a second. Each frame is paired with the netlist of the exact circuit version it was
computed from, so a frame that arrives just after an edit is still drawn correctly.

The bench draws a frame in layers (`ui/bench/live.ts`):

- **Voltages** colour the metal: wires get a glow, breadboard strips a bar between the
  holes in use, on a ramp from blue at 0 V to red at the circuit's highest voltage.
- **Current** moves as dots along wires, strips and through parts, faster for more current
  (on a log scale), in the direction of conventional current or of the electrons. The
  simulator only knows the current at each leg; how it spreads through a net's metal is
  worked out by `CurrentSolver`, treating every piece of wire and strip as an equal tiny
  resistance.
- **Parts** show what they are doing: LEDs and bulbs glow with their current and
  temperature, motors spin at their real speed, buzzers ripple (and sound), held buttons
  sink, relays light up when they pull in.
- **Instruments** show their readings where they are (`ui/bench/instruments.ts`): digits on the multimeter,
  traces on the oscilloscope (`ui/bench/scope.ts` draws the same trace on the bench, in the panel and on the
  big screen), numbers on flags and clamps. Their dials, knobs and buttons are found by position and work by
  clicking or scrolling. Pointing at anything tells its voltage, current and heat (`ui/bench/readings.ts`);
  where a voltage goes up and down within one frame, it tells what it moves between instead of an average
  that means nothing.
- **Trouble** shows too: a part past its limit glows red, then smokes, and goes with a flash
  (`ui/bench/smoke.ts`). How much it smokes comes from its temperature; the puffs are
  decoration. They stand still while the circuit is paused, and with reduced motion there is
  just a small still plume.

**Problems** (`ui/problems.ts`) are one list for the panel, the badges on the bench and the
inspector: why parts broke, what is being pushed too hard right now, and what the static
checks found, worst first. An explanation belongs to a part for as long as the part is
broken, so it goes when the part is replaced or time is rewound, and comes back when that is
undone. The buttons on each card carry out its fix as an ordinary edit with one undo step,
without stopping the circuit.

While powered, buttons, switches and knobs work by hand on the bench (press and hold,
click, drag or scroll); those changes are kept with the circuit but are not undo steps.
The run bar pauses and steps time, sets the speed from 10× down to 1/10,000 slow motion,
restarts from zero, and rewinds through the last minute along a timeline of snapshots.

## Other ways to look

The circuit is only ever edited on the bench. The other views are worked out from the same netlist and the
same frames, share the bench's selection, and let you work buttons, switches and knobs. A
`DiagramController` (`ui/views/diagram.svelte.ts`) handles pointer, keys and camera for both, and
`DiagramCanvas` their frame loop. Pointing at a line of the schematic lights up the metal on the bench it
stands for, and the other way round (`state/pointed.svelte.ts`).

**The schematic** is drawn up from the netlist, never from where things lie on the bench.

1. `units.ts` says which symbols a part becomes (a relay is a coil and its contacts), and `items.ts` which
   nets their pins are on.
2. `rank.ts` decides which net goes above which: what is higher in voltage goes higher on the page. It takes
   that from the wiring and not from the voltages of the moment, so the drawing stays put when a switch
   closes.
3. `arrange.ts` puts the symbols in columns, where lines are short and cross little.
4. `layout.ts` measures it all out. Every net is one level line, every upright line has an `x` of its own, so
   lines of different nets can cross but never touch. The tests read finished drawings back and compare them
   with the netlist, for the ready-made circuits and for hundreds of random ones.

**The charges** are a landscape in which height is voltage. Every net is a level stretch at the height of
its voltage and every part leads from one to another in a column of its own (`terrain.ts`), so nothing gets
in the way of anything else whatever the voltages do. `relief.ts` turns volts into heights and moves them
smoothly; `pieces.ts` draws a battery as a lift, a resistor as a slope with pegs in it, an LED as a drop
with a flash at the bottom, a transistor as a sluice that a trickle opens. `tales.ts` says what is happening
in a part right now. For electrons the whole landscape is upside down.

**Close-ups** (`ui/inside/`) show the inside of one part below the bench. A `CloseUp` is a title, a few
sentences, a sum and a picture of 160×88 art pixels, all of them functions of `Inside`: what the simulation
knows about that part at this moment (voltage and current at each leg, readouts, heat, damage). So an LED
gives as much light as its current, a capacitor has as many charges on its plates as its voltage says, and a
relay's lever moves when it really pulls in. `Motion` adds up how far things have moved, so they speed up
and slow down without jumping, and stand still while time does. The sentences claim things (a hot filament
has so many times its cold resistance, a relay needs this much current), and the tests check them against the
simulator. In a breadboard the picture follows the strip that carries the most.

## Learning layers

Everything there is to learn lies beside the bench and never in its way: nothing is locked, and
nothing needs anything else. It is plain data in `src/content/` (texts, circuits, small functions)
without a line of Svelte, so the tests can read it and run it as well.

- **Texts** use a pinch of Markdown (`rich.ts`), which is turned into plain data that a component
  draws. No HTML gets through. Links go to a page of the guide (`led`), a ready-made circuit
  (`scenario:blinks`), a challenge (`challenge:not`) or out to the web.
- **Benches** are written the way one would say it at a real one (`src/circuits/bench.ts`): a resistor
  across `+5` and `a5`, an LED from `e5` to `e6`. `route.ts` finds a tidy way for every wire, and the
  same bench always gets the same wires.
- **The `Lab`** (`lab.ts`) runs a copy of a circuit with nobody watching: let time go by, turn a knob,
  hold a button, read the voltage at `'chip.out'`, see what broke. The moving pictures of the guide run
  on it, challenges are judged with it, and the tests use it to check what the texts claim.

**The Field Guide** (`guide/`) has a page for every part in the drawer and one for each of the ideas
behind them: what it is, what it is like, and the sums under the hood. Nearly all of them have a moving
picture, a `Demo`: a small circuit with knobs of its own that really runs, for as long as it can be seen, on
a bench or as a look inside one of its parts. From the workbench a page opens over the bench, with a way
back (`ui/state/reader.svelte.ts`), and `problems.ts` knows which page helps with which problem.

**Ready-made circuits** (`scenarios/`) come with things to try and with what is behind them. Opening one
never costs anybody their work: a bench that was worked on is put aside, up to five of them, and can be
brought back (`ui/state/persist.ts`).

**Challenges** (`challenges/`) are benches with something missing. `judge` (`attempt.ts`) tries out a copy
of what somebody built. It finds the parts that the task is about, by their name, then by where they came
from, then because there is no other of their kind. Then it turns the knobs, holds the buttons and reads
what it needs. How a circuit does its job is nobody's business: whatever works is right, as long as nothing
breaks or is pushed too hard and nobody has brought more batteries than there were. It all happens in a
worker, a new one for every try, which is simply stopped when nobody wants to know any more
(`ui/state/judge.svelte.ts`). And because a second of some circuits would take minutes to work out, the judge
runs out of patience after 12 s and says so.

**The narrator and the discoveries** (`story/`) watch the same frames that the bench draws.

- A `Moment` is one frame with the questions that somebody who watches would ask: how much goes through
  this, how much stands across that?
- The `Observer` has a word for what every part does ("shines", "turns"), notices what goes on and off in a
  steady rhythm, and what was done by hand.
- The `Narrator` keeps in mind what it last said about each part and, when it is its turn again, tells what
  is different now. So it never lags behind. Once everything has settled it says where the current goes, what
  it meets on its way and what that costs.
- The `Explorer` looks out for all discoveries at once, whatever somebody builds.

Solved challenges and discoveries are kept in localStorage (`ui/state/progress-data.ts`), for their own sake:
nothing depends on them.

## Testing

- **Unit tests** (Vitest) cover the engine (units, circuits, netlists, DC and transient
  solutions, the runner), heat and damage (when parts break, and that they survive what they
  are rated for), the diagnostics (suggested fixes are carried out and have to work), the
  palette (every theme keeps text readable, the colour code stays distinct), the pixel font,
  settings sanitising, routing, and the editor: undo and redo with merging, also in a circuit
  that changes by itself, the bench's move rules, turning, wire paths, pasting, hit testing,
  the camera, share links and the starter circuits (the first circuit lights its LED at
  about 15 mA), the live view (voltage colours, the same current all the way round a
  series loop, current direction, dot motion, LED brightness), smoke, the instruments (readings against hand
  calculations, triggering, dials found by position whichever way they lie), the problem list, and the other
  views: schematics that connect exactly what the circuit connects, a landscape in which nothing overlaps, and
  close-ups of every part in every state, whose claims are checked against the simulation. The bench is worked
  with a made-up mouse and made-up fingers, and parts are held all over a board to see where they land.
- **What is taught is tested, too.** Every ready-made circuit has to do what its texts say. For the guide, the
  tests quote a sentence with a number in it and then try it out, so one can't change without the other. Every
  challenge can be solved and isn't solved at the beginning. Circuits that are quite different but work have to be
  accepted, and those that are nearly right turned down, with the reason. Every discovery can be made, and the
  narrator is listened to while circuits run, switch, blink and break.
- **End-to-end tests** (Playwright) boot the app, check the start menu and that settings
  survive a reload, build and undo on the workbench, open a share link, keep the circuit
  across a reload, switch the bench on to read the LED's current from the worker, and burn
  that LED: read why, carry out the fix, replace it after a reload, and rewind to before it. They blow the
  fuse of a multimeter and mend it, let the oscilloscope find a signal by itself, look at a circuit in all
  three views, and look inside its parts. They read the guide, solve a challenge with the mouse, make a
  discovery, and build a circuit on a phone with nothing but fingers. And they see to it that the app copes with
  a bad connection, a worker that can't be loaded and a storage that never answers.
- `npm run lint`, `npm run check` (svelte-check and `tsc`) and `npm run build` run in CI on
  every push.
