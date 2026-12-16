import type { Mesh } from 'three';
import { Scenery } from '../world/islands/Scenery';

const ink=0x30243d, trim=0xffb62c, milk=0xfff4df, berry=0xec3154;
// Attach one batched detail mesh to each pivot. The palette-tinted outfit and
// the face atlas remain independent of these trims when changing gear.
export function dressRunner(part: Mesh): Mesh | null {
  const a=new Scenery();
  switch(part.name) {
    case 'player_head':
      part.scale.setScalar(1.13);
      for(const side of [-1,1]) {
        a.oval(ink,.222*side,-.038,.018,.066,.105,.109);
        a.oval(trim,.251*side,-.037,.018,.052,.075,.077);
      }
      break;
    case 'player_torso':
      a.box(ink,0,-.142,0,.6,.098,.38);
      a.box(trim,0,-.138,-.199,.122,.079,.026);
      a.box(milk,0,.122,-.173,.026,.398,.022);
      for(const side of [-1,1]){
        a.box(ink,.186*side,.162,-.164,.074,.492,.036,0,0,-side*.09);
        a.box(trim,.18*side,.12,-.191,.082,.057,.023);
      }
      a.oval(berry,0,.338,.01,.354,.097,.24);
      a.box(berry,-.107,.234,.202,.15,.32,.06,0,0,-.29);
      a.box(milk,-.137,.141,.241,.135,.04,.014,0,0,-.29);
      break;
    case 'player_backpack':
      a.box(ink,0,.014,.21,.46,.476,.19);
      a.box(0xc24c29,0,-.03,.31,.4,.285,.067);
      a.box(trim,0,.133,.31,.427,.139,.081);
      for(const x of [-.141,.141]) a.box(ink,x,.046,.353,.043,.294,.022);
      a.box(0x22efef,0,.023,.364,.12,.12,.032,0,0,Math.PI/4);
      break;
    case 'player_leg_l': case 'player_leg_r':
      part.scale.x=1.11;
      a.box(ink,0,-.741,-.045,.236,.145,.366);
      a.box(milk,0,-.832,-.049,.248,.06,.39);
      a.box(berry,0,-.704,-.04,.245,.046,.336);
      for (const z of [-.18,-.105]) a.box(milk,0,-.662,z,.148,.024,.032);
      break;
    case 'player_arm_l': case 'player_arm_r':
      a.box(ink,0,-.635,0,.223,.184,.237);
      a.box(trim,0,-.551,0,.236,.061,.25);
      a.box(milk,0,-.208,0,.218,.032,.227);
      break;
    default:return null;
  }
  const mesh=a.mesh('runner_'+part.name,false);
  part.add(mesh);
  return mesh;
}
