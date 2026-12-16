import * as THREE from 'three';
import { ATTACKS, BOSS_GATE, SEALS, SIDE_VAULTS, CACHE_SITES, cacheLocation, CREW_SAFE, DROP, type HeistBoard } from '../systems/HeistBoard';
import type { Interactions } from '../advanced/interact/Interactions';
import { Scenery, GOLD, WHITE } from './islands/Scenery';

export function heistSites(root: THREE.Group, board: HeistBoard, interactions: Interactions,
  player: THREE.Vector3, canStart: () => boolean, open: () => void,
  pursuit?: { alert: (zone: 1 | 3) => void; warden: THREE.Vector3; celebrate?:()=>void }) {
  const collection = new THREE.Group();
  collection.name = 'heist_sites';
  root.add(collection);
  const chest = new Scenery();
  chest.box(0x7a3ce3, 0, .43, 0, 1.55, .72, 1.06);
  chest.box(0xaa6cff, 0, .91, 0, 1.52, .24, 1.04);
  chest.box(GOLD, 0, .77, 0, 1.62, .1, 1.12);
  for (const x of [-.59, .59]) chest.box(GOLD, x, .55, 0, .14, 1.04, 1.12);
  for (const z of [-.57,.57]) chest.box(0x54fff1, 0,.73,z,.34,.34,.1,0,0,Math.PI/4);
  chest.box(0x4e3268,0,1.04,0,1.2,.04,.78);
  const cache = chest.mesh('stash');
  const boxes = CACHE_SITES.map((site, i) => {
    const mesh = cache.clone();
    mesh.position.set(site.x,0,site.z);
    mesh.scale.setScalar(.75);
    mesh.visible = false;
    collection.add(mesh);
    interactions.register({id:'cache_'+i, position:mesh.position, radius:1.7, maxDy:1.6, priority:3, holdTime:.65, color:'#9c52ff',
      label:'Open secret chest', canUse:()=>mesh.visible && !board.busy, onComplete:()=>{ if(board.openCache(i)) mesh.visible=false; }});
    return mesh;
  });
  const art = new Scenery();
  art.box(0x654f82,0,1,0,1.96,1.95,1.46);
  for (const y of [.16,1.82]) art.box(GOLD,0,y,0,2.06,.25,1.58);
  for (const dir of [-1,1]) {
    const face = art.at(0,1,0,dir<0?Math.PI:0);
    for (const side of [-1,1]) {
      face.disc(WHITE,.44*side,0,.75,.4,.13,10);
      face.disc(side===1?0x1fe3ed:0xff396b,.44*side,0,.84,.31,.1,10);
      face.box(0x433557,.44*side,0,.92,.1,.31,.05);
    }
  }
  art.gem(0,2.52,0,.65,0xff1d63,0xffb4ca);
  const safe = art.mesh('crew_safe');
  safe.visible = false;
  safe.position.set(CREW_SAFE.x,0,CREW_SAFE.z);
  const beacon = new Scenery();
  beacon.drum(0x08b989,0,.04,0,1.75,.07,32);
  beacon.drum(0x6bffbf,0,.09,0,1.55,.035,32);
  beacon.box(WHITE,0,.12,0,1.1,.04,1.1,Math.PI/4);
  const drop = beacon.mesh('crew_drop',false);
  drop.position.set(DROP.x,0,DROP.z);
  const gem = new Scenery();
  gem.gem(0,0,0,.54,0xff0c55,0xffcfd8);
  const ruby = gem.mesh('stolen_ruby',false);
  collection.add(safe,ruby,drop);
  interactions.register({ id:'crew_safe', position:safe.position, radius:2.55, maxDy:1.7, holdTime:.45,
    label:'Open Twin Vault', locked:()=>board.alarmWarning ?? (canStart()?null:'Deposit your relic first'), color:'#ff3978',
    canUse:()=>safe.visible && !board.busy, onComplete:()=>{ if(canStart() && !board.alarmWarning) open(); }});
  interactions.register({ id:'crew_drop', position:drop.position, radius:2.4, maxDy:1.7, holdTime:.28,
    label:()=>board.carrying?'Bank '+board.item+' · '+board.payout+' coins':'Donate spare relic', color:'#19d78e',
    canUse:()=>board.carrying || board.surplus, onComplete:()=>{
      if (!board.carrying) board.donate();
      else if (board.deliver()) pursuit?.celebrate?.();
    } });
  const safes = SIDE_VAULTS.map((site,i) => {
    const prop = new Scenery();
    const color = i === 0 ? 0xff9623 : 0x41dcff;
    prop.drum(0x40345b,0,.6,0,.86,1.2,8);
    for (const y of [.15,1.12]) prop.drum(color,0,y,0,.93,.15,8);
    prop.gem(0,1.83,0,.68,color,WHITE);
    const mesh = prop.mesh('side_safe_'+i);
    mesh.position.set(site.x,0,site.z);
    collection.add(mesh);
    interactions.register({ id:'side_safe_'+i, position:mesh.position, radius:2.25, maxDy:1.7,
      label:site.name+' · Risk it for +'+site.bonus, color:'#ffae33', holdTime:.6+i*.2,
      canUse:()=>board.nextSafe===site, onComplete:()=>{ if(board.stealExtra()) pursuit?.alert(1); }});
    return mesh;
  });

  const throne = new Scenery();
  throne.drum(0x583285,0,.58,0,1.05,1.15,8);
  throne.drum(GOLD,0,1.19,0,1.18,.18,8);
  throne.drum(0x9a5cea,0,1.34,0,.88,.16,8);
  const gate = throne.mesh('eclipse_throne');
  gate.position.set(BOSS_GATE.x,0,BOSS_GATE.z);
  const crest = new Scenery();
  crest.drum(GOLD,0,0,0,.68,.36,10);
  crest.drum(0xffda50,0,-.12,0,.74,.1,10);
  for(let k=0;k<6;k++) {
    const point = crest.at(0,0,0,k*Math.PI/3);
    point.drum(GOLD,0,.32,.59,.31,.6,4,.05);
    point.gem(0,.6,.59,.126,0xec65ff,WHITE);
    point.gem(0,.04,.69,.14,0x713cd8,0xd788ff);
  }
  const crown = crest.mesh('eclipse_crown',false);
  collection.add(gate,crown);
  interactions.register({id:'boss_gate', position:gate.position, radius:2.35, maxDy:1.6,
    label:'Challenge the Warden', color:'#ffba24', holdTime:.65,
    canUse:()=>board.unlocked && !board.busy, locked:()=>canStart()?null:'Deposit your relic first',
    onComplete:()=>{ if(board.startBoss()) pursuit?.alert(3); }});
  const seals = SEALS.map((site,i)=>{
    const glyph = new Scenery();
    glyph.drum(0x533286,0,.04,0,1.72,.08,12);
    glyph.drum(GOLD,0,.12,0,1.6,.08,12);
    glyph.drum(0x7d3af6,0,.19,0,1.4,.07,12);
    for (let n=0;n<=i;n++) glyph.box(WHITE,(n-i/2)*.56,.25,0,.29,.06,1.44);
    for(const side of [-1,1]) glyph.gem(side*1.56,1.05,0,.32,GOLD,WHITE);
    const mesh = glyph.mesh('eclipse_seal_'+i,false);
    mesh.position.set(site.x,site.y ?? 0,site.z);
    collection.add(mesh);
    interactions.register({id:'boss_seal_'+i,position:mesh.position,radius:2.1,maxDy:1.65,
      label:'Activate '+site.name+' · '+(i+1)+'/3',color:'#ffbb3a',holdTime:.45,
      canUse:()=>board.seal===i, onComplete:()=>{ if(board.activateSeal(i)) pursuit?.alert(3); }});
    return mesh;
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.29,3.5,48),new THREE.MeshBasicMaterial({
    color:0xff245a, transparent:true, opacity:.92, side:THREE.DoubleSide, depthWrite:false
  }));
  ring.rotation.x = -Math.PI/2;
  const closing = ring.clone();
  const lane = new THREE.Mesh(new THREE.BoxGeometry(ATTACKS[1].radius*2,.04,24),
    new THREE.MeshBasicMaterial({color:0xff245a,transparent:true,opacity:.32,depthWrite:false}));
  const stripe = new THREE.Mesh(lane.geometry, ring.material);
  collection.add(ring,closing,lane,stripe);
  let day = -1, opened = -1;
  let sites: number[] = [];
  return (time:number, overview = false) => {
    collection.visible = board.unlocked;
    safe.visible = board.unlocked && !board.busy;
    if (!board.unlocked) return;
    board.refresh();
    if (day !== board.state.day || opened !== board.state.opened.length) {
      day = board.state.day;
      opened = board.state.opened.length;
      sites = board.sites;
      boxes.forEach((mesh,i) => {
        const point = cacheLocation(i,day)!;
        mesh.position.set(point.x,0,point.z);
      });
    }
    boxes.forEach((mesh,i)=>{
      mesh.visible = !overview && !board.busy && sites.includes(i) && Math.abs(player.y-mesh.position.y)<2 &&
        mesh.position.distanceToSquared(player)<4.3**2;
    });
    safes.forEach((mesh,i)=>{ mesh.visible=board.nextSafe===SIDE_VAULTS[i]; });
    seals.forEach((mesh,i)=>{ mesh.visible=board.seal===i; });
    gate.visible = !board.busy;
    crown.visible = gate.visible || board.item==='Crown' || (board.bossActive && !!pursuit);
    if (board.bossActive && pursuit) {
      crown.position.copy(pursuit.warden);
      crown.position.y += 3.11+Math.sin(time*4)*.07;
    }
    const arrival = board.bossActive && board.seal === 0 ? Math.max(0,board.recovery-.6) : 0;
    if (arrival) crown.position.lerp(gate.position,arrival).y += 2.4*arrival + Math.sin(arrival*Math.PI)*3;
    crown.scale.setScalar(gate.visible ? 1 : .74 + arrival*.6);
    ruby.visible = board.item==='Ruby';
    drop.visible = board.carrying || board.surplus;
    if (gate.visible) crown.position.set(BOSS_GATE.x,2.24+Math.sin(time*3)*.15,BOSS_GATE.z);
    crown.rotation.y = time;
    lane.visible = stripe.visible = board.pulse?.phase === 1;
    ring.visible = closing.visible = !!board.pulse && !lane.visible;
    if (board.pulse) {
      const {x,y,z,remaining,phase,angle} = board.pulse;
      const attack = ATTACKS[phase]!;
      const fraction = remaining/attack.windup;
      if (phase === 1) {
        lane.position.set(x,y+.34,z);
        stripe.position.copy(lane.position);
        lane.rotation.y = stripe.rotation.y = angle;
        stripe.scale.x = fraction;
      } else {
        ring.position.set(x,y+.34,z);
        ring.scale.setScalar(attack.radius/3.5);
        closing.position.copy(ring.position);
        closing.scale.setScalar(fraction*attack.radius/3.5);
      }
    }
    if (board.carrying) {
      const cargo = ruby.visible ? ruby : crown;
      cargo.position.set(player.x,player.y+2.75+Math.sin(time*4)*.12,player.z);
      cargo.rotation.y = time*2;
      drop.rotation.y = time;
    }
  };
}
