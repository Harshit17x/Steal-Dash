import {tile,type IslandJob,type TileKind} from './islandJobs';


export const GUARDIANS={
  hub:{name:'Captain Claw',environment:'Storm deck',rounds:3,escape:12,
    advice:'Follow the drifting life ring. Stay inside when each wave hits.',aura:'aura_tide'},
  z1:{name:'The Treasurer',environment:'Coin press',rounds:3,escape:11,
    advice:'Lock both lit safes in order before the press slams.',aura:'aura_mintmark'},
  z2:{name:'Grid Eye',environment:'Switchyard',rounds:4,escape:10,
    advice:'Jump over the moving laser. Watch which wall lights up.',aura:'aura_volt'},
  z3:{name:'Veil Queen',environment:'Mirror court',rounds:3,escape:9,
    advice:'Memorize the flashes, then activate the runes in order.',aura:'aura_wisp'},
} as const;

// Keep each random choice inside a tested jump envelope. The gap is measured
// edge to edge so a long beam or a large arena never extends a jump.
export function buildStages(base:IslandJob,random:()=>number) {
  const tiles=base.tiles.map(t=>({...t}));
  const cache=tiles.length-1;
  tiles[cache]!.kind='cache';
  let last=tiles[cache]!;
  const sign=()=>random()<.5?-1:1;
  function add(kind:TileKind,side:number,width=3.3,depth=3.5,gap=1.9,up=0,value=0) {
    const forward=last.forward+(depth+last.depth)/2+gap;
    last=tile(kind,forward,side,last.height+up,width,depth,value);
    tiles.push(last);
  }
  const seals:number[]=[];
  for(let route=0;route<3;route++) {
    const bend=sign();
    const shift=bend*(1.15+.55*random());
    const unstable=Math.floor(random()*3);
    const plank=(i:number,side:number,up=0)=>add(i===unstable?'fragile':'step',side,3.25,3.4,1.85,up);
    switch(base.id) {
      case 'hub': {
        const coast=route===0?last.side:0;
        plank(0,coast,.2);
        const late=random()<.5;
        if (late) plank(1,coast+shift*.65);
        const takeoff=last.side;
        add('spring',takeoff,3.7,3.4,1.8);
        add('step',takeoff,4.5,4.4,2.85,.35);
        if (!late) plank(1,coast+shift*.65);
        plank(2,last.side/2,-.25);
        break;
      }
      case 'z1': {
        const narrow=1+Math.floor(random()*2);
        for(let i=0;i<4;i++) {
          const side=[shift,shift,0,-shift][i]!;
          if (i===narrow) add('beam',side,1.55,4.5,1.55,.15);
          else plank(i,side,i===0?.28:0);
        }
        break;
      }
      case 'z2': {
        const timed=random()<.5?0:3;
        add('step',shift,3.8,4,1.8,.22);
        add('gate',shift,3.45,5.6,1.75,0,timed);
        plank(1,0);
        if (route===0) plank(2,-shift,.2);
        else add('gate',-shift,3.4,5.6,1.75,0,route===1?1:2);
        break;
      }
      case 'z3': {
        const phase=route===1?'sun':'moon';
        const path=random()<.5?[0,shift,shift,0,-shift]:[0,shift,0,-shift,0];
        for (const x of path) add(phase,x,2.95+random()*.35,3.2,1.85,.12);
        break;
      }
    }
    if (route<2) {
      seals.push(tiles.length);
      add('seal',0,4.5,4.4,1.85);
    }
  }

  const arena=tiles.length;
  add('arena',0,10.8,9,1.8);
  const bend=sign(), turn=sign();
  const cracked=[random()<.5?1:2,random()<.5?3:4];
  for (let i=0;i<5;i++) {
    const width=base.id==='hub'?3.85:3.25;
    const side=[0,1.3*bend,0,1.3*turn,0][i]!;
    add(cracked.includes(i) ? 'fragile':'step',side,width,3.5,1.85,i%2===0?.2:0);
  }
  add('exit',0,5.5,5.5,1.85);
  return {job:{...base,tiles},cache,seals,arena};
}

export const PAD_DISTANCE=3.15;
export const PAD_RADIUS=1.38;
