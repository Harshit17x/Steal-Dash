import * as THREE from 'three';
import { GameEngine } from '../src/core/GameEngine';
import { trophies } from '../src/data/vaultCollection';
import { describe, it, expect, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { GameStore } from '../src/state/GameStore';
import { PlayerController } from '../src/entities/PlayerController';
import { sanitizeSaveData } from '../src/state/SaveManager';
import { MobileControls } from '../src/ui/MobileControls';
import { islandMapButton } from '../src/ui/TitleScreen';
import { renderIslandJobs } from '../src/ui/IslandJobsPanel';
import { InputManager, type InputSnapshot } from '../src/core/InputManager';
import { ISLAND_JOBS, bankJob, readJobs, type IslandJob } from '../src/data/islandJobs';
import { IslandJobRun } from '../src/systems/IslandJobRun';
import { JobPilot } from '../src/dev/JobPilot';
import { JobPier } from '../src/world/islands/JobPiers';

// Use the real camera transforms, lighting setup and geometry. No GPU in jsdom.
vi.mock('three',async importOriginal=>{
  const lib=await importOriginal<typeof import('three')>();
  return {...lib,
    WebGLRenderer:class {shadowMap={}; setSize(){} setPixelRatio(){} dispose(){}},
    PMREMGenerator:class {fromScene(){return {texture:null};} dispose(){}}
  };
});

// Replay through the UI bindings too. jsdom has no physical pointer capture.
function controls(touch:boolean) {
  const input=new InputManager();
  input.attach(document.createElement('canvas'),undefined,touch?'mobile':'desktop');
  const host=document.createElement('div');
  const mobile=new MobileControls(host,input);
  const stick=host.querySelector<HTMLElement>('.mobile-stick-zone')!;
  stick.setPointerCapture=()=>{};
  const held=new Set<string>();
  function edge(name:string,down:boolean) {
    if(held.has(name)===down) return;
    if(down) held.add(name);
    else held.delete(name);
    if(touch) host.querySelector('.mobile-btn-'+name)!.dispatchEvent(new Event(down?'pointerdown':'pointerup'));
    else window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code:name}));
  }
  if(touch) {
    mobile.show();
    stick.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,clientX:90,clientY:281}));
  }
  function send(s:InputSnapshot,action:string) {
    if(touch) {
      mobile.setInteractVisible(!!action,action);
      if(s.interactPressed) expect(host.querySelector('.mobile-btn-interact.hidden')).toBeNull();
      stick.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,clientX:90+46*s.moveX,clientY:281+46*s.moveZ}));
      edge('jump',s.jumpHeld);
      edge('interact',s.interactPressed);
    } else {
      edge('KeyW',s.moveZ<0);
      edge('KeyA',s.moveX<0);
      edge('KeyD',s.moveX>0);
      edge('Space',s.jumpHeld);
      edge('KeyF',s.interactPressed);
    }
    return input.poll();
  }
  return {send,dispose:()=>input.detach()};
}

function setup(job:IslandJob,random=0) {
  const bus=new EventBus(),input=new InputManager();
  const player=new PlayerController(new GameStore(bus),bus);
  const run=new IslandJobRun(job,()=>{},()=>random);
  player.initVisuals(new Map(),new Map(),new THREE.MeshStandardMaterial(),run.start);
  player.setCourseRulesProvider(()=>run.rules);
  run.place(player);
  function tick(pilot?:JobPilot,interact=false,device?:ReturnType<typeof controls>) {
    const snap=input.poll();
    snap.interactPressed=interact;
    pilot?.drive(run,player,job.yaw,snap);
    const actual=device?device.send(snap,run.action):snap;
    player.update(1/60,actual,job.yaw,run.colliders);
    run.update(1/60,player,actual);
  }
  return {player,run,input,tick};
}

for(const touch of [false,true]) describe(touch?'touch':'keyboard',()=>{
  for(const job of ISLAND_JOBS) for(const roll of job.id==='z1'?[0,.45,.98]:[0]) {
    it(job.title+' '+roll+' continuous clear under par',()=>{
      const {player,run,input,tick}=setup(job,roll);
      const pilot=new JobPilot(input,touch);
      const device=controls(touch);
      const trace:string[]=[];
      const pier=new JobPier(job);
      for(let step=0;step<job.par*60 && !run.finished;step++) {
        const prev=run.last;
        tick(pilot,false,device);
        if(step%6===0) pier.update(run,step/60,player.position);
        if(prev!==run.last || step%120===0) trace.push([step,run.last,run.note,...player.position.toArray().map(x=>x.toFixed(1))].join(' '));
        if(run.misses) break;
      }
      device.dispose();
      expect(run.finished,trace.join('\n')+'\n'+run.hint(touch)).toBe(true);
      expect(run.misses).toBe(0);
      expect(run.elapsed).toBeLessThan(job.par);
    });
  }
});
it('issues both lifetime rewards once and preserves a faster best across saves',()=>{
  const records=readJobs(null);
  ISLAND_JOBS.forEach((j,i)=>{
    expect(bankJob(records,j,j.par+1,0)).toMatchObject({coins:j.fee,diamonds:i===3?15:0,clean:false});
    expect(bankJob(records,j,j.par-2,1).coins).toBe(0);
    expect(bankJob(records,j,j.par,0)).toMatchObject({coins:j.fee,diamonds:0,clean:true,newBest:false,trophy:i===3});
    expect(bankJob(records,j,j.par-3,0).coins).toBe(0);
  });
  expect(readJobs(JSON.parse(JSON.stringify(records)))).toEqual(records);
  const store=new GameStore();
  expect(trophies(store.state.collection,4).sail).toBe(false);
  store.state.collection.jobs=records;
  expect(trophies(store.state.collection,4).sail).toBe(true);
  expect(sanitizeSaveData(JSON.parse(JSON.stringify(store.exportSnapshot()))).collection.jobs).toEqual(records);
  expect(sanitizeSaveData({collection:{}}).collection.jobs).toEqual({});
  expect(readJobs({hub:{time:NaN},z2:{time:-1},alien:{time:1}})).toEqual({});
});

