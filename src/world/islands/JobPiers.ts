import * as THREE from 'three';
import { IslandGuardian } from './IslandGuardian';
import { GOLD, Scenery, WHITE, CREAM, AQUA } from './Scenery';
import { ISLAND_JOBS, type IslandJob, type JobTile } from '../../data/islandJobs';
import { gateSignal, PIER_Y, type IslandJobRun } from '../../systems/IslandJobRun';

const coral=0xff5159, teak=0x9b5235, green=0x24fc9d, plum=0x542e7d;
function prize(s:Scenery,job:IslandJob) {
  if (job.id==='hub') {
    s.oval(0xffdaef,0,0,0,.62,.62,.62);
    s.oval(WHITE,-.21,.35,.45,.18,.14,.14);
    s.oval(WHITE,.05,.46,.42,.075,.07,.07);
    for(let k=-3;k<=3;k++) {
      const a=k*.42;
      s.oval(k%2?0xff6682:0xff9194,.57*Math.sin(a),-.48,.57*Math.cos(a),.21,.2,.22);
    }
    s.drum(GOLD,0,-.58,0,.55,.14);
  } else if (job.id==='z1') {
    for (let n=0;n<3;n++) {
      const bar=s.at(n===2?0:n-.5,n===2?.28:-.1,0);
      bar.box(0xef8d16,0,0,0,.91,.32,.61);
      bar.box(GOLD,0,.12,0,.83,.22,.57);
      bar.box(CREAM,0,.24,0,.42,.03,.24);
    }
  } else if (job.id==='z2') {
    s.drum(AQUA,0,0,0,.42,1.15,8);
    for (const dir of [-1,1]) s.drum(0x304763,0,.54*dir,0,.51,.23,8);
    for (let n=0;n<4;n++) s.at(0,0,0,n*Math.PI/2).box(WHITE,0,0,.4,.14,.83,.09);
  } else {
    s.gem(0,0,0,.81,0xa43df7,0xf692fc);
    for (let n=0;n<6;n++) s.at(0,0,0,n*Math.PI/3).drum(GOLD,0,.42,.54,.24,.67,4,.01);
  }
}

export function jobEntrances(root:THREE.Group) {
  const markers=ISLAND_JOBS.map(job=>{
    const s=new Scenery();
    s.drum(job.dark,0,.09,0,1.58,.18,16);
    s.drum(job.accent,0,.2,0,1.48,.06,16);
    s.drum(WHITE,0,.25,0,1.2,.05,16);
    for(let n=0;n<8;n++) s.at(0,0,0,n*Math.PI/4).box(job.dark,0,.29,.89,.21,.04,.36);
    const sign=new Scenery();
    prize(sign,job);
    const marker=sign.mesh('job_icon',false);
    const pad=s.mesh('pier_'+job.id,false);
    pad.position.set(job.entrance[0],0,job.entrance[1]);
    pad.add(marker);
    root.add(pad);
    return {marker,pad,job};
  });
  return (time:number,zone?:string|null)=>{
    for (const {marker,pad,job} of markers) {
      pad.visible=!zone || zone===job.id;
      marker.position.y=1.77+.15*Math.sin(2*time);
      marker.rotation.y=time;
    }
  };
}

// Raised enamel numerals on the two forks. Readable without a texture atlas.
function number(s:Scenery,value:number) {
  const segments=['','bc','abged','abgcd','fgbc'][value]!;
  s.box(0x754118,0,1.14,-1.3,1.46,1.85,.18);
  s.box(0xffe596,0,1.14,-1.19,1.25,1.67,.09);
  for (const [i,letter] of [...'abcdefg'].entries()) {
    if (!segments.includes(letter)) continue;
    const horiz='agd'.includes(letter);
    s.box(0x783018,[0,.34,.34,0,-.34,-.34,0][i]!,1.14+[.59,.3,-.3,-.59,-.3,.3,0][i]!,
      -1.12,horiz ? .76 : .16,horiz ? .16 : .61,.07);
  }
}

