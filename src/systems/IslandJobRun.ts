import * as THREE from 'three';
import { capsuleIntersectsAABB, type AABB } from '../core/Physics';
import type { IslandJob, JobTile } from '../data/islandJobs';
import type { PlayerController } from '../entities/PlayerController';
import type { InputSnapshot } from '../core/InputManager';

export const PIER_Y = 2.4;
export type JobFeedback = 'miss' | 'collect' | 'checkpoint' | 'shift' | 'launch';
export function pointOnJob(job:IslandJob,t:JobTile) {
  const c=Math.cos(job.yaw),s=Math.sin(job.yaw);
  return new THREE.Vector3(job.origin[0]+t.side*c-t.forward*s, PIER_Y+t.height, job.origin[1]-t.side*s-t.forward*c);
}

export function gateSignal(value:number,time:number,override:number) {
  if (value===1 || value===2) return override>0 ? (override<1?'warning':'open') : 'live';
  const cycle=(time+value*.55)%(value===3?3.25:4.2);
  return cycle<1.45 ? 'live' : cycle<(value===3?2.8:3.7)?'open':'warning';
}

/** Per-attempt state. Progress is committed only after the player lands on the extraction pad. */
export class IslandJobRun {
  readonly positions:THREE.Vector3[];
  readonly colliders:AABB[];
  readonly collected = new Set<number>();
  readonly cracks = new Map<number,number>();
  readonly targetWeight:number;
  readonly start:THREE.Vector3;
  elapsed=0;
  misses=0;
  checkpoint=0;
  last=0;
  standing=-1;
  power=0;
  moon=false;
  carrying=false;
  finished=false;
  note='';
  noteTime=0;
  private started=false;
  forward=0;
  private previous=-1;
  constructor(readonly job:IslandJob,private feedback:(kind:JobFeedback)=>void,random=Math.random) {
    this.targetWeight=[3,5,7][Math.floor(random()*3)]!;
    this.positions=job.tiles.map(t=>pointOnJob(job,t));
    this.start=this.positions[0]!;
    this.colliders=job.tiles.map((t,i)=>{
      const {x,y,z}=this.positions[i]!;
      const w=job.yaw===0?t.width:t.depth, d=job.yaw===0?t.depth:t.width;
      return {minX:x-w/2,maxX:x+w/2,minY:y-.6,maxY:y,minZ:z-d/2,maxZ:z+d/2,enabled:true};
    });
    this.syncTiles();
  }

  get rules() { return {airCap:6,groundMult:1,assist:this.misses>=3}; }
  get weight() {
    let n=0;
    for (const i of this.collected) n+=this.job.tiles[i]!.value;
    return n;
  }
  get progress() { return this.last/(this.job.tiles.length-1); }
  get action() {
    const tile=this.job.tiles[this.standing];
    if (!tile || this.finished) return '';
    if (tile.kind==='loot' && this.checkpoint>0 && !this.carrying) return 'Steal';
    if (tile.kind==='relay' && this.job.id==='z2') return 'Hack';
    if (this.job.id==='z3' && (tile.kind==='dock'||tile.kind==='anchor')) return 'Shift';
    return '';
  }

  private syncTiles() {
    this.job.tiles.forEach((tile,i)=>{
      const on = tile.kind==='moon' ? this.moon : tile.kind==='sun' ? !this.moon : true;
      this.colliders[i]!.enabled=on && (this.cracks.get(i)??1)>0;
    });
  }
  place(player:PlayerController) {
    const p=this.positions[this.checkpoint]!;
    player.teleportTo(p.x,p.y+.05,p.z,this.job.yaw);
    this.previous=this.standing=-1;
    this.last=this.checkpoint;
    this.forward=this.job.tiles[this.last]!.forward;
  }
  private miss(player:PlayerController,message:string) {
    this.misses++;
    this.note=message;
    this.noteTime=1.55;
    this.power=0;
    this.cracks.clear();
    if (this.job.id==='z1' && !this.checkpoint) this.collected.clear();
    if (this.job.id==='z3') this.moon=this.checkpoint>0;
    this.syncTiles();
    this.place(player);
    this.feedback('miss');
  }
  private secure(index:number) {
    if (index<=this.checkpoint) return;
    this.checkpoint=index;
    if (!this.carrying) {
      this.note='Checkpoint saved';
      this.noteTime=.55;
    }
    this.feedback('checkpoint');
  }

