import * as THREE from 'three';
import { PAD_RADIUS } from '../../data/islandStages';
import { safes, runes } from '../../systems/ArenaFight';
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

// All large set pieces sit outside the jump corridor, leaving the escape lane open.
function setting(job:IslandJob) {
  const s=new Scenery();
  for(const d of [-1,1]) {
    if(job.id==='hub') {
      // Raked masts, alternating sail panels and a brass ship's wheel
      const mast=s.at(d*6.52,0,-3.95,-d*.41);
      mast.drum(0x733922,0,1.3,0,.24,10);
      mast.box(0x894323,0,5.4,0,4.2,.22,.28);
      for(let k=-2;k<=2;k++) {
        mast.box(k%2?CREAM:ruby,k*.74,3.68,.23,.75,3.18,.18);
        mast.box(k%2?CREAM:ruby,k*.74,1.76,.08,.75,.78,.16,0,.41);
      }
      mast.box(GOLD,.66,6,0,1.4,.54,.11);
      mast.disc(ink,0,3.62,.41,.94,.19);
      mast.disc(GOLD,0,3.62,.54,.72,.13);
      mast.disc(ink,0,3.62,.62,.51,.11);
      for(let k=0;k<4;k++) mast.box(CREAM,0,3.62,.75,1.75,.13,.1,0,0,k*Math.PI/4);
      for(let i=-2;i<=2;i++) {
        s.drum(0x88432b,d*5.46,-.57,i*2,.25,2.35,10);
        s.drum(CREAM,d*5.46,.52,i*2,.27,.19);
      }
      s.box(0xf19529,d*5.46,.34,0,.12,.14,8.1);
    } else if(job.id==='z1') {
      const wall=s.at(d*6.4,0,-4,-d*.38);
      wall.box(0x753523,0,.8,0,4.5,9,1);
      for(let k=-1;k<=1;k++) for(let n=0;n<4;n++){
        wall.box(0xe59a39,k*1.4,n*1.3+.38,.62,1.27,1.16,.4);
        wall.box(0xffdd79,k*1.4,n*1.3+.38,.84,1.08,.96,.09);
        wall.disc(0x713718,k*1.4,n*1.3+.38,.95,.19,.15);
      }
      s.drum(ink,d*5.7,.1,0,.52,7,8);
      for(let i=0;i<6;i++) s.drum(i%2?GOLD:0x99512a,d*5.7,i*.5+.61,0,.63,.36);
      s.box(0x85412c,d*5.1,.1,0,.4,.14,9);
    } else if(job.id==='z2') {
      for(let n=-1;n<=1;n++) {
        const p=s.at(d*5.95,0,n*3.9);
        const h=n===-1?5.7:1.3;
        p.drum(ink,0,h/2-1,0,.66,h+2,6);
        p.drum(AQUA,0,h*.56,0,.47,h*.81,6);
        for(let k=0;k<=3;k++) p.drum(0x38476c,0,k*h/3,0,.7,.18,6);
      }
      for(let i=-4;i<=4;i++) {
        s.box(0x1a324f,i*1.1,.06,0,.056,.035,8.88);
        s.box(0x81f8ff,0,.06,i,10.53,.03,.04);
      }
      s.box(AQUA,d*5.28,.1,0,.12,.13,8.96);
    } else {
      const arch=s.at(d*6.3,0,-4,-d*.46);
      arch.box(0x351f6b,0,1,0,3.49,7,.68);
      arch.box(0xb280ff,0,2.16,.38,2.9,4.64,.12);
      arch.box(0x3c237b,0,2.26,.46,2.57,4.32,.1);
      arch.gem(0,2.7,.72,1.16,0x9635fa,0xfb94ff);
      for(let i=-1;i<=1;i++) arch.drum(GOLD,i*1.28,4.82,0,.72,i?1.46:2.85,5,.01);
      for(let k=-2;k<=2;k++) {
        s.gem(d*5.55,.7,k*1.72,.43,0xbc5eff,WHITE);
        s.box(0x382067,d*5.13,.09,k*1.7,.35,.09,1.46);
      }
      for(let k=0;k<14;k++) s.at(0,0,0,k*Math.PI/7).box(0xffc8ff,0,.115,3.66,.11,.04,.48);
    }
  }
  return s.mesh('arena_'+job.id,false);
}

function station(s:Scenery,id:string,n:number) {
  if (id==='z1') {
    s.drum(ink,0,.1,0,1.27,.1,8);
    s.drum(GOLD,0,.165,0,1.09,.06,8);
    s.drum(ink,0,.22,-.13,.43,.06);
    s.box(ink,0,.22,.35,.31,.065,.59);
  } else {
    s.drum(ink,0,.13,0,1.27,.11,24);
    s.drum([AQUA,0xec88ff,GOLD][n]!,0,.21,0,1.12,.06,24);
    s.drum(0x4b2577,0,.25,0,.98,.03,24);
    if(n===0) {
      s.drum(WHITE,0,.3,0,.77,.03,24);
      s.drum(0x4b2577,.26,.33,-.22,.65,.03,24);
    } else if (n===1) {
      for(let d=0;d<2;d++) s.box(WHITE,0,.3+d*.02,0,1.22,.02,1.22,d*Math.PI/4);
    } else {
      s.drum(GOLD,0,.29,0,.51,.04);
      for(let i=0;i<8;i++) s.at(0,0,0,i*Math.PI/4).box(WHITE,0,.32,.72,.12,.04,.32);
    }
  }
}

