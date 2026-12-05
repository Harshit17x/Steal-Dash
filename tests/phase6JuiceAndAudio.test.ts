import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AudioManager } from '../src/core/AudioManager';
import { EventBus, type HeldLoot } from '../src/core/EventBus';
import { GameStore } from '../src/state/GameStore';
import { HudController } from '../src/ui/HudController';
import { ParticlePool } from '../src/world/ParticlePool';

describe('Phase 6 Juice, Procedural Audio & Chromebook Shadow Tuning', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('spawns coin-arc particles on LOOT_PLACED and PAD_PURCHASED that home toward camera', () => {
    const bus = new EventBus();
    const pool = new ParticlePool(bus);

    const mythicLoot: HeldLoot = {
      relicId: 'mythic_egg',
      name: 'Mythic Egg',
      rarity: 'mythic',
      mutation: 'normal',
      weight: 0.72,
      effectiveCashPerSec: 6500,
      meshName: 'relic_mythic_egg',
    };

    const initialVersion = pool.mesh.instanceMatrix.version;
    bus.emit('LOOT_PLACED', {
      slotIndex: 0,
      loot: mythicLoot,
      swappedBonus: 0,
      isFirstMythic: true,
      position: { x: 0, y: 1, z: 22 },
    });
    bus.emit('PAD_PURCHASED', {
      padId: 'pad_ped2',
      cost: 180,
      position: { x: -4, y: 0.2, z: 22 },
    });

    const camPos = new THREE.Vector3(0, 6, 30);
    // Advance past initial upward burst (0.28 * 0.65s) into homing pull toward camera
    pool.update(0.25, camPos);
    pool.update(0.15, camPos);

    expect(pool.mesh.instanceMatrix.version).toBeGreaterThan(initialVersion);

    const m = new THREE.Matrix4();
    pool.mesh.getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.z).toBeGreaterThan(22);
    expect(p.y).toBeGreaterThan(1.5);
  });

  it('flashes HUD screen white when picking up a Mythic relic', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const bus = new EventBus();
    const store = new GameStore(bus);

    new HudController(host, store, bus, {
      onOpenShop: () => {},
      onOpenPets: () => {},
      onOpenQuests: () => {},
      onOpenRebirth: () => {},
      onOpenSettings: () => {},
      onTriggerInteract: () => {},
    });

    const flashEl = host.querySelector('.hud-screen-flash') as HTMLDivElement;
    expect(flashEl).toBeTruthy();
    expect(flashEl.classList.contains('is-flashing')).toBe(false);

    bus.emit('LOOT_PICKED_UP', {
      loot: {
        relicId: 'mythic_egg',
        name: 'Mythic Egg',
        rarity: 'mythic',
        mutation: 'normal',
        weight: 0.72,
        effectiveCashPerSec: 6500,
        meshName: 'relic_mythic_egg',
      },
      zone: 3,
      position: { x: 0, y: 0.5, z: -42 },
    });

    expect(flashEl.classList.contains('is-flashing')).toBe(true);
  });

  it('enforces userMuted and adMuted strictly across footsteps, landing, and chase/ambient loops', () => {
    const bus = new EventBus();
    const audio = new AudioManager(bus);
    const oscStartSpy = vi.fn();

    // Provide minimal AudioContext mock so real playTone mute checks run
    (audio as unknown as { ctx: unknown }).ctx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        start: oscStartSpy,
        stop: () => {},
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
      }),
      close: async () => {},
    };

    audio.playFootstep();
    audio.playLand();
    expect(oscStartSpy).toHaveBeenCalledTimes(2);

    // Chase alarm loop & ambient loop when unmuted
    bus.emit('WARDEN_STATE_CHANGED', { state: 'CHASE', position: { x: 0, y: 0, z: -20 } });
    audio.update(0.8, false, -20);
    expect(oscStartSpy.mock.calls.length).toBeGreaterThanOrEqual(3);

    const countBeforeMute = oscStartSpy.mock.calls.length;
    audio.setAdMute(true);
    audio.playFootstep();
    audio.playLand();
    audio.update(1.5, false, -20);
    expect(oscStartSpy.mock.calls.length).toBe(countBeforeMute);

    audio.setAdMute(false);
    audio.setUserMuted(true);
    audio.playFootstep();
    audio.playLand();
    audio.update(1.5, false, 20);
    expect(oscStartSpy.mock.calls.length).toBe(countBeforeMute);

    audio.dispose();
  });

  it('tunes GameEngine shadow frustum to +-18 and includes camera shake, FOV kick, and slow-mo', () => {
    const src = new TextDecoder('utf-8').decode(readFileSync(resolve(process.cwd(), 'src/core/GameEngine.ts')));
    expect(src).toContain('this.dirLight.shadow.camera.left = -18');
    expect(src).toContain('this.dirLight.shadow.camera.right = 18');
    expect(src).toContain('triggerCameraShake');
    expect(src).toContain('triggerDashFovKick');
    expect(src).toContain('triggerSlowMo');
  });
});
