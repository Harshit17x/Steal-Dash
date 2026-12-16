import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Interactions } from '../src/advanced/interact/Interactions';
import { VaultRuntime } from '../src/advanced/parkour/VaultRuntime';
import { compassRoleForKind } from '../src/ui/LocatorCompass';
import { EventBus } from '../src/core/EventBus';
import { COURSES } from '../src/data/courseConfig';
import { SUN_KEYS } from '../src/data/sunKeys';
import { courseRank, recordCourse, trophies } from '../src/data/vaultCollection';
import { GameStore } from '../src/state/GameStore';
import { sanitizeSaveData } from '../src/state/SaveManager';
import { HeistBoard, CREW_SAFE } from '../src/systems/HeistBoard';
import { TycoonSystem } from '../src/systems/TycoonSystem';
import { IslandEvents } from '../src/world/IslandEvents';
import { vaultShowcase } from '../src/world/VaultShowcase';

function press(i:Interactions,x:number,z:number,held=true,pressed=true,dt=1) {
  return i.update(dt,{x,y:0,z,yaw:0,held,pressed,blocked:false}).completedId;
}
function unlocked() {
  const store = new GameStore();
  for (const key of SUN_KEYS) store.collectSunKey(key.id);
  return new HeistBoard(store,vi.fn());
}

