import { describe, expect, it } from 'vitest';
import { DayNightCycle } from '../src/advanced/cycle/DayNightCycle';
import { EventBus } from '../src/core/EventBus';
import { rollRelicNightAware } from '../src/world/LootSpawner';
import { RARITY_RANK } from '../src/data/lootConfig';

describe('DayNightCycle (C3)', () => {
  it('runs 4.5 min of day then 1.5 min of night and emits each flip once', () => {
    const bus = new EventBus();
    const events: string[] = [];
    bus.on('NIGHT_STARTED', () => events.push('start'));
    bus.on('NIGHT_ENDED', () => events.push('end'));
    const c = new DayNightCycle(bus);
    expect(c.getCycle()).toEqual({ phase: 'day', remaining: 270 });
    for (let i = 0; i < 269 * 10; i++) c.update(0.1);
    expect(c.getCycle().phase).toBe('day');
    for (let i = 0; i < 20; i++) c.update(0.1);
    expect(c.getCycle().phase).toBe('night');
    expect(c.getCycle().remaining).toBeGreaterThan(88);
    expect(c.getCycle().remaining).toBeLessThanOrEqual(90);
    for (let i = 0; i < 90 * 10; i++) c.update(0.1);
    expect(c.getCycle().phase).toBe('day');
    expect(events).toEqual(['start', 'end']);
  });

  it('night factor is 0 in day, 1 in night, and continuous everywhere (no lighting pops)', () => {
    const c = new DayNightCycle();
    expect(c.factorAt(100)).toBe(0);
    expect(c.factorAt(300)).toBe(1);
    expect(c.factorAt(270)).toBeCloseTo(0.5);
    let prev = c.factorAt(0);
    let maxStep = 0;
    for (let t = 0.05; t <= c.period + 0.05; t += 0.05) {
      const f = c.factorAt(t);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
      maxStep = Math.max(maxStep, Math.abs(f - prev));
      prev = f;
    }
    // 8 s smoothstep → max slope 1.5/8 per second → < 0.01 per 50 ms.
    expect(maxStep).toBeLessThan(0.01);
  });

  it('night spawns roll rarer relics; day spawns are unchanged', () => {
    const rng = mulberry(5);
    const share = (boost: number) => {
      let rare = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) {
        const r = rollRelicNightAware(2, 80, boost, rng);
        if (RARITY_RANK[r.rarity] >= RARITY_RANK.epic) rare++;
      }
      return rare / n;
    };
    const day = share(0);
    const dusk = share(0.4);
    const night = share(1);
    expect(Math.abs(dusk - day)).toBeLessThan(0.02);
    expect(night).toBeGreaterThan(day * 1.5);
    expect(night).toBeLessThan(day * 2.05);
  });
});

function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
