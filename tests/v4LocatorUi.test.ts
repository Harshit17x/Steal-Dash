import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LOCATOR_SHOW_SEC } from '../src/advanced/guide/GuideDirector';
import { InputManager } from '../src/core/InputManager';
import { LocatorCompass, compassRoleForKind, projectCompassPip } from '../src/ui/LocatorCompass';
import { MobileControls } from '../src/ui/MobileControls';

function makeCamera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(60, 1280 / 720, 0.1, 200);
  cam.position.set(0, 5, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

describe('V4 AG-9 Locator & Compass UI', () => {
  it.each([[1280,720,140],[390,844,245],[844,390,140]])('keeps the donation marker clear of loot at %ix%i', (width,height,gap) => {
    const compass = new LocatorCompass(document.createElement('div'));
    const camera = makeCamera();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    compass.update({
      camera, width, height, touch:width < 1000, carrying:true, hidden:false, locatorRemaining:0,
      target: { position: new THREE.Vector3(0, 0, 25), kind:'donate' },
      playerPos: { x:0, y:0, z:0 },
    });
    expect(compass.pip.textContent).toContain('DONATE');
    const y = Number(compass.pip.style.transform.split(',')[1]!.replace('px',''));
    expect(y).toBeLessThan(height - gap);
    expect(y).toBeGreaterThan(height * 0.5);
    compass.dispose();
  });
  it('maps target kinds to relic gold, home green, escape red, and buy cyan roles', () => {
    expect(compassRoleForKind('relic')).toEqual({ role: 'relic', color: '#ffd34d', label: 'RELIC' });
    expect(compassRoleForKind('home')).toEqual({ role: 'home', color: '#3ddc84', label: 'HOME' });
    expect(compassRoleForKind('chased')).toEqual({ role: 'escape', color: '#ff5a36', label: 'ESCAPE' });
    expect(compassRoleForKind('buy')).toEqual({ role: 'buy', color: '#36e3ff', label: 'UPGRADE' });
  });

  it('clamps off-screen and behind-camera targets onto screen perimeter without flipping', () => {
    const cam = makeCamera();
    const w = 1280;
    const h = 720;

    // Directly ahead -> on-screen
    const front = projectCompassPip({ x: 0, y: 0, z: 0 }, cam, w, h, 38);
    expect(front.offScreen).toBe(false);

    // Far right off-screen -> clamped to right border
    const right = projectCompassPip({ x: 45, y: 0, z: 0 }, cam, w, h, 38);
    expect(right.offScreen).toBe(true);
    expect(right.x).toBeGreaterThan(w - 50);
    expect(right.x).toBeLessThanOrEqual(w - 38 + 0.1);

    // Far left off-screen -> clamped to left border
    const left = projectCompassPip({ x: -45, y: 0, z: 0 }, cam, w, h, 38);
    expect(left.offScreen).toBe(true);
    expect(left.x).toBeGreaterThanOrEqual(38 - 0.1);
    expect(left.x).toBeLessThan(50);

    // Behind right (+X, +Z behind camera at z=10) -> stays on right side, never flips left
    const behindRight = projectCompassPip({ x: 25, y: 0, z: 25 }, cam, w, h, 38);
    expect(behindRight.offScreen).toBe(true);
    expect(behindRight.x).toBeGreaterThan(w * 0.5);
  });

  it('updates DOM compass pip, role attribute, and desktop R hint state', () => {
    const root = document.createElement('div');
    const compass = new LocatorCompass(root);
    const cam = makeCamera();

    compass.update({
      camera: cam,
      target: { position: new THREE.Vector3(50, 0, 0), kind: 'home' },
      playerPos: { x: 0, y: 0, z: 0 },
      hidden: false,
      touch: false,
      locatorRemaining: 2.5,
      width: 1280,
      height: 720,
    });

    expect(compass.pip.classList.contains('hidden')).toBe(false);
    expect(compass.pip.dataset.role).toBe('home');
    expect(compass.pip.textContent).toContain('HOME');
    expect(compass.pip.textContent).toContain('50m');
    expect(compass.hint.classList.contains('hidden')).toBe(false);
    expect(compass.hint.classList.contains('is-active')).toBe(true);
    expect(compass.hint.textContent).toContain('3s');

    // Touch hides the desktop keyboard hint
    compass.update({
      camera: cam,
      target: { position: new THREE.Vector3(0, 0, 0), kind: 'relic' },
      playerPos: { x: 0, y: 0, z: 10 },
      hidden: false,
      touch: true,
      locatorRemaining: 0,
      width: 1280,
      height: 720,
    });
    expect(compass.hint.classList.contains('hidden')).toBe(true);
    expect(compass.pip.classList.contains('hidden')).toBe(true);

    compass.dispose();
  });

  it('wires MobileControls Locate button + 4s cooldown ring into InputManager', () => {
    const root = document.createElement('div');
    const input = new InputManager();
    const mc = new MobileControls(root, input);

    const btn = root.querySelector('.mobile-btn-locate') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    btn!.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));

    const snap = input.poll();
    expect(snap.locatorHeld).toBe(true);
    expect(input.poll().locatorHeld).toBe(false);

    mc.setLocateState(2.2, LOCATOR_SHOW_SEC);
    expect(btn!.disabled).toBe(true);
    expect(btn!.textContent).toContain('3s');

    mc.setLocateState(0, LOCATOR_SHOW_SEC);
    expect(btn!.disabled).toBe(false);
    expect(btn!.textContent).toContain('LOCATE');
  });
});
