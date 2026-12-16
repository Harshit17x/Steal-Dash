import * as THREE from 'three';
import { LOCATOR_SHOW_SEC } from '../advanced/guide/GuideDirector';
import type { GuideTarget } from '../advanced/guide/GuideArrows';
import { createIcon } from './icons';

export type CompassRole = 'relic' | 'home' | 'escape' | 'buy';

export interface CompassRoleStyle {
  role: CompassRole;
  color: string;
  label: string;
}

export interface CompassProjection {
  offScreen: boolean;
  x: number;
  y: number;
  angleDeg: number;
}

export interface LocatorCompassUpdate {
  camera: THREE.Camera;
  target: GuideTarget | null;
  playerPos: { x: number; y: number; z: number };
  hidden: boolean;
  touch: boolean;
  carrying?: boolean;
  promptVisible?: boolean;
  locatorRemaining: number;
  width?: number;
  height?: number;
}

const _viewPos = new THREE.Vector3();
const _ndcPos = new THREE.Vector3();

/** Map a GuideTarget kind to edge-pip role styling (gold relic, green home, red escape). */
export function compassRoleForKind(kind?: string): CompassRoleStyle {
  if (kind === 'chased' || kind === 'escape' || kind === 'alarm') {
    return { role: 'escape', color: '#ff5a36', label: 'ESCAPE' };
  }
  if (kind === 'event') return { role:'relic', color:'#ffb520', label:'EVENT' };
  if (kind === 'key') return { role: 'relic', color: '#ffcc4a', label: 'SUN KEY' };
  if (kind === 'donate') return { role:'home', color:'#27dc98', label:'DONATE' };
  if (kind === 'drop') return { role:'home', color:'#27dc98', label:'PLAZA DROP' };
  if (kind === 'boss' || kind === 'seal') return { role:'relic', color:'#ffc448', label:kind==='seal'?'SEAL':'CROWN' };
  if (kind === 'bonus') return { role:'relic', color:'#ffb673', label:'SIDE SAFE' };
  if (kind === 'roof' || kind === 'tunnel') return { role:'home', color:'#5affd7', label:kind==='roof'?'ROOFTOP':'SHORTCUT' };
  if (kind === 'crew' || kind === 'cache') return { role:'relic', color:'#f5adff', label:kind==='crew'?'TWIN VAULT':'CHEST' };
  if (kind === 'gate') return { role: 'buy', color: '#48efff', label: 'GATE' };
  if (kind === 'shop') return { role: 'buy', color: '#48efff', label: 'MARKET' };
  if (kind === 'home') {
    return { role: 'home', color: '#3ddc84', label: 'HOME' };
  }
  if (kind === 'buy') {
    return { role: 'buy', color: '#36e3ff', label: 'UPGRADE' };
  }
  return { role: 'relic', color: '#ffd34d', label: 'RELIC' };
}

/**
 * Project a 3D world point to viewport coordinates and clamp to the border box
 * when off-screen or behind the camera.
 */
export function projectCompassPip(
  worldPos: { x: number; y: number; z: number },
  camera: THREE.Camera,
  width: number,
  height: number,
  margin = 38
): CompassProjection {
  const hw = Math.max(1, width * 0.5);
  const hh = Math.max(1, height * 0.5);

  _viewPos.set(worldPos.x, worldPos.y, worldPos.z).applyMatrix4(camera.matrixWorldInverse);
  const behind = _viewPos.z >= -0.05;

  _ndcPos.set(worldPos.x, worldPos.y, worldPos.z).project(camera);
  let nx = _ndcPos.x;
  let ny = _ndcPos.y;
  if (behind) {
    nx = -nx;
    ny = -ny;
  }
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || (Math.abs(nx) < 1e-4 && Math.abs(ny) < 1e-4)) {
    nx = 0;
    ny = behind ? -1 : 0;
  }

  const offScreen = behind || Math.abs(nx) > 0.9 || Math.abs(ny) > 0.9;
  const dx = nx * hw;
  const dy = -ny * hh;

  const maxX = Math.max(4, hw - margin);
  const maxY = Math.max(4, hh - margin);
  let sx = hw + dx;
  let sy = hh + dy;
  if (offScreen) {
    const scaleX = Math.abs(dx) > 1e-4 ? maxX / Math.abs(dx) : Infinity;
    const scaleY = Math.abs(dy) > 1e-4 ? maxY / Math.abs(dy) : Infinity;
    const scale = Math.min(scaleX, scaleY);
    sx = hw + dx * (Number.isFinite(scale) ? scale : 0);
    sy = hh + dy * (Number.isFinite(scale) ? scale : 1);
  }
  const angleDeg = (Math.atan2(sy - hh, sx - hw) * 180) / Math.PI + 90;
  return { offScreen, x: sx, y: sy, angleDeg };
}

