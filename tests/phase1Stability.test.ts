import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import { computeTexelSnappedShadowTarget } from '../src/core/GameEngine';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { CURRENT_SAVE_VERSION, sanitizeSaveData } from '../src/state/SaveManager';
import { EconomySystem } from '../src/systems/EconomySystem';
import { ModalManager } from '../src/ui/ModalManager';
import { ArenaDecor } from '../src/world/ArenaDecor';

describe('Phase 1 Stability, Texel-Snapped Shadows & Anti-Flash', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('snaps directional shadow target to texel grid increments in light space', () => {
    const sunOffset = new THREE.Vector3(20, 24, 14);
    const frustumW = 36; // -18..+18
    const mapSize = 2048;
    const texel = frustumW / mapSize;

    const outA = new THREE.Vector3();
    const outB = new THREE.Vector3();
    computeTexelSnappedShadowTarget(new THREE.Vector3(0, 0, 0), sunOffset, frustumW, mapSize, outA);
    // Tiny movement < 0.2 texel stays snapped at exact same world texel position
    computeTexelSnappedShadowTarget(
      new THREE.Vector3(texel * 0.15, 0, texel * 0.1),
      sunOffset,
      frustumW,
      mapSize,
      outB
    );
    expect(outA.distanceTo(outB)).toBeLessThan(1e-6);

    // Stepping by >= 1.5 texels produces a quantized snap shift
    computeTexelSnappedShadowTarget(new THREE.Vector3(texel * 1.6, 0, 0), sunOffset, frustumW, mapSize, outB);
    expect(outA.distanceTo(outB)).toBeGreaterThan(texel * 0.5);
  });

  it('configures Phase 1 camera depth precision, tight shadow frustum, and shader precompile', () => {
    const src = new TextDecoder('utf-8').decode(readFileSync(resolve(process.cwd(), 'src/core/GameEngine.ts')));
    // near 0.25 (wall-hug camera) / far 180: ratio 720 keeps depth precision without z-fighting.
    expect(src).toMatch(/0\.25,[^\n]*\n      180/);
    expect(src).toContain('this.dirLight.shadow.camera.near = 10');
    expect(src).toContain('this.dirLight.shadow.camera.far = 70');
    expect(src).toContain('this.dirLight.shadow.camera.left = -18');
    expect(src).toContain('this.dirLight.shadow.camera.right = 18');
    expect(src).toContain('this.dirLight.shadow.bias = -0.0005');
    expect(src).toContain('this.dirLight.shadow.normalBias = 0.02');
    expect(src).toContain('precompile()');
    expect(src).toContain('this.renderer.compile(this.scene, this.camera)');
  });

  it('caps alarm brightness pulses below 3 Hz and honors Reduce Flashing setting', () => {
    const decorSrc = new TextDecoder('utf-8').decode(readFileSync(resolve(process.cwd(), 'src/world/ArenaDecor.ts')));
    expect(decorSrc).not.toContain('elapsed * 16');
    expect(decorSrc).toContain('reduceFlashing');

    const bus = new EventBus();
    const store = new GameStore(bus);
    const decor = new ArenaDecor(store);
    store.wardenState = 'CHASE';
    store.setReduceFlashing(true);

    decor.update(0.25);
    const alarmMat = (decor as unknown as { alarmMat: THREE.MeshBasicMaterial }).alarmMat;
    const r0 = alarmMat.color.r;
    const g0 = alarmMat.color.g;
    decor.update(0.4);
    // Steady brightness under Reduce Flashing
    expect(alarmMat.color.r).toBeCloseTo(r0);
    expect(alarmMat.color.g).toBeCloseTo(g0);
  });

  it('migrates save schema to v4 preserving reduceFlashing and renders Settings toggle', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const audioStub = { setAdMute: () => {} };
    const adManager = new AdManager(
      sdk,
      { setAdPaused: () => {} } as never,
      audioStub as never,
      bus
    );

    const modals = new ModalManager(document.body, store, economy, adManager, bus);
    modals.openSettingsModal(
      () => {},
      () => {}
    );

    expect(document.body.textContent).toContain('Reduce Flashing');
    const btns = Array.from(document.body.querySelectorAll('button'));
    const flashBtn = btns.find((b) => b.textContent?.trim() === 'OFF' && b.closest('.modal-item')?.textContent?.includes('Reduce Flashing'));
    expect(flashBtn).toBeTruthy();
    flashBtn?.click();
    expect(store.state.settings.reduceFlashing).toBe(true);

    const migrated = sanitizeSaveData({ version: 3, cash: 250, settings: { muted: true, quality: 'low' } });
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.cash).toBe(250);
    expect(migrated.settings.reduceFlashing).toBe(false);
    modals.dispose();
  });
});
