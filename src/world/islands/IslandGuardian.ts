import * as THREE from 'three';
import { PAD_DISTANCE, PAD_RADIUS } from '../../data/islandStages';
import type { IslandJob } from '../../data/islandJobs';
import type { IslandJobRun } from '../../systems/IslandJobRun';
import { AQUA, CREAM, GOLD, Scenery, WHITE } from './Scenery';

const ink=0x252040, ruby=0xf53655, mint=0x0affac;
function guardian(job:IslandJob) {
  const s=new Scenery();
  const eye=(x:number,y:number,z:number)=>{
    s.oval(CREAM,x,y,z,.43,.51,.34);
    s.oval(ink,x,y,z+.22,.31,.36,.22);
    s.oval(WHITE,x-.09,y+.14,z+.4,.1,.1,.08);
  };
  if (job.id==='hub') {
    s.oval(ruby,0,0,0,1.85,1.13,1.28);
    s.oval(0xffac79,0,-.48,.75,1.31,.55,.56);
    s.drum(ink,0,1.17,0,1.18,.62,8,1.31);
    s.drum(GOLD,0,.9,0,1.5,.13);
    s.gem(0,1.35,1.35,.41,AQUA,WHITE);
    for (const d of [-1,1]) {
      eye(d*.72,.54,1.02);
      for(let i=0;i<3;i++) s.box(0xec485b,d*(1.52+i*.18),-.79,.32-i*.54,1.25,.36,.4,0,0,-d*.67);
      s.box(0xd13246,d*1.99,.05,0,1.5,.52,.64,0,0,d*.55);
      s.oval(ruby,d*2.66,.5,.32,.89,.79,.72);
      for(const claw of [-1,1]) s.drum(0xff6661,d*2.66+claw*.46,1.27,.32,.49,1.12,7,.07,0,claw*.13);
    }
  } else if (job.id==='z1') {
    s.box(0xaf5015,0,0,0,3.64,3,2);
    s.box(GOLD,0,.1,0,3.39,2.78,2.23);
    s.box(ink,0,.56,1.12,2.92,.82,.18);
    s.disc(job.dark,0,-.67,1.15,.81,.22);
    s.disc(CREAM,0,-.67,1.3,.63,.16);
    s.box(job.dark,0,-.67,1.45,.2,.91,.17,0,0,.6);
    for(const d of [-1,1]) {
      s.box(AQUA,d*.74,.5,1.24,.86,.24,.06,0,0,d*.25);
      s.box(ink,d*2.18,0,0,.89,.86,.94);
      for(let i=0;i<3;i++) s.box(i===0?0xe18018:GOLD,d*2.72,-.71+i*.5,.44,1.28,.46,1.66);
    }
  } else if (job.id==='z2') {
    s.oval(ink,0,0,0,1.65,1.54,1.48);
    s.disc(AQUA,0,0,1.04,1.29,.42);
    s.disc(ink,0,0,1.32,1.06,.34);
    s.disc(ruby,0,.01,1.51,.74,.21);
    s.disc(WHITE,-.18,.3,1.66,.25,.12);
    for(const d of [-1,1]) for(let n=0;n<3;n++) {
      s.box(0x36517a,d*(1.82+n*.57),.4+n*.23,0,.49,2.6-n*.58,.92,0,0,-.24*d);
      s.box(AQUA,d*(1.82+n*.57),.4+n*.23,.5,.25,1.98-n*.49,.09,0,0,-.24*d);
    }
  } else {
    s.drum(0x732adb,0,-.84,0,1.88,2.2,9,.47);
    s.oval(ink,0,.51,0,1.4,1.32,1.18);
    s.drum(GOLD,0,1.5,0,1.43,.34);
    for(let k=0;k<8;k++) s.at(0,0,0,k*Math.PI/4).drum(GOLD,0,1.98,1.23,.39,k%2?.87:1.26,5,.04);
    s.gem(0,1.57,1.46,.47,0xc93cff,WHITE);
    s.gem(0,-.67,1.26,.64,AQUA,WHITE);
    for (const d of [-1,1]) {
      s.box(0xf890ff,d*.57,.46,1.11,.74,.21,.17,0,0,d*.25);
      for(let n=0;n<3;n++) s.gem(d*(1.87+n*.59),-.25+n*.52,0,.62-n*.1,0x9754ff,0xff9bed);
    }
  }
  return s.mesh('guardian_'+job.id,false);
}

