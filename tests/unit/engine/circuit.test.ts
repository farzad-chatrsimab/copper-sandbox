import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { normalizeCircuit, partLabels } from '../../../src/engine/circuit';
import { CIRCUIT_FORMAT } from '../../../src/engine/types';

describe('normalizeCircuit', () => {
  it('round-trips a valid circuit', () => {
    const b = new CircuitBuilder('Test');
    const bat = b.part('battery', 0, 0, { kind: 'aa2' });
    const r = b.part('resistor', 10, 0, { ohms: 1000 });
    b.connect(bat, '+', r, 'a');
    b.note(0, 10, 'hello');
    const { circuit, problems } = normalizeCircuit(JSON.parse(JSON.stringify(b.circuit)));
    expect(problems).toEqual([]);
    expect(circuit).toEqual(b.circuit);
  });

  it('turns junk into an empty circuit with a note', () => {
    expect(normalizeCircuit(null).circuit.parts).toEqual([]);
    expect(normalizeCircuit('nope').problems[0]).toMatch(/not a circuit/);
  });

  it('drops unknown parts, duplicate ids and broken wires', () => {
    const { circuit, problems } = normalizeCircuit({
      format: CIRCUIT_FORMAT,
      name: 'x',
      parts: [
        { id: 'p1', type: 'resistor', x: 0, y: 0 },
        { id: 'p1', type: 'resistor', x: 5, y: 0 },
        { id: 'p2', type: 'flux-capacitor', x: 0, y: 0 },
        { id: 'p3 bad', type: 'led', x: 0, y: 0 },
      ],
      wires: [
        { id: 'w1', a: [0, 0], b: [3, 0] },
        { id: 'w2', a: [0, 0] },
        { id: 'w3', a: [1, 1], b: [1, 1] },
      ],
    });
    expect(circuit.parts.map((p) => p.id)).toEqual(['p1']);
    expect(circuit.wires.map((w) => w.id)).toEqual(['w1']);
    expect(problems.length).toBeGreaterThan(0);
  });

  it('clamps values into range and fills in defaults', () => {
    const { circuit } = normalizeCircuit({
      format: CIRCUIT_FORMAT,
      parts: [
        { id: 'p1', type: 'resistor', x: 1e9, y: -3.6, rot: 7, props: { ohms: -5, watts: 3, bogus: 1 } },
        { id: 'p2', type: 'led', x: 0, y: 0, props: { color: 'ultraviolet' } },
      ],
    });
    const [r, led] = circuit.parts;
    expect(r!.x).toBe(5000);
    expect(r!.y).toBe(-4);
    expect(r!.rot).toBe(3);
    expect(r!.props.ohms).toBe(1);
    expect(r!.props.watts).toBe(0.25);
    expect(r!.props).not.toHaveProperty('bogus');
    expect(led!.props.color).toBe('red');
  });
});

describe('partLabels', () => {
  it('numbers unlabelled parts around the labelled ones', () => {
    const { circuit } = normalizeCircuit({
      format: CIRCUIT_FORMAT,
      parts: [
        { id: 'a', type: 'resistor', x: 0, y: 0, label: 'R1' },
        { id: 'b', type: 'resistor', x: 0, y: 2 },
        { id: 'c', type: 'led', x: 0, y: 4 },
      ],
    });
    const labels = partLabels(circuit);
    expect(labels.get('b')).toBe('R2');
    expect(labels.get('c')).toBe('LED1');
  });
});