  /** Called just after the same fixed physics step as street movement. */
  update(dt:number,player:PlayerController,input:InputSnapshot) {
    if (this.finished) return;
    const {job}=this, p=player.position;
    if (input.jumpPressed || input.interactPressed || Math.hypot(input.moveX,input.moveZ)>.05) this.started=true;
    if (this.started) this.elapsed+=dt;
    this.noteTime=Math.max(0,this.noteTime-dt);
    this.power=Math.max(0,this.power-dt);
    for (const [i,time] of this.cracks) if (time>0) this.cracks.set(i,time-dt);
    this.syncTiles();
    if (p.y<PIER_Y-1.4) return this.miss(player,'Missed landing · Try again');
    const forward=this.forward=-(p.x-this.start.x)*Math.sin(job.yaw)-(p.z-this.start.z)*Math.cos(job.yaw);
    for (let i=0;i<job.tiles.length;i++) {
      const t=job.tiles[i]!;
      if (t.kind==='gate' && Math.abs(t.forward-forward)<.46 && gateSignal(t.value,this.elapsed,this.power)==='live')
        return this.miss(player,t.value===1||t.value===2?'Power restored · Hack again':'Laser trip · Cross on green');
    }
    const feet=player.getCapsule();
    this.standing=player.isGrounded()?this.colliders.findIndex(b=>Math.abs(p.y-b.maxY)<.14 &&
      capsuleIntersectsAABB(feet,b)):-1;
    const i=this.standing, tile=job.tiles[i];
    const landed=this.previous!==i;
    this.previous=i;
    if (!tile) return;
    this.last=i;
    if (landed) switch(tile.kind) {
      case 'pearl':
        if (!this.collected.has(i)) {
          this.collected.add(i);
          this.feedback('collect');
        }
        if (this.collected.size===2 && i===3) this.secure(i);
        break;
      case 'spring':
        player.applyLaunch(21.5,-Math.cos(job.yaw)*6,-Math.sin(job.yaw)*6);
        this.feedback('launch');
        break;
      case 'scale':
        if (!this.carrying && !this.checkpoint && !this.collected.has(i)) {
          // Revisit a fork to change that choice, never count both pans.
          for (const n of this.collected) if (job.tiles[n]!.forward===tile.forward) this.collected.delete(n);
          this.collected.add(i);
          this.feedback('collect');
        }
        break;
      case 'relay':
        if (job.id==='z1' && !this.checkpoint && (this.collected.size!==2 || this.weight!==this.targetWeight))
          return this.miss(player,this.weight+' kg · Need '+this.targetWeight+' kg');
        this.secure(i);
        break;
      case 'anchor':
        this.secure(i);
        break;
      case 'sun': case 'moon':
        if (!this.cracks.has(i)) this.cracks.set(i,this.misses>=3?3:2);
        break;
      case 'exit':
        if (job.id==='hub' ? this.collected.size!==3 : !this.carrying)
          return this.miss(player,job.id==='hub'?'Collect all three pearls':'Take the loot first');
        this.finished=true;
        break;
    }

    if (!input.interactPressed || !this.action) return;
    if (this.action==='Shift') {
      this.moon=!this.moon;
      this.feedback('shift');
    } else if (this.action==='Hack') {
      this.power=this.misses>=3?11:8;
      this.feedback('shift');
    } else if (this.action==='Steal') {
      this.carrying=true;
      this.moon=true;
      this.secure(i);
      this.feedback('collect');
    }
    this.syncTiles();
  }

  hint(touch:boolean) {
    if (this.noteTime>0 && !(this.note==='Checkpoint saved' && this.action)) return this.note;
    if (!this.started && this.job.id==='hub') return touch?'Hold Jump at the white line':'Hold Space at the white line';
    const action=this.action, key=touch ? 'Tap '+action : 'F to '+action.toLowerCase();
    if (action==='Steal') return key+' · '+this.job.item;
    const tile=this.job.tiles[this.last]!;
    switch (this.job.id) {
      case 'hub': return this.collected.size===3?'Ride the spring to the exit':
        this.collected.size+' / 3 pearls · '+(this.last===1||this.last===2?'Jump onto the spring':'Jump to the pearls');
      case 'z1':
        if (this.carrying) return 'Take the bullion to the exit';
        if (this.checkpoint) return tile.kind==='beam' ? 'Jump to the bullion' : 'Balance on the gold beam';
        if (this.collected.size===2 && this.weight!==this.targetWeight)
          return this.weight+' / '+this.targetWeight+' kg · Switch pans';
        return this.weight+' / '+this.targetWeight+' kg · '+(this.collected.size===2?'Land on the dial':this.collected.size?'Left 4 · Right 2':'Left 1 · Right 3');
      case 'z2': {
        if (this.last===0) return 'Jump to the first dock';
        if (action==='Hack' && !this.power) return key+' · '+(this.misses>=3?11:8)+'s shutdown';
        if (this.last>=3 && !this.carrying && !this.power) return 'Power restored · Hack again';
        if (this.last>=3 && !this.carrying) return 'Power off · '+this.power.toFixed(1)+'s';
        const gate=this.job.tiles.find(t=>t.kind==='gate' && t.forward>=this.forward-.46);
        if (gate?.value===1 && !this.checkpoint) return 'Jump to the breaker';
        if (!gate) return 'Escape with the core';
        const signal=gateSignal(gate.value,this.elapsed,this.power);
        return signal==='live'?'Wait for green':signal==='warning'?'Caution · Closing':'Green · Cross now';
      }
      case 'z3': {
        if (action==='Shift' && (tile.kind==='dock'?!this.moon:this.moon)) return key+' · '+(this.moon?'Sun bridge':'Moon bridge');
        const left=this.cracks.get(this.last);
        return (this.moon?'Moon':'Sun')+' bridge · '+(left!==undefined && this.standing===this.last?'Jump! '+Math.max(0,left).toFixed(1)+'s':'Keep moving');
      }
    }
  }
}
