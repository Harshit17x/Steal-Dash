import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/core/AudioManager';
import { EventBus } from '../src/core/EventBus';
import { ParticlePool } from '../src/world/ParticlePool';
import { MILESTONE_EVERY } from '../src/data/baseTierConfig';

describe('V4 AG-7 Audio + Pooled VFX', () => {
  it('exposes V4 audio stingers, siren, cracking, checkpoint, void, notification, and house cues', () => {
    const bus = new EventBus();
    const audio = new AudioManager(bus);
    const playToneSpy = vi.spyOn(audio, 'playTone').mockImplementation(() => {});
    const floorSpy = vi.spyOn(audio, 'playFloorUnlockFanfare');
    const milestoneSpy = vi.spyOn(audio, 'playWingMilestoneJingle');

    vi.useFakeTimers();
    audio.playCheckpointChime();
    audio.playVoidRespawn();
    audio.playFloorUnlockFanfare();
    audio.playWingMilestoneJingle();
    audio.playNotificationChime(0);
    audio.playNotificationChime(1);
    audio.playAlertStinger(1);
    audio.playAlertStinger(2);
    audio.playAlertStinger(3);
    audio.playCrackingTick(1.0, 0);
    audio.playCrackingTick(1.05, 0.5); // throttled inside 0.2s window
    audio.playCrackingTick(1.3, 1);
    audio.playRelockClunk();
    vi.runAllTimers();
    vi.useRealTimers();

    const crackCalls = playToneSpy.mock.calls.filter((c) => c[2] === 0.055);
    expect(crackCalls.length).toBe(2);
    expect(crackCalls[1]![0]).toBeGreaterThan(crackCalls[0]![0]);
    expect(playToneSpy.mock.calls.length).toBeGreaterThanOrEqual(21);
    floorSpy.mockClear();
    milestoneSpy.mockClear();

    // EventBus HOUSE_TIER_PURCHASED routes newFloor -> floor fanfare, 5-level -> milestone jingle
    bus.emit('HOUSE_TIER_PURCHASED', { floor: 1, room: 0, tier: 1, cost: 12000, vaultLevel: 1, newFloor: true });
    expect(floorSpy).toHaveBeenCalledTimes(1);

    bus.emit('HOUSE_TIER_PURCHASED', { floor: 1, room: 1, tier: 2, cost: 18000, vaultLevel: MILESTONE_EVERY, newFloor: false });
    expect(milestoneSpy).toHaveBeenCalledTimes(1);

    audio.dispose();
  });

  it('spawns pooled 8-24 instance VFX bursts without reallocating meshes', () => {
    const bus = new EventBus();
    const pool = new ParticlePool(bus);

    expect(pool.spawnCheckpointPulse(0, 1, 0)).toBe(20);
    expect(pool.spawnVoidRespawnBurst(2, 1, 2)).toBe(20);
    expect(pool.spawnLockPickSparks(-2, 1, -2)).toBe(18);
    expect(pool.spawnLandingDust(1, 0, -1)).toBe(8);
    expect(pool.spawnFloorFountain(0, 4, 48)).toBe(24);

    // Simulate ticks + full expiration so pool slots return cleanly
    for (let i = 0; i < 16; i++) {
      pool.update(0.1);
    }
    expect(pool.spawnFloorFountain(0, 8, 48)).toBe(24);
  });
});
