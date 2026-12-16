import * as THREE from 'three';
import { Scenery, GOLD, WHITE, solid } from './islands/Scenery';
import { type Collection, trophies } from '../data/vaultCollection';
import { PET_BY_ID } from '../data/petConfig';
import type { GameStore } from '../state/GameStore';
import { companion, animateCompanion } from '../entities/Companion';
import type { Interactions } from '../advanced/interact/Interactions';

const X = 5.5, Z = 46.9;
export const showcaseCollider = solid(X,Z,5.45,1.72,1.05);

function seat(kind:Collection['furniture']) {
  const art = new Scenery();
  if (kind === 'fountain') {
    for (const y of [.26,.95]) {
      art.drum(WHITE,0,y,0,1.06-y*.4,.25,12);
      art.drum(0x02cef4,0,y+.14,0,1-y*.4,.09,12);
    }
    art.drum(GOLD,0,.6,0,.22,.7);
    art.gem(0,1.51,0,.49,0x086aca,0x53fff7);
  } else {
    const royal = kind === 'throne', tint = royal ? 0x9330c3 : 0x00b791;
    art.box(royal ? GOLD : 0x81493d,0,.31,0,2.42,.45,1.51);
    art.box(tint,0,.61,-.14,2.15,.38,1.15);
    art.box(tint,0,1,.6,2.4,royal?1.8:1.12,.37);
    for (const sign of [-1,1]) {
      art.box(royal?GOLD:0x5ae5bb,sign*1.13,.85,0,.37,.6,1.56);
      art.box(royal?0xff4992:WHITE,sign*.62,1,.21,.59,.6,.26,0,0,.18*sign);
    }
    if (royal) for (const x of [-.8,0,.8]) art.gem(x,1.96,0.6,.43,GOLD,WHITE);
  }
  return art.mesh(kind);
}

function award(kind:Collection['trophy']) {
  const art = new Scenery();
  if (kind === 'sail') {
    art.drum(0x15b8c8,0,.06,0,.6,.13,16);
    art.box(0xd67814,0,.2,0,1.05,.22,.48);
    art.box(GOLD,0,.32,0,1.25,.09,.55);
    art.drum(GOLD,0,.82,0,.04,.99);
    for (let n=0;n<7;n++) {
      const width=.54-.066*n;
      art.box(n%2?0xffc332:0xffea77,-width/2,.42+.11*n,0,width,.115,.12);
      if(n<5) art.box(WHITE,width/2,.42+.11*n,0,width,.115,.11);
    }
    art.box(0xff5148,.13,1.24,0,.3,.15,.09);
  } else if (kind === 'runner') {
    art.drum(GOLD,0,.2,0,.13,.44);
    art.drum(GOLD,0,.6,0,.21,.6,12,2.2);
    for (const x of [-.4,.4]) art.disc(GOLD,x,.71,0,.18,.09);
  } else if (kind === 'crown') {
    art.drum(GOLD,0,.32,0,.53,.34,10);
    for (let i=0;i<6;i++) art.at(0,.72,0,i*Math.PI/3).drum(GOLD,0,0,.38,.22,.54,4,.04);
    art.gem(0,.49,-.52,.17,0xbd28ff,WHITE);
  } else if (kind === 'ruby') art.gem(0,.66,0,.63,0xed154f,0xff93cb);
  else {
    art.disc(GOLD,0,.7,0,.41,.16,12);
    for (let i=0;i<8;i++) art.box(GOLD,.52*Math.sin(i*Math.PI/4),.7+.52*Math.cos(i*Math.PI/4),0,.14,.14,.14);
  }
  return art.mesh(kind);
}

export function vaultShowcase(root:THREE.Group,store:GameStore,interactions:Interactions,open:()=>void) {
  const group = new THREE.Group();
  group.name = 'Vault gallery';
  group.position.set(X,0,Z);
  root.add(group);
  const base = new Scenery();
  base.box(0x247583,0,.06,0,5.6,.12,2);
  for (const x of [-2,2]) {
    base.drum(0x6a439a,x,.54,0,.68,1,8);
    for (const y of [.21,1.04]) base.drum(GOLD,x,y,0,.72,.17,8);
  }
  const furniture = {sofa:seat('sofa'),throne:seat('throne'),fountain:seat('fountain')};
  const cups = {sail:award('sail'),sun:award('sun'),runner:award('runner'),ruby:award('ruby'),crown:award('crown')};
  group.add(base.mesh('gallery'),...Object.values(furniture),...Object.values(cups));
  interactions.register({id:'vault_gallery',position:{x:X,y:0,z:Z-1.5},radius:2.7,maxDy:1.6,
    holdTime:0,label:'Customize vault display',onComplete:open});
  let pet:THREE.Mesh | undefined;
  let petUid = '';
  let currentSeat:THREE.Mesh | undefined, currentCup:THREE.Mesh | undefined;
  for (const mesh of [...Object.values(furniture),...Object.values(cups)]) mesh.visible=false;
  return (time:number) => {
    const {collection:c,sunKeys,pets} = store.state;
    const unlocked = trophies(c,sunKeys.length);
    if (currentSeat !== furniture[c.furniture]) {
      if (currentSeat) currentSeat.visible=false;
      currentSeat=furniture[c.furniture];
      currentSeat.visible=true;
    }
    const cup = cups[c.trophy];
    if (currentCup && currentCup !== cup) currentCup.visible=false;
    currentCup=cup;
    cup.visible = unlocked[c.trophy];
    cup.position.set(-2,1.14,0);
    cup.rotation.y = Math.sin(time)*.45;
    if (petUid !== c.pet) {
      if (pet) group.remove(pet);
      petUid = c.pet;
      const owned = pets.find(p=>p.uid===petUid);
      pet = owned && PET_BY_ID[owned.petId] ? companion(owned.petId,owned.variant) : undefined;
      if (pet) { pet.scale.setScalar(1.45); group.add(pet); }
    }
    if (pet) {
      pet.position.set(2,1.86+Math.sin(time*2)*.07,0);
      pet.rotation.y = Math.sin(time*.8)*.57;
      animateCompanion(pet,time,true);
    }
  };
}
