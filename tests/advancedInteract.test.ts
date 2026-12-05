import { describe, expect, it } from 'vitest';
import { Interactions, type InteractContext, type InteractableDef } from '../src/advanced/interact/Interactions';

const DT = 1 / 60;
const ctx = (over: Partial<InteractContext> = {}): InteractContext => ({
  x: 0, y: 0, z: 0, yaw: 0, held: false, pressed: false, blocked: false, ...over,
});
// yaw 0 → forward is -Z.

function def(id: string, x: number, z: number, extra: Partial<InteractableDef> = {}): InteractableDef & { done: number } {
  const d = {
    id, position: { x, y: 0, z }, radius: 2, label: id, holdTime: 0.5, done: 0,
    onComplete() { d.done++; },
    ...extra,
  };
  return d;
}

function hold(it: Interactions, seconds: number, c: Partial<InteractContext> = {}) {
  let st = it.update(DT, ctx({ held: true, pressed: true, ...c }));
  for (let t = DT; t < seconds; t += DT) st = it.update(DT, ctx({ held: true, ...c }));
  return st;
}

describe('Interactions (C6)', () => {
  it('focuses the only target in range and nothing out of range', () => {
    const it = new Interactions();
    it.register(def('a', 0, -1.5));
    it.register(def('far', 0, -5));
    expect(it.update(DT, ctx()).focusId).toBe('a');
    expect(it.update(DT, ctx({ x: 10 })).focusId).toBeNull();
  });

  it('prefers the target in front at equal distance', () => {
    const it = new Interactions();
    it.register(def('behind', 0, 1.5));
    it.register(def('front', 0, -1.5));
    expect(it.update(DT, ctx()).focusId).toBe('front');
  });

  it('keeps focus (hysteresis) when a neighbour is only slightly better', () => {
    const it = new Interactions();
    it.register(def('a', -0.5, -1.2));
    it.register(def('b', 0.5, -1.2));
    const first = it.update(DT, ctx({ x: -0.1 })).focusId;
    expect(first).toBe('a');
    // Drift a little toward b: still a.
    expect(it.update(DT, ctx({ x: 0.1 })).focusId).toBe('a');
    // Clearly closer to b: switches.
    expect(it.update(DT, ctx({ x: 0.6 })).focusId).toBe('b');
  });

  it('completes after holding for holdTime, not before', () => {
    const it = new Interactions();
    const a = def('a', 0, -1);
    it.register(a);
    hold(it, 0.4);
    expect(a.done).toBe(0);
    const st = hold(it, 0.2);
    expect(a.done).toBe(1);
    expect(st.completedId === 'a' || a.done === 1).toBe(true);
  });

  it('drains progress on early release and cancels when moving out of range', () => {
    const it = new Interactions();
    const a = def('a', 0, -1);
    it.register(a);
    const st = hold(it, 0.3);
    expect(st.progress).toBeGreaterThan(0.5);
    let after = it.update(DT, ctx());
    for (let i = 0; i < 20; i++) after = it.update(DT, ctx());
    expect(after.progress).toBe(0);
    hold(it, 0.3);
    expect(it.update(DT, ctx({ held: true, x: 5 })).focusId).toBeNull();
    expect(a.done).toBe(0);
  });

  it('cannot progress while blocked (airborne / stunned) and cancel() resets', () => {
    const it = new Interactions();
    const a = def('a', 0, -1);
    it.register(a);
    hold(it, 1, { blocked: true });
    expect(a.done).toBe(0);
    hold(it, 0.3);
    it.cancel();
    expect(it.update(DT, ctx({ held: true })).progress).toBe(0); // must release first
    it.update(DT, ctx()); // release
    hold(it, 0.6);
    expect(a.done).toBe(1);
  });

  it('one long hold does not chain-steal the next target', () => {
    const it = new Interactions();
    const a = def('a', 0, -1);
    const b = def('b', 0.3, -1.1);
    a.canUse = () => a.done === 0; // stolen → gone
    it.register(a);
    it.register(b);
    hold(it, 2);
    expect(a.done + b.done).toBe(1);
  });

  it('instant targets (holdTime 0) fire on press only', () => {
    const it = new Interactions();
    const k = def('kiosk', 0, -1, { holdTime: 0 });
    it.register(k);
    it.update(DT, ctx({ held: true }));
    expect(k.done).toBe(0);
    it.update(DT, ctx({ held: true, pressed: true }));
    expect(k.done).toBe(1);
  });

  it('respects canUse and priority', () => {
    const it = new Interactions();
    it.register(def('kiosk', 0, -1, { priority: 0 }));
    const relic = def('relic', 0, -1.4, { priority: 1 });
    it.register(relic);
    expect(it.update(DT, ctx()).focusId).toBe('relic');
    relic.canUse = () => false;
    expect(it.update(DT, ctx()).focusId).toBe('kiosk');
  });
});