export class LocatorCompass {
  readonly pip: HTMLDivElement;
  readonly hint: HTMLDivElement;
  private pipArrow: HTMLSpanElement;
  private pipDist: HTMLSpanElement;
  private pipTag: HTMLSpanElement;
  private hintText: HTMLSpanElement;
  private hintFill: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.pip = document.createElement('div');
    this.pip.className = 'hud-compass-pip hidden';
    this.pip.setAttribute('aria-hidden', 'true');

    this.pipArrow = document.createElement('span');
    this.pipArrow.className = 'hud-compass-arrow';

    const core = document.createElement('div');
    core.className = 'hud-compass-core';
    this.pipTag = document.createElement('span');
    this.pipTag.className = 'hud-compass-tag';
    this.pipDist = document.createElement('span');
    this.pipDist.className = 'hud-compass-dist';
    core.append(this.pipTag, this.pipDist);

    this.pip.append(this.pipArrow, core);

    this.hint = document.createElement('div');
    this.hint.className = 'hud-locate-hint hidden';
    const key = document.createElement('kbd');
    key.className = 'hud-locate-key';
    key.textContent = 'R';
    this.hintText = document.createElement('span');
    this.hintText.className = 'hud-locate-text';
    this.hintText.textContent = 'Locate';
    const track = document.createElement('div');
    track.className = 'hud-locate-track';
    this.hintFill = document.createElement('div');
    this.hintFill.className = 'hud-locate-fill';
    track.appendChild(this.hintFill);

    this.hint.append(createIcon('art-locate', 'hud-locate-icon'), key, this.hintText, track);
    root.append(this.pip, this.hint);
  }

  update(params: LocatorCompassUpdate): void {
    const { camera, target, playerPos, hidden, touch, locatorRemaining } = params;
    const width = params.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const height = params.height ?? (typeof window !== 'undefined' ? window.innerHeight : 720);

    if (hidden || !target) {
      this.pip.classList.add('hidden');
      this.hint.classList.add('hidden');
      return;
    }

    const active = locatorRemaining > 0;
    const showHint = !touch && !target.pinned;
    this.hint.classList.toggle('hidden', !showHint);
    if (showHint) {
      this.hint.classList.toggle('is-active', active);
      this.hintText.textContent = active ? `Locator · ${Math.ceil(locatorRemaining)}s` : 'Hold to Locate';
      const pct = Math.max(0, Math.min(100, (locatorRemaining / LOCATOR_SHOW_SEC) * 100));
      this.hintFill.style.width = `${pct.toFixed(1)}%`;
    }

    const dist = Math.hypot(target.position.x - playerPos.x, target.position.z - playerPos.z);
    if (dist < 3.5) {
      this.pip.classList.add('hidden');
      return;
    }

    const proj = projectCompassPip(
      { x: target.position.x, y: target.position.y + 1.4, z: target.position.z },
      camera,
      width,
      height,
      // Pip is ~84px wide and centred on the point: keep the whole chip on screen.
      50
    );
    if (!proj.offScreen) {
      this.pip.classList.add('hidden');
      return;
    }

    const style = compassRoleForKind(target.kind);
    this.pip.classList.remove('hidden');
    this.pip.dataset.role = style.role;
    this.pip.style.setProperty('--compass-color', style.color);
    // Keep the arrow pointing at the real target while clearing HUD controls.
    const compact = width <= 768 || height <= 500;
    const inset = compact ? 110 : 135;
    const x = Math.max(Math.min(width / 2, inset), proj.x);
    // Reserve the centre lane above the loot card, interaction prompt and touch controls.
    const portraitControls = width <= 768 && (height > 500 || width <= 520);
    let bottom = touch ? 164 : 64;
    if (Math.abs(x - width / 2) < 220) {
      if (params.carrying) bottom = Math.max(bottom, portraitControls ? 256 : 148);
      if (params.promptVisible) bottom = Math.max(bottom, 224);
    }
    const top = compact ? 182 : x < 335 ? 272 : 99;
    const y = THREE.MathUtils.clamp(proj.y, Math.min(height * 0.48, top),
      height - Math.min(height * 0.55, bottom));
    this.pip.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    this.pipArrow.style.transform = `rotate(${proj.angleDeg.toFixed(1)}deg)`;
    this.pipTag.textContent = style.label;
    this.pipDist.textContent = `${Math.round(dist)}m`;
  }

  dispose(): void {
    this.pip.remove();
    this.hint.remove();
  }
}
