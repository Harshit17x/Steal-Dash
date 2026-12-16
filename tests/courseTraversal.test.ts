import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { VaultRuntime } from '../src/advanced/parkour/VaultRuntime';
import { COURSES, type CoursePiece } from '../src/data/courseConfig';
import { InputManager } from '../src/core/InputManager';
import { EventBus } from '../src/core/EventBus';
import { GameStore } from '../src/state/GameStore';
import { PlayerController } from '../src/entities/PlayerController';

// Exercise each transition separately. Run-ups begin on the actual platform,
// with different start times for the moving platforms and laser cycles.
describe('parkour traversal with the player controller', () => {
  it.each(COURSES)('$name has a playable approach to every landing', course => {
    const bus = new EventBus();
    const runner = new PlayerController(new GameStore(bus), bus);
    runner.initVisuals(new Map(), new Map(), new THREE.MeshStandardMaterial(), new THREE.Vector3());
    const input = new InputManager();
    const dt = 1/60;
    const eye = new THREE.Vector3();
    let failed = false;
    const runtime = new VaultRuntime([course], { onFail: () => { failed = true; } });
    runner.setCourseRulesProvider(() => runtime.courseRules());

    function attempt(a: CoursePiece, b: CoursePiece, margin: number) {
      // Let crumble tiles reset before retrying. Start on the live mover.
      runner.teleportTo(0, 0, 0);
      runtime.update(3.37, runner, eye);
      failed = false;
      const floor = runtime.colliders[course.pieces.indexOf(a)]!;
      runner.teleportTo((floor.minX+floor.maxX)/2, floor.maxY, (floor.minZ+floor.maxZ)/2);
      runtime.update(0, runner, eye);
      let jumped = false;
      for (let frame=0; frame<115 && !failed; frame++) {
        const p = runner.position;
        const target = runtime.colliders[course.pieces.indexOf(b)]!;
        const dx = (target.minX+target.maxX)/2 - p.x;
        const dz = (target.minZ+target.maxZ)/2 - p.z;
        if (runner.isGrounded() && Math.abs(p.y-target.maxY)<0.08 &&
          Math.abs(dx)<b.w/2 && Math.abs(dz)<b.d/2) return true;
        const snap = input.poll();
        const distance = Math.max(0.75, Math.hypot(dx,dz));
        snap.moveX = dx/distance;
        snap.moveZ = dz/distance;
        const edge = Math.min(
          (dx>0 ? floor.maxX-p.x : p.x-floor.minX) / (Math.abs(snap.moveX)||1e-6),
          (dz>0 ? floor.maxZ-p.z : p.z-floor.minZ) / (Math.abs(snap.moveZ)||1e-6)
        );
        snap.jumpPressed = !jumped && edge <= margin && b.kind !== 'exit';
        jumped ||= snap.jumpPressed;
        snap.jumpHeld = jumped;
        runner.update(dt, snap, 0, runtime.colliders);
        runtime.update(dt, runner, eye);
      }
      return false;
    }

    try {
      const missed = [];
      for (let i=1; i<course.pieces.length; i++) {
        const a = course.pieces[i-1]!, b = course.pieces[i]!;
        const success = [0.18,0.06,0.36,-0.08,0.15,0.5,0.04,0.25].some(m => attempt(a,b,m));
        if (!success) missed.push([a.id,b.id]);
      }
      expect(missed).toEqual([]);
    } finally {
      runtime.dispose();
    }
  });
});
