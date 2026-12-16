import * as THREE from 'three';
import { capsuleIntersectsAABB, type AABB } from '../core/Physics';
import type { IslandJob, JobTile } from '../data/islandJobs';
import type { PlayerController } from '../entities/PlayerController';
import type { InputSnapshot } from '../core/InputManager';

import { buildStages, GUARDIANS, laneAt } from '../data/islandStages';

export const PIER_Y = 2.4;
export type JobFeedback = 'miss' | 'collect' | 'checkpoint' | 'shift' | 'launch' | 'guardian' | 'defeat' | 'pulse';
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
  readonly job:IslandJob;
  readonly cache:number;
  readonly seals:number[];
  readonly arena:number;
  side=0;
  bossRound=0;
  bossActive=false;
  bossRemaining=0;
  bossLane=0;
  bossLocked=false;
  escapeLeft=0;
  constructor(base:IslandJob,private feedback:(kind:JobFeedback)=>void,private random=Math.random) {
    this.targetWeight=[3,5,7][Math.floor(random()*3)]!;
    const built=buildStages(base,random);
    const job=this.job=built.job;
    this.cache=built.cache;
    this.seals=built.seals;
    this.arena=built.arena;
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
  get guard() {return GUARDIANS[this.job.id];}
  get move() {return this.guard.moves[this.bossRound];}
  get defeated() {return this.bossRound>=this.guard.moves.length;}
  get onTarget() {return laneAt(this.job.tiles,this.arena,this.forward,this.side)===this.bossLane;}
  private arm() {
    this.bossActive=true;
    this.bossLane=this.bossRound===0 ? Math.floor(this.random()*3)-1 :
      (this.bossLane+2+Math.floor(this.random()*2))%3-1;
    this.bossLocked=false;
    this.bossRemaining=this.guard.tempo-.15*this.bossRound+(this.bossRound===0?1:0)+(this.misses>=3?.6:0);
  }
  get progress() { return this.last/(this.job.tiles.length-1); }
  get action() {
    const tile=this.job.tiles[this.standing];
    if (!tile || this.finished) return '';
    if (this.bossActive) return this.move==='lock' && this.onTarget && !this.bossLocked?'Lock':'';
    if (tile.kind==='seal' && this.checkpoint<=this.standing) {
      if (this.job.id==='z2') return 'Hack';
      if (this.standing>this.checkpoint) return this.job.id==='z3'?'Shift':'Unlock';
    }
    if (tile.kind==='loot' && this.checkpoint>0 && !this.carrying) return 'Steal';
    if (tile.kind==='relay' && this.job.id==='z2') return 'Hack';
    if (this.job.id==='z3' && (tile.kind==='dock'||tile.kind==='anchor')) return 'Shift';
    return '';
  }

  private syncTiles() {
    this.job.tiles.forEach((tile,i)=>{
      const on = tile.kind==='moon' ? this.moon : tile.kind==='sun' ? !this.moon : true;
      this.colliders[i]!.enabled=(i<=this.arena || this.defeated) && on && (this.cracks.get(i)??1)>0;
    });
  }
  place(player:PlayerController) {
    const p=this.positions[this.checkpoint]!;
    player.teleportTo(p.x,p.y+.05,p.z,this.job.yaw);
    this.previous=this.standing=-1;
    this.last=this.checkpoint;
    this.side=this.job.tiles[this.last]!.side;
    this.forward=this.job.tiles[this.last]!.forward;
  }
  private miss(player:PlayerController,message:string) {
    this.misses++;
    this.note=message;
    this.noteTime=this.bossActive ? .68 : 1.55;
    this.power=0;
    this.cracks.clear();
    if (this.job.id==='z1' && !this.checkpoint) this.collected.clear();
    if (this.job.id==='z3') this.moon=this.checkpoint>0 && this.checkpoint!==this.seals[0];
    if (this.bossActive) this.bossRound=Math.max(0,this.bossRound-1);
    this.bossActive=false;
    this.escapeLeft=0;
    this.syncTiles();
    this.place(player);
    this.feedback('miss');
  }
  private secure(index:number) {
    if (index<=this.checkpoint) return;
    this.checkpoint=index;
    if (index!==this.arena) {
      this.note=this.seals.includes(index)?'Seal open · Checkpoint saved':'Checkpoint saved';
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
    this.side=(p.x-this.start.x)*Math.cos(job.yaw)-(p.z-this.start.z)*Math.sin(job.yaw);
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
    if (this.bossActive) {
      if (input.interactPressed && this.action==='Lock') this.bossLocked=true;
      if (this.bossRemaining>.42 && this.bossRemaining-dt<=.42) this.feedback('pulse');
      this.bossRemaining-=dt;
      if (this.bossRemaining<=0) {
        const elevated=p.y-this.positions[this.arena]!.y>.35;
        if (!this.onTarget) return this.miss(player,'Missed the marked pad');
        if (this.move==='jump' ? !elevated : i!==this.arena)
          return this.miss(player,this.move==='jump'?'Jump just before zero':'Stay on the pad');
        if (this.move==='lock' && !this.bossLocked) return this.miss(player,'Lock the marked pad');
        this.bossRound++;
        if (this.defeated) {
          this.bossActive=false;
          this.syncTiles();
          this.feedback('defeat');
        } else {
          this.arm();
          this.feedback('collect');
        }
      }
    }
    if (this.defeated) {
      if (this.escapeLeft>0) {
        this.escapeLeft-=dt;
        if (this.escapeLeft<=0) return this.miss(player,'Time up · Run again');
      } else if (forward>job.tiles[this.arena]!.forward+1.5) {
        this.escapeLeft=this.guard.escape+(this.misses>=3?2:0);
      }
    }
    if (!tile) return;
    this.last=i;
    if (landed && this.seals.some(n=>i>n && this.checkpoint<n))
      return this.miss(player,'Activate the gold seal first');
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
      case 'fragile': case 'sun': case 'moon':
        if (!this.cracks.has(i)) this.cracks.set(i,this.misses>=3?3:2);
        break;
      case 'cache':
        if (job.id==='hub' ? this.collected.size!==3 : !this.carrying)
          return this.miss(player,job.id==='hub'?'Collect all three pearls':'Take the loot first');
        this.secure(i);
        break;
      case 'seal':
        if (this.checkpoint<this.cache)
          return this.miss(player,'Unlock the previous seal');
        break;
      case 'arena':
        this.secure(i);
        if (!this.bossActive && !this.defeated) {
          this.arm();
          this.feedback('guardian');
        }
        break;
      case 'exit':
        if (!this.defeated || this.escapeLeft<=0) return this.miss(player,'Beat the guardian first');
        this.finished=true;
        break;
    }

    const action=this.action;
    if (!input.interactPressed || !action) return;
    if (tile.kind==='seal') this.secure(i);
    if (action==='Shift') {
      this.moon=!this.moon;
      if (tile.kind!=='seal') this.feedback('shift');
    } else if (action==='Hack') {
      this.power=this.misses>=3?11:8;
      if (tile.kind!=='seal') this.feedback('shift');
    } else if (action==='Steal') {
      this.carrying=true;
      this.moon=true;
      this.secure(i);
      this.feedback('collect');
    }
    this.syncTiles();
  }

  hint(touch:boolean) {
    if (this.bossActive && (this.noteTime<=0 || this.note==='Checkpoint saved')) {
      const lane=['Left','Center','Right'][this.bossLane+1];
      const cue=this.move==='jump'?(this.bossRemaining<=.42?'Jump now!':'Jump at 0.4s'):
        this.move==='stand' || this.bossLocked?(this.onTarget?'Hold here':'Stand on green'):touch?'Tap Lock':'F to lock';
      return lane+' · '+cue+' · '+Math.max(.1,this.bossRemaining).toFixed(1)+'s';
    }
    if (this.noteTime>0 && !(this.note==='Checkpoint saved' && this.action)) return this.note;
    if (!this.started && this.job.id==='hub') return touch?'Hold Jump at the white line':'Hold Space at the white line';
    const action=this.action, key=touch ? 'Tap '+action : 'F to '+action.toLowerCase();
    if (action==='Steal') return key+' · '+this.job.item;
    const tile=this.job.tiles[this.last]!;
    if (this.defeated) {
      if (this.escapeLeft<=0) return 'Run forward · '+(this.guard.escape+(this.misses>=3?2:0))+'s escape';
      return (tile.kind==='fragile' && this.standing===this.last?'Jump!':'Escape')+' · '+this.escapeLeft.toFixed(1)+'s left';
    }
    if (this.last>=this.cache) {
      if (tile.kind==='seal' && action && (this.standing>this.checkpoint || !this.power)) return key+' · '+(action==='Shift'?(this.moon?'Sun':'Moon')+' path':'Seal '+(this.seals.indexOf(this.last)+1));
      if (this.job.tiles[this.last+1]?.kind==='seal') return 'Land on the gold seal';
      if (this.last===this.arena-1) return 'Guardian ahead · Take the pad';
      if (tile.kind==='fragile' && this.standing===this.last) return 'Cracking! Jump now';
      if (this.job.id==='hub') return 'Ride the spring · Orange breaks';
      if (this.job.id==='z1') return 'Cross the beams · Orange breaks';
      if (this.job.id==='z2') {
        const next=this.job.tiles.find(t=>t.kind==='gate' && t.forward>this.forward-.46);
        if (!next) return 'Jump to the guardian';
        if (tile.kind==='seal' && this.power) return 'Hacked · '+this.power.toFixed(1)+'s · Watch gate';
        if (next.value===1 || next.value===2) return this.power?'Hack · '+this.power.toFixed(1)+'s left':'Hack the seal first';
      }
    }
    switch (this.job.id) {
      case 'hub': return this.collected.size===3?'Ride the spring to the cache':
        this.collected.size+' / 3 pearls · '+(this.last===1||this.last===2?'Jump onto the spring':'Jump to the pearls');
      case 'z1':
        if (this.carrying) return 'Take the bullion to the cache';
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
        if (!gate || (this.carrying && this.last<this.cache && gate.forward>this.job.tiles[this.cache]!.forward)) return 'Take the core to the cache';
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