describe('solo progression',()=>{
  it('requires a fresh uninterrupted hold on both types of purchase pad',()=>{
    const bus=new EventBus(),store=new GameStore(bus),i=new Interactions();
    const tycoon=new TycoonSystem(store,bus);
    tycoon.init(new Map(['pad_ped2','pad_plot1'].map((id,index)=>[id,{id,position:new THREE.Vector3(index*4,0,0),size:new THREE.Vector3(2,.1,2)}])),
      new Map(),[],new Map(),new THREE.MeshStandardMaterial());
    tycoon.registerPurchases(i);
    store.addCash(20000);
    press(i,0,0,true,false);
    expect(store.state.cash).toBe(20000);
    press(i,0,0,false,false);
    press(i,0,0,true,true,.3);
    press(i,0,0,false,false,.01);
    press(i,0,0,true,true,.2);
    expect(store.state.cash).toBe(20000);
    expect(press(i,0,0,true,false,.3)).toBe('buy_pad_ped2');
    press(i,4,0,true,false);
    expect(store.state.cash).toBe(19820);
    press(i,4,0,false,false);
    expect(press(i,4,0)).toBe('buy_pad_plot1');
    expect(store.state.cash).toBe(7820);
    expect(store.state.plotStage).toBe(1);
  });
  it('protects the first slot even when placed last and never lets bots take the last income',()=>{
    const store=new GameStore();
    store.setPedestal(4,'gold_bar','normal');
    expect(store.raidTarget).toBeUndefined();
    store.setPedestal(0,'gold_bar','normal');
    expect(store.raidTarget?.slotIndex).toBe(4);
    store.removePedestalRelic(4);
    expect(store.raidTarget).toBeUndefined();
  });
  it('requires a retreat after an alarm even if the thief waits it out',()=>{
    const b=unlocked();
    b.alarm();
    b.tick(10,{...CREW_SAFE,y:0});
    expect(b.alarmPursuit).toBe(true);
    b.caught();
    expect(b.alarmPursuit).toBe(false);
    expect(b.takeRuby()).toBe(false);
    b.tick(.1,{x:CREW_SAFE.x+9,y:0,z:CREW_SAFE.z});
    expect(b.takeRuby()).toBe(true);
    b.deliver();
    b.alarm();
    b.tick(3,{x:0,y:0,z:0});
    expect(b.takeRuby()).toBe(false);
    b.tick(4,{x:0,y:0,z:0});
    expect(b.takeRuby()).toBe(true);
  });
  it('warns, charges a time penalty once, and lets a runner sidestep and jump',()=>{
    const b=unlocked(), p={x:0,y:0,z:-45};
    b.startBoss();
    b.tick(1.6,p);
    expect(b.pulse?.phase).toBe(0);
    b.tick(1.7,p);
    expect(b.seconds).toBeCloseTo(35.7);
    b.contact();
    expect(b.seconds).toBeCloseTo(35.7);
    b.tick(2.05,p);
    b.contact();
    expect(b.seconds).toBeCloseTo(29.65);
    b.activateSeal(0);
    b.tick(1,p);
    expect(b.pulse?.phase).toBe(1);
    b.tick(1.4,{...p,x:2});
    b.activateSeal(1);
    b.tick(1,p);
    expect(b.pulse?.phase).toBe(2);
    b.tick(1.2,{...p,y:1.3});
    expect(b.seconds).toBeCloseTo(25.05);
    b.activateSeal(2);
    expect(b.deliver()).toBe(true);
  });
  it('keeps earned display unlocks when the weekly board rolls over',()=>{
    const store=new GameStore();
    for (const key of SUN_KEYS) store.collectSunKey(key.id);
    let time=Date.UTC(2026,11,16);
    const board=new HeistBoard(store,vi.fn(),()=>time);
    board.takeRuby();
    board.deliver();
    board.startBoss();
    for (let i=0;i<3;i++) board.activateSeal(i);
    board.deliver();
    const oldSave=store.exportSnapshot();
    const migrated=sanitizeSaveData({...oldSave,collection:undefined});
    expect(migrated.collection).toMatchObject({rubies:1,crowns:1});
    time+=7*86400000;
    board.refresh();
    const fresh=sanitizeSaveData(store.exportSnapshot());
    expect(fresh.weekly).toMatchObject({escapes:0,bossWins:0});
    expect(trophies(fresh.collection,4)).toMatchObject({ruby:true,crown:true});
  });

  it('only pays each trial and gold threshold once and preserves decorations on reload',()=>{
    const store=new GameStore(), c=store.state.collection;
    c.pet=store.addPet('blocky_pup').uid;
    c.furniture='throne';
    c.trophy='runner';
    for (const course of COURSES) {
      const {par,reward}=courseRank(course.id);
      expect(recordCourse(c,course.id,par+1)?.coins).toBe(reward);
      expect(recordCourse(c,course.id,par)?.coins).toBe(reward);
      expect(recordCourse(c,course.id,par-1)?.coins).toBe(0);
      expect(recordCourse(c,course.id,par)).toBeNull();
    }
    const restored = new GameStore(undefined,sanitizeSaveData(store.exportSnapshot()));
    expect(restored.state.collection).toEqual(c);
    expect(trophies(c,0).runner).toBe(true);
    const root=new THREE.Group();
    vaultShowcase(root,restored,new Interactions(),vi.fn())(1);
    expect(root.getObjectByName('runner')?.visible).toBe(true);
    expect(root.getObjectByName('throne')?.visible).toBe(true);
    expect(sanitizeSaveData({collection:{furniture:'invalid',records:{z1v1:NaN},crowns:-1}}).collection)
      .toMatchObject({furniture:'sofa',crowns:0,records:{}});
  });
  it('starts timing from a grounded start tile, only once per visit',()=>{
    const course=COURSES[0]!,start=course.pieces[0]!;
    const vault=new VaultRuntime([course]);
    const position=new THREE.Vector3(start.x,start.y,start.z);
    const p={position,group:new THREE.Group(),isGrounded:()=>true,isRespawning:()=>false};
    vault.update(.1,p,position);
    vault.update(3,p,position);
    expect(vault.runTime).toBe(0);
    position.x+=.5;
    vault.update(6,p,position);
    expect(vault.finishTrial('invalid')).toBe(0);
    expect(vault.finishTrial(course.id)).toBe(6);
    expect(vault.finishTrial(course.id)).toBe(0);
    vault.dispose();
  });
  it('rotates three activities, pauses outside free roam and pays only completed objectives',()=>{
    const i=new Interactions(), pay=vi.fn(),alert=vi.fn(),p=new THREE.Vector3(20,0,20);
    expect(compassRoleForKind('event').label).toBe('EVENT');
    const events=new IslandEvents(new THREE.Group(),i,pay,alert);
    events.update(20,p,true);
    events.update(100,p,false);
    expect(events.seconds).toBe(45);
    events.pinned=true;
    for (let n=0;n<8;n++) {
      events.update(.01,p,true);
      p.copy(events.target!);
      p.y=0;
      events.update(2,p,true);
    }
    expect(pay).toHaveBeenCalledTimes(8);
    expect(pay).toHaveBeenLastCalledWith(21,true);
    const use=(x:number,z:number)=>{
      press(i,x,z,false,false);
      return press(i,x,z);
    };
    events.update(56,p,true);
    use(-69,17);
    expect(events.security).toBe(true);
    expect(events.caught()).toBe(true);
    expect(events.progress).toBe(0);
    use(-69,17);
    use(-83,9);
    use(-91,29);
    expect(pay).toHaveBeenLastCalledWith(40,true);
    expect(alert).toHaveBeenCalledTimes(3);
    events.update(56,p,true);
    expect(use(-33,26)).toBeNull();
    use(4,62);
    expect(events.target?.x).toBe(-33);
    use(-33,26);
    expect(pay).toHaveBeenLastCalledWith(35,true);
    expect(events.active).toBe(false);
    events.update(56,p,true);
    events.update(46,p,true);
    expect(events.active).toBe(false);
    expect(pay).toHaveBeenCalledTimes(10);
  });
});
