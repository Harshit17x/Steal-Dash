import * as THREE from 'three';
import { CACHE_SITES, CREW_SAFE, DROP, type HeistBoard } from '../systems/HeistBoard';
import type { Interactions } from '../advanced/interact/Interactions';
import { Scenery, GOLD, WHITE } from './islands/Scenery';

export function heistSites(root: THREE.Group, board: HeistBoard, interactions: Interactions,
  player: THREE.Vector3, canStart: () => boolean, open: () => void) {
  const collection = new THREE.Group();
  collection.name = 'heist_sites';
  root.add(collection);
  const chest = new Scenery();
  chest.box(0x7a3ce3, 0, .43, 0, 1.55, .72, 1.06);
  chest.box(0xaa6cff, 0, .91, 0, 1.52, .24, 1.04);
  chest.box(GOLD, 0, .77, 0, 1.62, .1, 1.12);
  for (const x of [-.59, .59]) chest.box(GOLD, x, .55, 0, .14, 1.04, 1.12);
  for (const z of [-.57,.57]) chest.box(0x54fff1, 0,.73,z,.34,.34,.1,0,0,Math.PI/4);
  chest.gem(0,1.59,0,.37,0x16f0dc,WHITE);
  const cache = chest.mesh('stash');
  const boxes = CACHE_SITES.map((site, i) => {
    const mesh = cache.clone();
    mesh.position.set(site.x,0,site.z);
    mesh.visible = false;
    collection.add(mesh);
    interactions.register({id:'cache_'+i, position:mesh.position, radius:2.05, maxDy:1.6, holdTime:.5, color:'#9c52ff',
      label:'Open secret chest', canUse:()=>mesh.visible, onComplete:()=>{ if(board.openCache(i)) mesh.visible=false; }});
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
    label:'Open Twin Vault', locked:()=>canStart()?null:'Deposit your relic first', color:'#ff3978',
    canUse:()=>safe.visible, onComplete:()=>{ if(canStart()) open(); }});
  interactions.register({ id:'crew_drop', position:drop.position, radius:2.4, maxDy:1.7, holdTime:.28,
    label:()=>board.carrying?'Deliver ruby':'Donate spare relic', color:'#19d78e',
    canUse:()=>board.carrying || board.surplus, onComplete:()=>board.carrying?board.deliver():board.donate() });
  let day = -1, opened = -1;
  return (time:number) => {
    collection.visible = board.unlocked;
    safe.visible = board.unlocked && !board.carrying;
    if (!board.unlocked) return;
    board.refresh();
    if (day !== board.state.day || opened !== board.state.opened.length) {
      day = board.state.day;
      opened = board.state.opened.length;
      const sites = board.sites;
      boxes.forEach((mesh, i)=>{ mesh.visible = sites.includes(i); });
    }
    ruby.visible = board.carrying;
    drop.visible = board.carrying || board.surplus;
    if (board.carrying) {
      ruby.position.set(player.x, player.y+2.75+Math.sin(time*4)*.12,player.z);
      ruby.rotation.y = time*2;
      drop.rotation.y = time;
    }
  };
}