function deck(s:Scenery,job:IslandJob,t:JobTile) {
  const w=t.width,d=t.depth;
  const tint=t.kind==='exit'?green:t.kind==='moon'?0x52d4ff:t.kind==='sun'?0xffbc29:job.accent;
  const trim=t.kind==='relay'||t.kind==='anchor'?GOLD:tint;
  s.box(job.dark,0,-.36,0,w,.5,d);
  s.box(trim,0,-.115,0,w+.03,.18,d+.03);
  if (job.id==='hub') {
    for (let k=0;k<7;k++) s.box(k%2?0xffce87:0xf6ad6b,0,-.005,d*((k+.5)/7-.5),w-.18,.05,d/7-.045);
    for(const side of [-1,1]) {
      s.drum(0x028d98,side*(w/2-.23),-.72,0,.39,d,12,1,Math.PI/2);
      for (const sign of [-1,1]) s.drum(WHITE,side*(w/2-.23),-.72,sign*d*.36,.4,.23,12,1,Math.PI/2);
    }
  } else if (job.id==='z1') {
    s.box(0xffedc5,0,-.025,0,w-.18,.07,d-.18);
    for(const side of [-1,1]) s.box(0xd6892e,side*(w/2-.25),.021,0,.08,.018,d-.2);
    if (t.kind==='scale') {
      s.drum(0xd7892c,0,.025,0,1.37,.04,16);
      s.drum(GOLD,0,.05,0,1.22,.035,16);
      number(s,t.value);
    }
    if (t.kind==='relay') {
      s.drum(0x04845c,0,.03,0,1.65,.07,24);
      for(let i=0;i<12;i++) s.at(0,.08,0,i*Math.PI/6).box(GOLD,0,0,1.32,.08,.04,.32);
      s.box(WHITE,.22,.1,0,.11,.06,1.72,-.27);
    }
  } else if (job.id==='z2') {
    s.box(0x426584,0,-.02,0,w-.22,.07,d-.22);
    for(const a of [-1,1]) {
      for(let k=-2;k<=2;k++) s.box(AQUA,a*(w/2-.42),.025,k*.56,.32,.04,.3,.5);
      if(t.kind==='gate') {
        s.box(0x283953,a*w/2,1.59,0,.3,3.48,.42);
        s.box(GOLD,a*w/2,3.28,0,.52,.29,.61);
      }
    }
    if (t.kind==='relay') {
      for(const a of [-1,1]) {
        s.box(0x182d48,a*1.57,.63,0,.65,1.4,1.35);
        s.box(AQUA,a*1.57,1.35,0,.55,.08,1.15);
      }
    }
  } else {
    s.box(0x945dd9,0,-.024,0,w-.22,.06,d-.22);
    s.drum(tint,0,.022,0,1.04,.04,12);
    if (t.kind==='moon') s.drum(plum,.31,.068,-.22,.83,.04,12);
    if (t.kind==='sun') for(let i=0;i<8;i++) s.at(0,.05,0,i*Math.PI/4).box(WHITE,0,0,1.11,.11,.05,.39);
    if (t.kind==='anchor'||t.kind==='dock') for (const side of [-1,1])
      s.gem(side*(w/2-.18),.94,0,.52,side>0?GOLD:AQUA,WHITE);
  }
  if (t.kind!=='spring' && t.kind!=='exit') {
    const z=-d/2+.36;
    const line=Math.min(2.4,w-.26);
    s.box(job.dark,0,.102,z,line,.03,.26);
    for(let k=-1;k<=1;k++) s.box(WHITE,k*line/3,.124,z,line*.27,.02,.14);
  }
  if(t.kind==='spring') {
    s.box(coral,0,.045,0,w-.28,.05,d-.28);
    for(let k=-1;k<=1;k++) for(const side of [-1,1])
      s.box(WHITE,side*.53,.093,k*.81,1.3,.04,.23,-side*.41);
  }
  if(t.kind==='cache'||t.kind==='seal') {
    s.drum(job.dark,0,.055,0,1.53,.06,24);
    s.drum(t.kind==='seal'?GOLD:green,0,.095,0,1.38,.04,24);
    s.drum(job.dark,0,.13,0,.48,.04,20);
    s.box(job.dark,0,.13,.49,.38,.04,.76);
    for (const side of [-1,1]) s.gem(side*(w/2-.23),.78,0,.42,t.kind==='seal'?GOLD:green,WHITE);
  }
  if(t.kind==='fragile') {
    s.box(0xff7425,0,.05,0,w-.14,.065,d-.14);
    for (let n=0;n<4;n++) s.box(0x813523,(n%2)*.14,.09,-.82+n*.56,.18,.025,.86,n%2?.68:-.68);
    for (const side of [-1,1]) for(let n=-1;n<=1;n++) s.box(WHITE,side*1.12,.09,n*.72,.46,.02,.24,.55);
  }
  if(t.kind==='exit') {
    for(const x of [-1,1]) {
      s.box(0x08715c,x*(w/2-.25),2,0,.36,4,.46);
      s.box(green,x*(w/2-.25),2,.25,.14,4,.04);
    }
    for(let n=0;n<12;n++) for(let y=0;y<2;y++)
      s.box((n+y)%2?WHITE:0x165550,w*((n+.5)/12-.5),3.8+y*.38,0,w/12,.38,.39);
    s.drum(green,0,.04,0,1.54,.09,16);
  }
}

