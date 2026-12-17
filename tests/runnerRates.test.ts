import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import { InputManager, type InputSnapshot } from '../src/core/InputManager';
import { GameEngine } from '../src/core/GameEngine';
import { COURSES } from '../src/data/courseConfig';
import { PlayerController, computeEffectiveSpeed } from '../src/entities/PlayerController';
import { GameStore } from '../src/state/GameStore';

// Drive the real engine accumulator and controller without creating a WebGL context.
function run(hz:number, x=1, z=0) {
  const bus = new EventBus();
  const player = new PlayerController(new GameStore(bus),bus);
  player.initVisuals(new Map(),new Map(),new THREE.MeshStandardMaterial(),new THREE.Vector3());
  const floor=[{minX:-200,maxX:200,minZ:-200,maxZ:200,minY:-1,maxY:0}];
  let ticks=0,peak=0;
  const input=new InputManager();
  const noop=()=>{};
  const engine=Object.assign(Object.create(GameEngine.prototype),{
    openModals:new Set<string>(), tabHidden:false, adPaused:false,
    lastTimeMs:0, accumulator:0, simTime:0, visualTime:0, fpsAccum:0, fpsFrames:0,
    adaptiveQuality:{update:()=>({changed:false})},
    renderer:{render:noop}, updateCameraAngles:noop,updateCameraTransform:noop,updateBackdrop:noop,
    input, callbacks:{
      onFixedTick(dt:number,snap:InputSnapshot) {
        ticks++;
        player.update(dt,{...snap,moveX:x,moveZ:z,jumpPressed:ticks===30,jumpHeld:ticks>=30&&ticks<45},0,floor);
        peak=Math.max(peak,player.position.y);
      },
      onVisualUpdate:noop
    }
  });
  // Finish a millisecond beyond a tick boundary to avoid rounding ambiguity.
  for(let i=1;i<=2*hz;i++) engine.stepFrame(1+i*1000/hz);
  const {x:dx,z:dz}=player.position;
  return {ticks,peak,distance:Math.hypot(dx,dz)};
}

describe('island maps', () => {
  it.each([390/844, 844/390, 16/9])('frames all six vault buildings at aspect %f', aspect => {
    const engine = Object.assign(Object.create(GameEngine.prototype), {
      mapCamera: new THREE.OrthographicCamera(-1,1,1,-1,0.1,210),
      camera: { aspect },
    });
    for (const {zone,shell} of COURSES) {
      const camera = engine.overview('z' + zone);
      camera.updateMatrixWorld();
      for (const x of [shell.minX,shell.maxX]) for (const z of [shell.minZ,shell.maxZ]) {
        for (const y of [0,shell.top]) {
          const p = new THREE.Vector3(x,y,z).project(camera);
          expect(Math.abs(p.x)).toBeLessThan(0.97);
          expect(Math.abs(p.y)).toBeLessThan(0.97);
        }
      }
    }
  });
});

describe('runner physics',()=>{
  it('keeps sprint distance and jump height constant across display rates',()=>{
    const reference=run(60);
    expect(reference.ticks).toBe(120);
    expect(reference.distance).toBeGreaterThan(10);
    expect(reference.peak).toBeGreaterThan(1);
    for(const hz of [30,75,120,144,165,240]) expect(run(hz)).toEqual(reference);
  });
  it('caps diagonal speed, allows analog walking and applies the late shoe curve',()=>{
    expect(run(60,1,1).distance).toBeCloseTo(run(60).distance,4);
    expect(run(60,.4,0).distance).toBeLessThan(.55*run(60).distance);
    expect(computeEffectiveSpeed(10,0,0,0,10)).toBeCloseTo(14);
    expect(computeEffectiveSpeed(10,0,0,0,25)).toBeCloseTo(16.25);
  });
});
