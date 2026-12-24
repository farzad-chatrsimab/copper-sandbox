/** Device models by part type. */
import type { CompiledPart } from '../netlist';
import type { Device, DeviceEvent } from './device';
import { Motor, Relay } from './electromech';
import { Bulb, Button, Capacitor, Fuse, Inductor, Ldr, Ntc, Pot, Resistor, Switch } from './passive';
import { Bjt, Diode, Mosfet } from './semis';
import { Battery } from './sources';

export type { Device, DeviceEvent, Facts, Fault, PartSound, Strain } from './device';

/** The physics for a part, or null for parts with none of their own (ground symbols). */
export function createDevice(
  part: CompiledPart,
  nodes: number[],
  emit: (e: DeviceEvent) => void,
): Device | null {
  const ctx = { id: part.id, label: part.label, type: part.type, props: part.props, nodes, emit };
  const legNames = part.legs.map((l) => l.name);
  switch (part.type) {
    case 'resistor':
    case 'speaker':
      return new Resistor(ctx);
    case 'ldr':
      return new Ldr(ctx);
    case 'ntc':
      return new Ntc(ctx);
    case 'pot':
      return new Pot(ctx);
    case 'switch':
    case 'slide':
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
    case 'diode':
    case 'zener':
    case 'led':
    case 'buzzer':
      return new Diode(ctx);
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