export class IslandGuardian {
  readonly group=new THREE.Group();
  private body;
  private target;
  private wave;
  private hitAt=-10;
  private rounds=0;
  private pulse;
  private pads:THREE.Mesh[]=[];
  constructor(job:IslandJob) {
    const arena=job.tiles.find(t=>t.kind==='arena')!;
    this.group.position.set(0,arena.height,-arena.forward);
    this.body=guardian(job);
    this.group.add(this.body);
    for (const lane of [-1,0,1]) {
      const p=new Scenery();
      p.drum(ink,0,.09,0,PAD_RADIUS,.1,32);
      p.drum(0xa93454,0,.15,0,PAD_RADIUS-.14,.04,32);
      for (const d of [-1,1]) p.box(CREAM,0,.19,0,1.48,.03,.22,d*.78);
      const pad=p.mesh('warning',false);
      pad.position.x=lane*PAD_DISTANCE;
      this.pads.push(pad);
      this.group.add(pad);
    }
    const ring=new Scenery();
    ring.drum(WHITE,0,.12,0,PAD_RADIUS,.09,32);
    ring.drum(0x048257,0,.18,0,PAD_RADIUS-.13,.05,32);
    ring.drum(mint,0,.21,0,.82,.03,24);
    for(let n=0;n<4;n++) ring.at(0,0,0,n*Math.PI/2).box(WHITE,0,.23,.99,.26,.04,.36);
    this.target=ring.mesh('safe_pad',false);
    this.pulse=new THREE.Mesh(new THREE.RingGeometry(.93,1,48),new THREE.MeshBasicMaterial({color:0xfff580,side:THREE.DoubleSide}));
    this.pulse.rotation.x=-Math.PI/2;
    const wave=new Scenery();
    wave.box(WHITE,0,.32,0,10.8,.065,.19);
    wave.box(job.accent,0,.29,.18,10.8,.09,.18);
    for (let n=-5;n<=5;n++) wave.box(WHITE,n,.33,-.28,.42,.06,.14);
    this.wave=wave.mesh('guardian_wave',false);
    this.group.add(this.target,this.pulse,this.wave);
  }
  update(run:IslandJobRun,time:number) {
    if (run.bossRound>this.rounds) this.hitAt=time;
    this.rounds=run.bossRound;
    const hit=Math.max(0,1-(time-this.hitAt)*2.2);
    this.group.visible=!run.defeated || hit>0;
    this.wave.visible=run.bossActive && run.bossRemaining<1.2;
    this.wave.position.z=-run.bossRemaining*3.7;
    this.body.position.set(run.bossActive?run.bossLane*.62:0,2.65+.23*Math.sin(time*3),-5.25);
    this.body.rotation.y=.16*Math.sin(time*2);
    this.body.rotation.z=.055*Math.sin(time*3)+hit*.25;
    this.body.position.z-=hit;
    this.body.scale.setScalar(run.defeated?hit:run.bossActive?1+.17*Math.max(0,1-run.bossRemaining):1);
    this.target.visible=this.pulse.visible=run.bossActive;
    for(const [i,pad] of this.pads.entries()) pad.visible=!run.defeated && (!run.bossActive || i!==run.bossLane+1);
    this.target.position.x=run.bossLane*PAD_DISTANCE;
    this.pulse.position.set(this.target.position.x,.28,0);
    this.pulse.scale.setScalar(PAD_RADIUS+Math.min(1,run.bossRemaining/run.guard.tempo)*1.36);
    this.pulse.material.color.setHex(run.bossLocked?mint:run.bossRemaining<.42?WHITE:GOLD);
  }
}