function backdrop(s:Scenery,job:IslandJob) {
  // Float distinct silhouettes above the water without filling the jump corridor.
  for (let n=0;n*7<job.tiles[job.tiles.length-1]!.forward;n++) {
    const side=n%2?1:-1;
    const offset=job.id==='hub' && side<0 ? 7+n%3 : 8+n%3*2;
    const scenery=s.at(side*offset,-PIER_Y,-n*7,side*.34);
    if(job.id==='hub') {
      const sail=n%3===1?0x2d87ec:coral;
      scenery.oval(teak,0,-1.32,0,2.54,.89,1.12);
      scenery.oval(WHITE,0,-.88,0,2.39,.49,1.11);
      scenery.oval(sail,0,-.71,0,2.32,.37,1.06);
      scenery.oval(CREAM,0,-.48,0,1.96,.23,.92);
      scenery.drum(teak,0,2.21,0,.09,5.12);
      scenery.box(GOLD,-.45,4.56,0,.86,.4,.09);
      for(let k=0;k<9;k++) {
        scenery.box(k%4<2?sail:CREAM,(9-k)*.114,.41+k*.45,0,(9-k)*.22,.46,.13);
        if(k<7) scenery.box(WHITE,-(7-k)*.129,.41+k*.45,0,(7-k)*.25,.46,.13);
      }
    } else if(job.id==='z1') {
      scenery.drum(job.dark,0,1,0,2.1,6,8);
      for(let k=0;k<(n%4)+3;k++) {
        scenery.drum(k%2?GOLD:0xff9116,0,4+k*.55,0,2.21,.52,16);
        scenery.drum(0xffedac,0,4.2+k*.55,0,2.22,.07,16);
      }
    } else if(job.id==='z2') {
      scenery.drum(0x143957,0,1,0,1.64,7,8);
      scenery.drum(AQUA,0,5,0,1,5+n%3,8);
      for(let k=0;k<5;k++) scenery.drum(0x1c5166,0,3+k,0,1.39,.36,8);
    } else {
      scenery.rock(0x624986,0,0,0,3.6,4.5,3.6,n);
      for(const a of [-1,1]) {
        const crystal=a>0?0xdf89ff:0x85f5ff;
        scenery.drum(crystal,a*1.24,4,0,1.45,8+n%4,5,.12,0,-a*.24);
        scenery.drum(crystal,a*1.5,2,1.6,.9,6,5,0,0,-a*.5);
      }
    }
  }
}

