import type { CosmeticItemConfig } from '../../data/cosmeticConfig';

const svg = (id:string, body:string) =>
  `<svg data-item="${id}" viewBox="0 0 64 64" aria-hidden="true" fill="#fff" stroke="#312341" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const path = (d:string, fill:string)=>`<path d="${d}" fill="${fill}"/>`;
const disc=(x:number,y:number,r:number,c:string)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const star=(x:number,y:number,r:number,c:string)=>path(`M${x} ${y-r}l${r*.3} ${r*.68} ${r*.7} ${r*.32} -${r*.7} ${r*.32} -${r*.3} ${r*.68} -${r*.3} -${r*.68} -${r*.7} -${r*.32} ${r*.7} -${r*.32}Z`,c);
const crown=path('M11 22 24 32 32 14 41 32 54 22 49 49H16Z','#ffbf24')+path('M17 43H48V51H17Z','#ffec75')+disc(32,35,4,'#ff4c81');
const blank = disc(32,32,21,'#edf1f5');
const off: Record<string, string> = {
  aura_none:'<ellipse cx="32" cy="35" rx="26" ry="12" fill="#cad6e4"/><ellipse cx="32" cy="33" rx="17" ry="6"/>',
  trail_none:path('M4 43 43 18 36 33 52 28 14 52 20 39Z','#cad6e4')+star(49,17,9,'#fff'),
  hat_none:path('M9 40V32A21 21 0 0 1 51 32L61 41H9Z','#cad6e4')+path('M29 33H52L61 41H29Z','#fff'),
};
export function cosmeticSvg(item:CosmeticItemConfig) {
  const {id,category}=item;
  const c=item.cssColor??'#ffb824';
  let shape='';
  if(off[id]) shape=off[id]+'<path d="M12 12 52 52" stroke="#fff" stroke-width="10"/><path d="M12 12 52 52" stroke="#da4160" stroke-width="6"/>';
  else if(category==='aura') {
    const ring='<ellipse cx="32" cy="43" rx="27" ry="12" fill="'+c+'"/><ellipse cx="32" cy="41" rx="20" ry="7" fill="#fff"/>';
    const flame=path('M38 6Q37 19 47 24Q52 42 32 43Q12 41 19 21L25 26Q25 14 38 6Z',c)+path('M33 25Q44 40 32 40Q20 38 33 25','#ffe560');
    const crest:Record<string,string>={
      aura_emerald:path('M16 18 24 10H41L48 18 32 36Z',c)+'<path d="M17 18H47M26 18 32 34 38 18" fill="none"/>',
      aura_cyan:path('M36 5 15 30H30L26 43 50 16H35Z',c),
      aura_flame:flame,
      aura_solstice:star(32,24,20,c)+'<g transform="rotate(45 32 24)">'+star(32,24,19,c)+'</g>'+disc(32,24,9,'#fff886'),
      aura_eclipse:disc(32,22,18,'#fff2a3')+disc(36,19,14,c)+star(43,15,6,'#fff'),
      aura_gold:star(32,21,16,'#ffcf30')+star(52,13,6,c),
      aura_tide:path('M9 22Q30 33 55 22Q50 46 32 41Q13 42 9 22Z',c)+disc(32,19,13,'#fff0ee')+disc(28,14,4,'white'),
      aura_mintmark:path('M10 37L16 22H33L38 37ZM29 37L34 22H52L57 37Z',c)+path('M20 23L25 8H42L47 23Z','#ffdd45'),
      aura_volt:disc(32,22,17,'#195d93')+path('M35 4L14 26H29L25 42L50 15H36Z',c)+star(51,30,7,'#fff'),
      aura_wisp:path('M32 3L48 22L32 42L16 22Z',c)+path('M32 3V38L17 22Z','#f2c1ff')+star(49,12,9,'white'),
      aura_prism:'<g transform="translate(4 -7) scale(.85)">'+crown+'</g>',
      aura_violet:path('M40 8A18 18 0 1 0 50 33Q25 36 40 8Z',c)+star(48,17,6,'#ffc5fb'),
    };
    shape=ring+crest[id]+disc(10,31,3,c)+disc(53,49,3,'#fff');
  } else if(category==='shirt') {
    shape=path('M23 9 10 15 4 30 15 35 19 28 16 54H48L45 28 49 35 60 30 54 15 41 9Q32 20 23 9Z',c)+'<path d="M32 16V53M18 45H46" fill="none"/>'+star(41,26,5,'#fff');
  } else if(category==='pants') {
    shape=path('M15 8H49L54 55H36L32 28 28 55H10Z',c)+path('M14 8H50V16H14Z','#64465a')+path('M26 8H38V17H26Z','#ffe05a')+'<path d="M14 27 23 17M50 27 41 17M12 48H28M36 48H52" fill="none"/>';
  } else if(category==='trail') {
    const colors=id==='trail_rainbow'?['#ff5088','#ffe449','#00e5ee']:[c,c,c];
    shape=id==='trail_dust'?disc(14,44,7,c)+disc(29,36,10,c)+disc(45,22,15,c):
      colors.map((color,i)=>path('M5 '+(26+i*11)+'l32 -14 -9 10Z',color)).join('')+star(46,27,15,c);
  } else {
    const hats:Record<string,string>={
      hat_beanie:path('M11 40Q9 13 32 13Q54 13 53 40Z',c)+disc(32,11,6,'white')+path('M9 37H55V49H9Z',c),
      hat_crown:crown,
      hat_tophat:path('M15 10H49L45 42H19Z',c)+path('M18 31H46V41H18Z','#ec455e')+path('M6 41H58V49H6Z',c),
      hat_hood:path('M32 4Q5 9 9 48L32 57 55 48Q59 9 32 4Z',c)+path('M32 17Q17 21 17 42L32 49 47 42Q47 21 32 17','#393556')+'<path stroke="#51fbfc" d="M23 34H41"/>',
      hat_cap:path('M8 38Q7 11 30 11Q52 11 50 38Z',c)+path('M18 38H50L61 46Q55 54 18 38Z',c)+star(36,24,6,'white'),
    };
    shape=hats[id]??blank;
  }
  return svg(id,shape);
}
export function relicSvg(id:string) {
  const art:Record<string,string>={
    gold_bar:path('M5 37 36 14 53 19 60 34 26 53 5 48Z','#ffbd25')+path('M5 37 36 14 53 19 24 42Z','#ffe878')+'<path d="M24 42 26 53" />',
    silver_crown:crown.replace('#ffbf24','#9fbad7').replace('#ffec75','#f2ffff'),
    jade_idol:path('M18 8H46L51 38 42 46 48 55H16L22 46 13 38Z','#31d19e')+disc(24,26,5,'#fadb54')+disc(40,26,5,'#fadb54')+'<path d="M25 38H39"/>',
    cyber_core:path('M32 4 56 18V46L32 60 8 46V18Z','#5283e9')+disc(32,32,15,'#34faf4')+disc(32,32,7,'#fff'),
    ruby_chalice:path('M13 9H51L44 30 35 36V47L48 51V56H16V51L29 47V36L20 30Z','#ffce36')+path('M32 13 42 22 32 32 22 22Z','#ff3851'),
    plasma_orb:disc(32,32,23,'#ec59ff')+star(32,32,19,'#fff'),
    void_diamond:path('M6 22 19 9H45L58 22 32 56Z','#855adf')+'<path d="M6 22H58M21 22 32 56 43 22" fill="none"/>',
    quantum_relic:'<ellipse rx="29" ry="9" cx="32" cy="32" transform="rotate(40 32 32)" fill="#66f4ff"/><ellipse rx="29" ry="9" cx="32" cy="32" transform="rotate(-40 32 32)" fill="#ab93ff"/>'+disc(32,32,10,'#ffec6d'),
    mythic_egg:path('M33 6C16 6 0 57 33 57C64 57 49 6 33 6Z','#c66bf7')+star(32,33,14,'#ffd948'),
  };
  return svg(id,art[id]??blank);
}