describe('pier recovery and entry points',()=>{
  const stage=(n:number)=>{
    const {run,player,tick}=setup(ISLAND_JOBS[n]!);
    return {run,player,tick,land:(index:number,use=false)=>{
      const p=run.positions[index]!;
      player.teleportTo(p.x,p.y,p.z);
      tick(undefined,use);
    },fall:()=>{
      player.teleportTo(0,0,0);
      tick();
    }};
  };
  it('keeps collected pearls on a fall and never awards incomplete escapes',()=>{
    const {run,land,fall}=stage(0);
    land(1);land(3);fall();
    expect(run.checkpoint).toBe(3);
    expect(run.collected.size).toBe(2);
    land(7);
    expect(run.finished).toBe(false);
    expect(run.misses).toBe(2);
    land(5);land(7);
    expect(run.finished).toBe(true);
  });
  it('counts one pan per fork, and rejects a wrong combination',()=>{
    const {run,land,fall}=stage(1);
    land(1);land(2);land(4);
    expect(run.weight).toBe(7);
    land(6);
    expect(run.weight).toBe(0);
    expect(run.misses).toBe(1);
    land(1);land(5);land(6);fall();
    expect(run.checkpoint).toBe(6);
    expect(run.weight).toBe(3);
    land(8,true);fall();
    expect(run.carrying).toBe(true);
    expect(run.checkpoint).toBe(8);
  });
  it('boots a runner off a live gate, lets them re-hack, then preserves stolen loot',()=>{
    const {run,land,fall,tick}=stage(2);
    expect(run.hint(false)).toContain('Jump');
    land(2);
    expect(run.misses).toBe(1);
    land(3,true);
    expect(run.power).toBe(8);
    for(let i=0;i<482;i++) tick();
    land(4);
    expect(run.misses).toBe(2);
    expect(run.checkpoint).toBe(3);
    land(3,true);land(4);land(5);land(6,true);fall();
    expect(run.checkpoint).toBe(6);
    expect(run.carrying).toBe(true);
  });
  it('collapses a phase tile, restores the altar on failure and flips the exit when looted',()=>{
    const {run,land,fall,tick}=stage(3);
    expect(run.colliders[1]?.enabled).toBe(false);
    land(0,true);land(1);
    for(let i=0;i<124;i++) tick();
    expect(run.colliders[1]?.enabled).toBe(false);
    fall();expect(run.moon).toBe(false);
    land(0,true);land(3,true);
    expect(run.colliders[4]?.enabled).toBe(true);
    fall();expect(run.moon).toBe(true);
    land(3,true);land(6,true);
    expect(run.colliders[7]?.enabled).toBe(true);
    expect(run.colliders[5]?.enabled).toBe(false);
    fall();expect(run.checkpoint).toBe(6);
    expect(run.carrying).toBe(true);
  });
  it('selects each map tab and closes the overview before starting the right job',()=>{
    const host=document.createElement('div');
    const calls:unknown[]=[];
    const map=islandMapButton(host,zone=>calls.push(zone),id=>{
      const list=document.createElement('div');
      renderIslandJobs(list,{},id,'',undefined,job=>calls.push(job.id));
      expect(list.querySelectorAll('article svg')).toHaveLength(4);
      list.querySelector('button')!.click();
    });
    ISLAND_JOBS.forEach(({id},i)=>{
      map.click();
      const buttons=host.querySelectorAll('button');
      buttons[i]!.click();
      buttons[4]!.click();
      expect(calls.slice(-3)).toEqual([id,null,id]);
    });
    const list=document.createElement('div');
    renderIslandJobs(list,{},undefined,'Clear your alarm',undefined,()=>{throw Error('blocked');});
    expect(list.querySelectorAll('button:disabled')).toHaveLength(4);
  });
});

it.each([[1366,768],[390,844],[844,390],[360,800]])('keeps landing targets in the default camera at %i × %i',(w,h)=>{
  const engine=new GameEngine(document.createElement('canvas'),new InputManager(),new EventBus());
  const camera=engine.camera;
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  engine.setParkourCamera(true);
  try {
    for (const job of ISLAND_JOBS) {
      const {run}=setup(job);
      engine.resetFollowCamera(job.yaw);
      for(const [i,from] of job.tiles.entries()) {
        const p=run.positions[i]!;
        engine.setCameraTarget(p.x,p.y,p.z,true);
        engine['updateCameraTransform'](1);
        camera.updateMatrixWorld();
        const next=job.tiles.find(t=>t.forward>from.forward);
        for (const [n,t] of job.tiles.entries()) {
          if (t.forward!==next?.forward) continue;
          const projected=run.positions[n]!.clone().project(camera);
          const message=job.title+' '+i+' to '+n;
          expect(Math.abs(projected.x),message).toBeLessThan(.95);
          expect(projected.y,message).toBeLessThan(1-2*(h<500?60:98)/h);
          expect(projected.z,message).toBeLessThan(1);
        }
      }
    }
  } finally {engine.stop();}
});