export class IslandGuardian {
  readonly group=new THREE.Group();
  private body;
  private hitAt=-10;
  private rounds=0;
  private effect;
  private signal;
  private marker;
  constructor(job:IslandJob) {
    const arena=job.tiles.find(t=>t.kind==='arena')!;
    this.group.position.set(0,arena.height,-arena.forward);
    this.body=guardian(job);
    const effect=new Scenery(), marker=new Scenery(), signal=new Scenery();
    if(job.id==='hub') {
      for(let i=-8;i<=8;i++){
        const x=i*.65,h=.49+.22*Math.cos(i*1.5);
        effect.box(0x009fde,x,.19,0,.66,h,.68);
        effect.oval(WHITE,x,h*.65+.17,.17,.53,.25,.39);
      }
      marker.drum(0x008779,0,.16,0,PAD_RADIUS,.08,32);
      marker.drum(mint,0,.21,0,1.11,.06,32);
      for(let i=0;i<16;i++) marker.at(0,0,0,i*Math.PI/8).box(i%4<2?WHITE:ruby,0,.3,1.25,.51,.19,.27);
      signal.box(AQUA,0,.19,0,10.63,.1,.27);
    } else if(job.id==='z2') {
      effect.box(ruby,0,.42,0,10.9,.27,.3);
      effect.box(WHITE,0,.46,0,10.9,.1,.34);
      for(const d of [-1,1]) effect.oval(ruby,d*5.3,.39,0,.34,.39,.38);
      marker.box(0xff5321,0,.21,0,10.64,.19,.48);
      for(let n=-4;n<=4;n++) marker.box(WHITE,n,.34,0,.53,.05,.22);
      signal.box(0xffdf5a,0,.19,0,10.64,.08,.06);
    } else {
      const stations=job.id==='z1'?safes:runes;
      const floor=new Scenery();
      stations.forEach(([x,z],i)=>station(floor.at(x,0,z),job.id,i));
      this.group.add(floor.mesh('arena_stations',false));
      for(let i=0;i<16;i++) {
        marker.at(0,0,0,i*Math.PI/8).box(job.id==='z1'?mint:WHITE,0,.43,1.21,.49,.15,.21);
        signal.at(0,0,0,i*Math.PI/8).box(job.id==='z1'?mint:AQUA,0,.25,1.49,.38,.16,.13);
      }
      if (job.id==='z1') {
        for(const d of [-1,1]) {
          effect.box(ink,d*4.92,0,0,1.05,.76,7.8);
          for(let k=-4;k<=4;k++) effect.box(k%2?GOLD:ruby,d*4.91,-.4,k*.82,1.1,.22,.7);
        }
      } else for(let i=0;i<12;i++) effect.at(0,0,0,i*Math.PI/6).gem(0,.6,1.42,.22,0xcf3eff,WHITE);
    }
    this.marker=marker.mesh('boss_mark',false);
    this.signal=signal.mesh('boss_cue',false);
    this.effect=effect.mesh('attack_'+job.id,false);
    for(const mesh of [this.marker,this.effect,this.signal]) (mesh.material as THREE.MeshLambertMaterial).emissive.setHex(0x372035);
    this.group.add(setting(job),this.body,this.marker,this.effect,this.signal);
  }
  update(run:IslandJobRun,time:number) {
    const f=run.fight;
    if (f.round>this.rounds) this.hitAt=time;
    this.rounds=f.round;
    const hit=Math.max(0,1-(time-this.hitAt)*2.2);
    this.body.visible=!run.defeated || hit>0;
    this.body.position.set(f.active?Math.sin(time*1.3)*.48:0,2.58+.21*Math.sin(time*3),-5.42-hit);
    this.body.rotation.y=.16*Math.sin(time*2);
    this.body.rotation.z=.055*Math.sin(time*3)+hit*.25;
    this.body.scale.setScalar(run.defeated?hit:f.active?1+.14*Math.max(0,1-f.remaining):1);
    this.effect.visible=this.marker.visible=this.signal.visible=f.active;
    if(!f.active) return;
    switch(f.id) {
      case 'hub':
        this.marker.position.set(f.floatX,0,f.floatZ);
        this.signal.position.z=-4.21;
        this.effect.visible=f.remaining<1.35;
        this.effect.position.z=f.floatZ-(4.4+f.floatZ)*f.remaining/1.35;
        break;
      case 'z1':
        this.marker.position.set(safes[f.target]![0],0,safes[f.target]![1]);
        this.signal.position.copy(this.marker.position);
        this.signal.scale.setScalar(1+.15*Math.sin(time*6));
        this.effect.position.y=.56+Math.min(1,f.remaining/1.5)*3.55;
        break;
      case 'z2': {
        const position=(obj:THREE.Mesh,v:number)=>{
          obj.rotation.y=f.horizontal?Math.PI/2:0;
          obj.scale.x=f.horizontal?.82:1;
          obj.position.set(f.horizontal?v:0,0,f.horizontal?0:v);
        };
        const edge=f.horizontal?5.3:4.4;
        position(this.marker,-edge*f.sign);
        position(this.effect,f.beam);
        position(this.signal,f.beam+f.sign*.58);
        this.signal.visible=this.effect.visible=Math.abs(f.beam)<=edge+.35;
        break;
      }
      case 'z3': {
        const n=f.revealing?f.flash:f.station;
        this.marker.visible=n>=0;
        this.effect.visible=this.signal.visible=f.revealing && n>=0;
        if(n>=0){
          this.marker.position.set(runes[n]![0],0,runes[n]![1]);
          this.signal.position.copy(this.marker.position);
          this.effect.position.copy(this.marker.position);
          this.effect.rotation.y=time;
        }
      }
    }
  }
}
