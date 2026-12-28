/**
 * The Copper Sandbox engine: circuits, parts, the netlist compiler and the analog
 * simulator. Pure TypeScript with no DOM: it runs in a Web Worker, in tests, anywhere.
 */
export * from './types';
export * from './units';
export {
  emptyCircuit,
  normalizeCircuit,
  cloneCircuit,
  nextId,
  nextLabel,
  hasName,
  partLabels,
  circuitIds,
} from './circuit';
export { CircuitBuilder } from './builder';
export { PART_DEFS, PART_TYPES, CATEGORIES, cleanProp, resolveProps, partLegs } from './parts/defs';
export type { PartDef, PropSpec, LegDef, Category, Rect } from './parts/defs';
export { legsOf, bodyOf, holesOf, layoutOf, boardLayout, rotate, rotateRect, inRect } from './geometry';
export type { PlacedLeg, PlacedHole, BoardLayout } from './geometry';
export { compileNetlist, legNet } from './netlist';
export type { Netlist, Net, NetEdge, CompiledPart, CompiledLeg } from './netlist';
export { Simulator } from './sim/simulator';
export type { SimFrame, SimSnapshot, SimOptions } from './sim/simulator';
export { CurrentSolver, distributeCurrents } from './sim/currents';
export type { CurrentGraph } from './sim/currents';
export type { DeviceEvent } from './devices';
export { damageOf, damageProps, damageText } from './parts/damage';
export type { Damage } from './parts/damage';
export { ROOM } from './parts/heat';
export * from './instruments';
export { applyChange, mended, turnedRound } from './diagnose';
export * from './session/protocol';
