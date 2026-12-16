import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EventBus } from '../core/EventBus';
import type { GameStore } from '../state/GameStore';
import { firstHeistBonus, TYCOON_PAD_BY_ID } from '../data/tycoonConfig';

export type TutorialStep =
  | 'swoop'
  | 'grab_gold_bar'
  | 'return_home'
  | 'buy_pad_2'
  | 'laser_hall_hint'
  | 'done';

export interface TutorialTargetProvider {
  getGoldBarPosition: () => THREE.Vector3 | null;
  getPedestal1Position: () => THREE.Vector3 | null;
  getPad2Position: () => THREE.Vector3 | null;
  getUpgradePosition: (id: string) => THREE.Vector3 | null;
}

export interface TutorialObjectiveDisplay {
  label: string;
  progress: number;
  text: string;
}

const DOT_COUNT = 8;

export class TutorialSystem {
  readonly group = new THREE.Group();

  private step: TutorialStep = 'done';
  private activeTarget: THREE.Vector3 | null = null;
  private arrowMesh: THREE.Mesh;
  private trailMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private elapsed = 0;
  private hintTimer = 0;
  private swoopTimer = 0;
  private targets: TutorialTargetProvider | null = null;
  private unsubscribers: Array<() => void> = [];

  constructor(private store: GameStore, private bus: EventBus) {
    this.group.name = 'tutorial_guide_root';
    this.group.visible = false;

    // Single merged pointing-down beacon arrow (1 draw call)
    const shaft = new THREE.CylinderGeometry(0.14, 0.14, 0.72, 8);
    shaft.translate(0, 0.42, 0);
    const tip = new THREE.ConeGeometry(0.36, 0.56, 8);
    tip.rotateX(Math.PI);
    tip.translate(0, 0.0, 0);
    const arrowGeo = mergeGeometries([shaft, tip], false) ?? tip;
    shaft.dispose();
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0xffd34d,
      emissive: 0xff9f1a,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.1,
    });
    this.arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
    this.arrowMesh.name = 'tutorial_arrow';
    this.group.add(this.arrowMesh);

    // 8 floating ground trail dots (1 instanced draw call)
    const dotGeo = new THREE.SphereGeometry(0.17, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      transparent: true,
      opacity: 0.88,
    });
    this.trailMesh = new THREE.InstancedMesh(dotGeo, dotMat, DOT_COUNT);
    this.trailMesh.name = 'tutorial_trail_dots';
    this.group.add(this.trailMesh);
  }

  init(targets: TutorialTargetProvider): void {
    this.targets = targets;
    this.unwireEvents();

    if (this.store.state.tutorialDone || this.store.state.pedestals.length > 0) {
      if (!this.store.state.tutorialDone && this.store.state.pedestals.length > 0) {
        this.store.setTutorialDone(true);
      }
      this.setStep('done');
      return;
    }

    this.unsubscribers.push(
      this.bus.on('LOOT_PICKED_UP', () => {
        if (this.step === 'swoop' || this.step === 'grab_gold_bar') {
          this.setStep('return_home');
        }
      }),
      this.bus.on('PLAYER_CAUGHT', () => {
        if (this.step === 'return_home') {
          this.setStep('grab_gold_bar');
        }
      }),
      this.bus.on('LOOT_PLACED', ({position}) => {
        if (this.step === 'return_home' || this.step === 'grab_gold_bar' || this.step === 'swoop') {
          if (this.store.state.unlockedPads.includes('pad_ped2')) {
            this.setStep('laser_hall_hint');
          } else {
            const grant = firstHeistBonus(this.store.state.cash);
            if (grant > 0) {
              this.store.addCash(grant);
              this.bus.emit('FLOATING_TEXT_REQUEST', {text: 'First heist +$' + grant, color:'#ffd34d', position, scale:1.25});
            }
            this.setStep('buy_pad_2');
          }
        }
      }),
      this.bus.on('PAD_PURCHASED', ({ padId }) => {
        if (this.step === 'buy_pad_2' && padId === 'pad_ped2') {
          this.setStep('laser_hall_hint');
        }
      })
    );

    this.swoopTimer = 2.0;
    this.setStep('swoop');
  }

  skipSwoop(): void {
    if (this.step === 'swoop') {
      this.setStep(this.store.heldLoot ? 'return_home' : 'grab_gold_bar');
    }
  }

  getStep(): TutorialStep {
    return this.step;
  }

  isActive(): boolean {
    return this.step !== 'done';
  }

  getObjectiveDisplay(): TutorialObjectiveDisplay | null {
    if (this.step === 'done') return null;
    if (this.step === 'swoop' || this.step === 'grab_gold_bar') {
      return {
        label: 'Steal the glowing gold bar',
        progress: 0.15,
        text: 'Gold Bank',
      };
    }
    if (this.step === 'return_home') {
      return {
        label: 'Bring the relic home',
        progress: 0.45,
        text: 'Pedestal 1',
      };
    }
    if (this.step === 'buy_pad_2') {
      const cost = TYCOON_PAD_BY_ID['pad_ped2']?.cost ?? 180;
      const remaining = cost - this.store.state.cash;
      const seconds = this.store.cashPerSec > 0 ? Math.ceil(remaining / this.store.cashPerSec) : 0;
      return {
        label: seconds > 0 ? 'Pedestal #2 ready in ' + seconds + 's' : 'Hold F or Buy on the Pedestal #2 pad',
        progress: Math.max(0, Math.min(1, this.store.state.cash / cost)),
        text: `$${Math.min(cost, Math.floor(this.store.state.cash))}/$${cost}`,
      };
    }
    // V3 balance: Zone 2 is gated (data/zoneAccessConfig) — point at the goal, not a locked door.
    return {
      label: this.store.state.unlockedPads.includes('pad_ped4') ? 'Laser Hall loot unlocked' :
        this.store.state.unlockedPads.includes('pad_ped3') ? 'Buy Pedestal #4 for Laser Hall' : 'Buy #3, then #4 for Laser Hall',
      progress: 0.9,
      text: 'ZONE 2',
    };
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    if (this.step === 'done') {
      this.group.visible = false;
      return;
    }

    this.elapsed += dt;
    // Hazards can remove the carried relic without emitting PLAYER_CAUGHT.
    if (this.step === 'return_home' && !this.store.heldLoot) this.setStep('grab_gold_bar');

    if (this.step === 'swoop') {
      this.swoopTimer -= dt;
      if (this.swoopTimer <= 0) {
        this.skipSwoop();
      }
    } else if (this.step === 'laser_hall_hint') {
      this.hintTimer += dt;
      if (this.hintTimer >= 6.5 || playerPos.z < -12 || playerPos.x < -74) {
        this.completeTutorial();
        return;
      }
    }

    this.activeTarget = this.resolveTarget();
    if (!this.activeTarget) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const bobY = Math.sin(this.elapsed * 4.5) * 0.28;
    this.arrowMesh.position.set(this.activeTarget.x, this.activeTarget.y + 2.35 + bobY, this.activeTarget.z);
    this.arrowMesh.rotation.y = this.elapsed * 2.2;

    for (let i = 0; i < DOT_COUNT; i += 1) {
      const t = (i + 1) / (DOT_COUNT + 1);
      const wave = ((this.elapsed * 0.9 + t) % 1);
      const scale = 0.72 + Math.sin(wave * Math.PI) * 0.45;
      const x = THREE.MathUtils.lerp(playerPos.x, this.activeTarget.x, t);
      const z = THREE.MathUtils.lerp(playerPos.z, this.activeTarget.z, t);
      const y = THREE.MathUtils.lerp(playerPos.y + 0.24, this.activeTarget.y + 0.24, t) +
        Math.sin(this.elapsed * 5.0 - i * 0.6) * 0.08;
      this.dummy.position.set(x, y, z);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
  }

  /** Current tutorial objective (the world-space guide arrows path to it). */
  getActiveTarget(): THREE.Vector3 | null {
    return this.step === 'done' ? null : this.activeTarget;
  }

  /** The straight-line dot trail cut through walls; hidden when path-following arrows are active. */
  setTrailVisible(visible: boolean): void {
    this.trailMesh.visible = visible;
  }

  completeTutorial(): void {
    this.setStep('done');
    this.store.setTutorialDone(true);
    this.bus.emit('SAVE_REQUESTED', { immediate: true });
  }

  dispose(): void {
    this.unwireEvents();
  }

  private resolveTarget(): THREE.Vector3 | null {
    if (!this.targets) return null;
    switch (this.step) {
      case 'swoop':
      case 'grab_gold_bar':
        return this.targets.getGoldBarPosition();
      case 'return_home':
        return this.targets.getPedestal1Position();
      case 'buy_pad_2':
        return this.targets.getPad2Position();
      case 'laser_hall_hint':
        if (this.store.state.unlockedPads.includes('pad_ped4')) return null;
        return this.targets.getUpgradePosition(this.store.state.unlockedPads.includes('pad_ped3') ? 'pad_ped4' : 'pad_ped3');
      default:
        return null;
    }
  }

  private setStep(next: TutorialStep): void {
    if (this.step === next && next !== 'swoop') return;
    this.step = next;
    if (next === 'laser_hall_hint') {
      this.hintTimer = 0;
    }
    this.group.visible = next !== 'done';
    this.bus.emit('TUTORIAL_STEP_CHANGED', { step: next, done: next === 'done' });
  }

  private unwireEvents(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
  }
}
