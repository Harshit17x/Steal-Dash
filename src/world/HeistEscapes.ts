import * as THREE from 'three';
import { LIFT, ROOFS, TUNNEL, SHORTCUT, type HeistBoard } from '../systems/HeistBoard';
import type { Interactions } from '../advanced/interact/Interactions';
import { Scenery, AQUA, GOLD, WHITE, solid } from './islands/Scenery';

export const ZIP_SECONDS = .8;
export const LANDING = { x:-38, y:0, z:20 };

// These decks only unfold during a skyline escape. They never enter the street
// navmesh or the camera's list of ground-level obstacles.
export function heistEscapes(root: THREE.Group, board: HeistBoard, interactions: Interactions,
  travel: (kind: 'lift' | 'roof' | 'tunnel') => void) {
  const roof = new Scenery();
  const slabs = ROOFS.map(({x,y,z}, i) => {
    const tile = roof.at(x,y,z);
    tile.box(0x4f436c,0,-.47,0,5.2,.94,5.6);
    tile.box(GOLD,0,-.19,0,5.3,.18,5.7);
    for (const side of [-1,1]) {
      tile.box(AQUA,0,.01,2.68*side,5.2,.04,.16);
      tile.box(0x463450,0,-4.44,3.65*side,.55,7.1,.55);
      tile.box(GOLD,0,-1.08,3.16*side,.8,.44,1.6);
      for (const level of [-2,-4.8,-7.3]) tile.box(GOLD,0,level,3.65*side,.65,.25,.65);
      for (let j=-2;j<=2;j++) tile.box(0xffefae,j,-.59,2.81*side,.64,.36,.05);
      tile.box(WHITE,.05,.025,.52*side,1.54,.05,.28,-side*Math.PI/4);
    }
    if (i === ROOFS.length-1) {
      for (const sign of [-1,1]) tile.box(GOLD,1,1.54,sign*2,.24,3.1,.24);
      tile.box(GOLD,1,3.1,0,.28,.28,4.4);
      tile.drum(0x1fd895,0,.04,0,1.66,.07,20);
      tile.gem(1,2.63,0,.45,AQUA,WHITE);
    }
    return solid(x,z,5.2,5.6,y,y-.94);
  });
  const end = ROOFS[ROOFS.length-1]!;
  const span = LANDING.x - end.x - 1;
  const descent = end.y - .5;
  roof.box(0x3a304d,LANDING.x-span/2,end.y+3.1-descent/2,end.z,
    Math.hypot(span,descent),.09,.09,0,0,-Math.atan2(descent,span));
  for (const side of [-1,1]) roof.box(0x12c99a,LANDING.x,1.8,LANDING.z+side*2,.22,3.6,.22);
  roof.box(GOLD,LANDING.x,3.6,LANDING.z,.28,.28,4.4);
  const rooftops = roof.mesh('treasury_rooftops');
  root.add(rooftops);
  const pad = new Scenery();
  pad.drum(0x392d51,0,.1,0,1.62,.2,16);
  pad.drum(AQUA,0,.22,0,1.43,.05,16);
  pad.drum(0x47476c,0,.26,0,1.21,.05,16);
  for (const side of [-1,1]) {
    pad.box(WHITE,side*.4,.3,0,1.05,.05,.25,-side*.6);
    pad.box(GOLD,side*1.52,.64,0,.2,1.22,.2);
    pad.gem(side*1.52,1.41,0,.28,AQUA,WHITE);
  }
  const lift = pad.mesh('skyline_lift');
  lift.position.set(LIFT.x,0,LIFT.z);
  root.add(lift);
  const entrance = new Scenery();
  entrance.drum(0x282440,0,.08,0,1.55,.16,20);
  for (let i=0;i<12;i++) {
    const a = Math.PI*i/6;
    entrance.box(i%2 ? GOLD : 0x44ffae,Math.sin(a)*1.43,.2,Math.cos(a)*1.43,.67,.16,.22,a);
  }
  for (const side of [-1,1]) {
    entrance.box(0x13a47a,side*1.33,.75,0,.16,1.48,.16);
    entrance.box(0x66ffc6,side*.31,1.2,0,.86,.22,.21,0,0,side*.65);
  }
  const tunnel = entrance.mesh('treasury_tunnel');
  const chute = tunnel.clone();
  tunnel.position.set(TUNNEL.x,0,TUNNEL.z);
  chute.position.set(SHORTCUT.x,0,SHORTCUT.z);
  root.add(tunnel,chute);

  let riding = 0;
  interactions.register({id:'sky_lift', position:lift.position, radius:2.2, maxDy:1.6,
    holdTime:.35, color:'#15cadd', label:'Rooftop lift · Jump for +25',
    canUse:()=>board.canEscape, onComplete:()=>{ if (board.takeLift()) travel('lift'); }});
  interactions.register({id:'sky_zip', position:end, radius:2.45, maxDy:1.5,
    holdTime:.25, color:'#32dfa3', label:'Zip to Plaza · +25 coins',
    canUse:()=>board.onRoof, onComplete:()=>{
      if (board.escapeVia('roof')) {
        riding = ZIP_SECONDS;
        travel('roof');
      }
    }});
  for (const [site, mesh] of [[TUNNEL,tunnel], [SHORTCUT,chute]] as const) {
    interactions.register({id:mesh===tunnel?'bank_tunnel':'vault_chute', position:mesh.position,
      radius:2.05, maxDy:1.65, holdTime:.68, color:'#42efb1', label:'Shortcut · Pay 15 from haul',
      canUse:()=>board.canEscape && board.tunnel===site,
      onComplete:()=>{ if (board.escapeVia('tunnel')) travel('tunnel'); }});
  }
  function sync(dt = 0) {
    riding = Math.max(0,riding-dt);
    lift.visible = board.canEscape;
    tunnel.visible = board.canEscape && board.tunnel === TUNNEL;
    chute.visible = board.canEscape && board.tunnel === SHORTCUT;
    rooftops.visible = board.onRoof || riding > 0;
    for (const slab of slabs) slab.enabled = board.onRoof;
  }
  sync();
  return { slabs, sync };
}
