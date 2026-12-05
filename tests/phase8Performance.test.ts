import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import { AdaptiveQualityController } from '../src/core/GameEngine';
import { Toasts } from '../src/ui/Toasts';
import { ParticlePool } from '../src/world/ParticlePool';

describe('Phase 8: Adaptive Quality, Zero-GC Object Pools & Performance', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  it('steps down quality after 3s < 50 FPS (shadows -> DPR1 -> particles 0.5x -> decor off) and recovers after 20s > 58 FPS', () => {
    const aq = new AdaptiveQualityController();
    expect(aq.getTier()).toBe(0);

    // 4 steps down: each takes 3.0s below 50 FPS
    for (let expectedTier = 1; expectedTier <= 4; expectedTier++) {
      let last = { changed: false, tier: 0 };
      for (let i = 0; i < 6; i++) {
        last = aq.update(42, 0.5);
      }
      expect(last.changed).toBe(true);
      expect(last.tier).toBe(expectedTier);
    }

    // Stays clamped at tier 4 even with prolonged low FPS
    expect(aq.update(30, 5.0).tier).toBe(4);

    // Recovery: 20s above 58 FPS steps back up 4 -> 3 -> 2 -> 1 -> 0
    for (let expectedTier = 3; expectedTier >= 0; expectedTier--) {
      for (let i = 0; i < 20; i++) {
        aq.update(60, 1.0);
      }
      expect(aq.getTier()).toBe(expectedTier);
    }
  });

  it('scales ParticlePool bursts via densityScale and pools Toasts DOM slots with zero leaks', () => {
    const bus = new EventBus();
    const particles = new ParticlePool(bus);
    particles.setDensityScale(0.5);
    expect(particles.getDensityScale()).toBe(0.5);

    particles.spawnBurst(0, 1, 0, 0xffc531, 10);
    particles.update(0.05, new THREE.Vector3(0, 5, 10));

    const host = document.createElement('div');
    document.body.appendChild(host);
    const toasts = new Toasts(host);
    expect(toasts.getPoolSize()).toBe(4);

    // Triggering 12 toasts keeps exact 4 pre-allocated DOM children
    for (let i = 0; i < 12; i++) {
      toasts.show(`Message #${i}`, { variant: 'gold', icon: 'star' });
    }
    expect(host.querySelectorAll('.sd-toast').length).toBe(4);
    vi.useRealTimers();
  });
});