/** The active attempt owns its generated course and all its meshes. */
export class JobPier {
  readonly group=new THREE.Group();
  private parts;
  private loot;
  private cargo;
  private marker;
  private guardian;
  constructor(readonly job:IslandJob) {
    this.group.position.set(job.origin[0],PIER_Y,job.origin[1]);
    this.group.rotation.y=job.yaw;
    this.guardian=new IslandGuardian(job);
    this.group.add(this.guardian.group);
    const background=new Scenery();
    backdrop(background,job);
    this.group.add(background.mesh('island_skyline',false));
    const model=new Scenery();
    prize(model,job);
    this.loot=model.mesh('job_loot',false);
    this.cargo=this.loot.clone();
    this.cargo.scale.setScalar(.62);
    this.group.add(this.cargo);
    const target=new Scenery();
    for(const side of [-1,1]) target.box(WHITE,side*.28,.11,0,.77,.038,.16,-side*.55);
    this.marker=target.mesh('next_jump',false);
    this.group.add(this.marker);
    this.parts=job.tiles.map((tile,i)=>{
      const s=new Scenery();
      deck(s,job,tile);
      const mesh=s.mesh('island_step_'+i,false);
      mesh.position.set(tile.side,tile.height,-tile.forward);
      this.group.add(mesh);
      let ghost:THREE.Mesh|undefined, laser:THREE.Mesh|undefined, lamp:THREE.Mesh|undefined;
      if (tile.kind==='moon'||tile.kind==='sun') {
        const outline=new Scenery(), c=tile.kind==='moon'?AQUA:GOLD;
        for (const side of [-1,1]) {
          outline.box(plum,side*tile.width/2,0,0,.19,.13,tile.depth+.15);
          outline.box(plum,0,0,side*tile.depth/2,tile.width+.15,.13,.19);
          outline.box(c,side*tile.width/2,.08,0,.105,.045,tile.depth);
          outline.box(c,0,.08,side*tile.depth/2,tile.width,.045,.105);
        }
        for(let k=0;k<3;k++) outline.box(c,(k-1)*.38,0,0,.18,.08,.18,Math.PI/4);
        ghost=outline.mesh('phase_outline',false);
        ghost.position.copy(mesh.position);
        this.group.add(ghost);
      }
      if (tile.kind==='gate') {
        const beams=new Scenery(), lights=new Scenery();
        for (let k=0;k<6;k++) beams.box(WHITE,0,.26+k*.56,0,tile.width,.13,.12);
        for (const side of [-1,1]) lights.box(WHITE,side*tile.width/2,1.67,.25,.31,3.25,.095);
        lights.box(WHITE,0,.057,0,tile.width,.07,.26);
        laser=beams.mesh('curtain',false);
        lamp=lights.mesh('gate_state',false);
        for(const obj of [laser,lamp]) {
          obj.position.copy(mesh.position);
          this.group.add(obj);
        }
        const mat=laser.material as THREE.MeshLambertMaterial;
        mat.color.setHex(0xff1448);
        mat.emissive.setHex(0xf92c44);
      }
      let relic:THREE.Mesh|undefined;
      if (tile.kind==='loot'||tile.kind==='pearl') {
        relic=this.loot.clone();
        relic.position.copy(mesh.position);
        this.group.add(relic);
      }
      return {mesh,ghost,laser,lamp,relic,tile,index:i};
    });
  }
  dispose() {
    this.group.removeFromParent();
    const resources=new Set<THREE.BufferGeometry|THREE.Material>();
    this.group.traverse(obj=>{
      if (!(obj instanceof THREE.Mesh)) return;
      resources.add(obj.geometry);
      resources.add(obj.material);
    });
    for (const resource of resources) resource.dispose();
  }
  update(run:IslandJobRun,time:number,player:THREE.Vector3) {
    this.guardian.update(run,time);
    const next=this.parts.find(part=>part.tile.forward>run.job.tiles[run.last]!.forward);
    this.marker.visible=!!next && next.tile.kind!=='scale' && next.tile.kind!=='spring' &&
      !!run.colliders[next.index]?.enabled;
    if (next) this.marker.position.set(next.tile.side,next.tile.height+.1,-next.tile.forward+next.tile.depth*.28);
    this.parts.forEach(({mesh,ghost,laser,lamp,relic,tile},i)=>{
      if (i>run.arena) mesh.visible=run.defeated;
      if (ghost || tile.kind==='fragile') {
        mesh.visible=!!run.colliders[i]!.enabled;
        if (ghost) ghost.visible=!mesh.visible;
        const life=run.cracks.get(i);
        if (life!==undefined && life<1) mesh.scale.set(.86+life*.14,1,.86+life*.14);
        else mesh.scale.setScalar(1);
      }
      if (laser && lamp) {
        const state=gateSignal(tile.value,run.elapsed,run.power);
        // A re-energized curtain behind the player would fill the camera.
        laser.visible=state==='live' && run.forward<tile.forward+.5;
        const tint=state==='live'?coral:state==='warning'?0xffac00:green;
        const m=lamp.material as THREE.MeshLambertMaterial;
        m.color.setHex(tint);
        m.emissive.setHex(tint).multiplyScalar(.7);
      }
      if (relic) {
        relic.visible=!run.collected.has(i) && !run.carrying;
        relic.rotation.y=time*1.8;
        relic.position.y=tile.height+1.35+Math.sin(3*time+i)*.16;
      }
      if (tile.kind==='scale') mesh.scale.y=run.collected.has(i) ? .66 : 1;
    });
    this.cargo.visible=!run.bossActive && (run.carrying || run.collected.size===3);
    if (this.cargo.visible) {
      this.group.worldToLocal(this.cargo.position.copy(player));
      this.cargo.position.y+=2.83;
      this.cargo.rotation.y=time*2;
    }
  }
}
