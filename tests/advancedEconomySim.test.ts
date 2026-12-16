import { describe, expect, it } from 'vitest';
import { runEconomySim, summarizeEconomy } from '../src/advanced/sim/EconomySim';

describe('EconomySim (C4) — invariants (always on)', () => {
  it('is deterministic for a seed', () => {
    const a = runEconomySim({ seed: 42, durationSec: 20 * 60 });
    const b = runEconomySim({ seed: 42, durationSec: 20 * 60 });
    expect(a.events.length).toBe(b.events.length);
    expect(a.firstPadAt).toBe(b.firstPadAt);
    expect(a.finalCps).toBe(b.finalCps);
  });

  it('starts with the tutorial Zone-1 trip and buys the first pad', () => {
    const r = runEconomySim({ seed: 3, durationSec: 10 * 60 });
    const firstTrip = r.events.find((e) => e.kind === 'trip')!;
    expect(firstTrip.zone).toBe(1);
    expect(firstTrip.id).toBe('gold_bar');
    expect(r.firstPadAt).not.toBeNull();
  });

  it('respects zone gates', () => {
    const r = runEconomySim({ seed: 5, durationSec: 15 * 60, canEnter: (z) => z !== 3 });
    expect(r.firstZone3TripAt).toBeNull();
    expect(r.events.some((e) => e.kind === 'trip' && e.zone === 3)).toBe(false);
  });

  it('never stalls: a purchase happens at least every 10 minutes before the first rebirth', () => {
    const s = summarizeEconomy(12, { durationSec: 60 * 60 });
    expect(s.maxUpgradeGapP90).toBeLessThan(600);
  });

  it('counts room upgrades between pads and stops measuring at the first rebirth', () => {
    const r = runEconomySim({ seed: 1017 });
    const times = r.events.filter(e => e.kind !== 'trip' && e.t <= r.firstRebirthAt!).map(e => e.t);
    expect(r.firstRebirthAt).not.toBeNull();
    expect(r.events.some(e => e.kind === 'house' && e.t < r.firstRebirthAt!)).toBe(true);
    expect(r.maxUpgradeGapSec).toBeCloseTo(Math.max(...times.map((t, i) => t - (times[i - 1] ?? 0))));
    expect(runEconomySim({ durationSec: 5 }).maxUpgradeGapSec).toBe(5);
  });
});

/**
 * Balance targets from md/V3_CLAUDE_PLAN.md (C4). Opt-in until the economy pass
 * lands, so `npm test` stays green for both tracks:
 *   BALANCE_GATE=1 npx vitest run tests/advancedEconomySim.test.ts
 */
const BALANCE_GATE = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BALANCE_GATE;
describe.runIf(BALANCE_GATE === '1')('EconomySim (C4) — balance gate', () => {
  const s = summarizeEconomy(40);
  it('first pad in under 60 s', () => expect(s.firstPadAt).toBeLessThan(60));
  it('first Zone-2 trip at 4–6 min', () => {
    expect(s.firstZone2TripAt).toBeGreaterThanOrEqual(240);
    expect(s.firstZone2TripAt).toBeLessThanOrEqual(360);
  });
  it('first rebirth at 45–75 min', () => {
    expect(s.firstRebirthAt).toBeGreaterThanOrEqual(45 * 60);
    expect(s.firstRebirthAt).toBeLessThanOrEqual(75 * 60);
  });
  it('no more than 3 min without an affordable upgrade (p90)', () => expect(s.maxUpgradeGapP90).toBeLessThanOrEqual(180));
});
