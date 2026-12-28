import { Lab } from '../../../src/content/lab';
import { Moment, Story } from '../../../src/content/story';
import { compileNetlist, type Circuit, type Netlist, type Props, type SimFrame } from '../../../src/engine';

/** The circuit in one moment. */
export interface Still {
  frame: SimFrame;
  netlist: Netlist;
}

/** Runs a circuit the way the workbench does, with somebody watching: about 30 looks a second. */
export class Stage {
  readonly lab: Lab;
  readonly story = new Story();
  /** What the narrator said, and when (real time, s). */
  readonly lines: { at: number; text: string }[] = [];
  /** Discoveries, and what there was to add. */
  readonly found = new Map<string, string>();
  netlist: Netlist;
  /** Whether anybody listens to the narrator. */
  tell = true;
  /** Real time (ms). */
  now = 0;
  private looks = 0;
  private losses = 0;

  constructor(
    circuit: Circuit,
    /** Simulated seconds in a real one. */
    public speed = 1,
  ) {
    this.lab = new Lab(circuit);
    this.netlist = compileNetlist(this.lab.circuit);
  }

  /** Let so much real time go by (s). */
  go(seconds: number): this {
    for (const end = this.now + seconds * 1000 - 1; this.now < end;) {
      // (Frames never come at a perfectly steady pace.)
      const ms = 31 + ((this.looks++ * 7) % 5);
      this.lab.run((ms / 1000) * this.speed);
      this.now += ms;
      const { broken } = this.lab;
      while (this.losses < broken.length) {
        const { part, why } = broken[this.losses++]!;
        this.story.broke(part, why);
        this.netlist = compileNetlist(this.lab.circuit);
      }
      this.look(this.lab.frame);
    }
    return this;
  }

  /** A picture of this moment… */
  still(): Still {
    return { frame: structuredClone(this.lab.frame), netlist: this.netlist };
  }

  /** …to go back to. (The circuit in the lab goes on from where it is.) */
  back({ frame, netlist }: Still, later = 0): this {
    this.now += 33;
    this.netlist = netlist;
    this.look({ ...frame, t: frame.t + later });
    return this;
  }

  /** Time stands still in the circuit, for so many real seconds. */
  wait(seconds: number): this {
    for (const end = this.now + seconds * 1000; this.now < end;) {
      this.now += 100;
      const line = this.story.wait(this.now);
      if (line) this.lines.push({ at: this.now / 1000, text: line });
    }
    return this;
  }

  private look(frame: SimFrame): void {
    const { line, found } = this.story.look(new Moment(frame, this.netlist, this.speed), this.now, this.tell);
    if (line) this.lines.push({ at: this.now / 1000, text: line });
    for (const { id, more } of found) if (!this.found.has(id)) this.found.set(id, more);
  }

  /** Turn a knob, flip a switch… */
  set(id: string, props: Props): this {
    this.lab.set(id, props);
    this.netlist = compileNetlist(this.lab.circuit);
    return this;
  }

  press(id: string, down = true): this {
    this.lab.press(id, down);
    return this;
  }

  /** What was said, without the times. */
  get said(): string[] {
    return this.lines.map((l) => l.text);
  }

  get last(): string {
    return this.said.at(-1) ?? '';
  }
}
