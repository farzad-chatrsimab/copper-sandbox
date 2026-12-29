/** Device models by part type. */
import type { CompiledPart } from '../netlist';
import { OpAmp, Regulator, TempSensor, Timer } from './chips';
import type { Device, DeviceEvent } from './device';
import { Motor, Relay, Speaker } from './electromech';
import { Generator, Meter, Scope } from './instruments';
import { LedArray, PhotoTransistor, SolarPanel } from './light';
import { Bulb, Button, Capacitor, Fuse, Inductor, Ldr, Ntc, Pot, Resistor, Switch } from './passive';
import { Bjt, Bridge, Diode, Mosfet } from './semis';
import { Battery, Supply } from './sources';

export type { Device, DeviceEvent, Facts, Fault, PartSound, Strain } from './device';

/** The physics for a part, or null for parts with none of their own (ground symbols, flags). */
export function createDevice(
  part: CompiledPart,
  nodes: number[],
  emit: (e: DeviceEvent) => void,
): Device | null {
  const ctx = { id: part.id, label: part.label, type: part.type, props: part.props, nodes, emit };
  const legNames = part.legs.map((l) => l.name);
  switch (part.type) {
    case 'resistor':
      return new Resistor(ctx);
    case 'speaker':
      return new Speaker(ctx);
    case 'ldr':
      return new Ldr(ctx);
    case 'ntc':
      return new Ntc(ctx);
    case 'pot':
      return new Pot(ctx);
    case 'switch':
    case 'slide':
    case 'tilt':
    case 'reed':
      return new Switch(ctx);
    case 'button':
      return new Button(ctx);
    case 'fuse':
      return new Fuse(ctx);
    case 'bulb':
      return new Bulb(ctx);
    case 'capacitor':
    case 'electrolytic':
      return new Capacitor(ctx);
    case 'inductor':
      return new Inductor(ctx);
    case 'battery':
      return new Battery(ctx);
    case 'supply':
      return new Supply(ctx);
    case 'solar':
      return new SolarPanel(ctx);
    case 'generator':
      return new Generator(ctx);
    case 'meter':
      return new Meter(ctx);
    case 'scope':
      return new Scope(ctx);
    case 'diode':
    case 'zener':
    case 'led':
    case 'buzzer':
      return new Diode(ctx);
    case 'rgb':
    case 'display':
      return new LedArray(ctx, legNames);
    case 'bridge':
      return new Bridge(ctx);
    case 'phototransistor':
      return new PhotoTransistor(ctx);
    case 'regulator':
      return new Regulator(ctx, legNames);
    case 'opamp':
      return new OpAmp(ctx, legNames);
    case 'timer':
      return new Timer(ctx, legNames);
    case 'tmp36':
      return new TempSensor(ctx, legNames);
    case 'npn':
    case 'pnp':
      return new Bjt(ctx, legNames);
    case 'nmos':
    case 'pmos':
      return new Mosfet(ctx, legNames);
    case 'motor':
      return new Motor(ctx);
    case 'relay':
      return new Relay(ctx);
    default:
      return null;
  }
}
