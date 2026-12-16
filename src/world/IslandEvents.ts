import * as THREE from 'three';
import {Scenery,GOLD,WHITE} from './islands/Scenery';
import type {Interactions} from '../advanced/interact/Interactions';

const activities = [
  {name:'Gold rain', action:'Collect fountain coins', duration:45, reward:20},
  {name:'Bank emergency', action:'Disable red consoles', duration:60, reward:40},
  {name:'Treasure ship', action:'Claim cargo at the pier', duration:55, reward:35},
] as const;

function ship() {
  const art = new Scenery();
  art.box(0x8e4335,0,.15,0,10,2.7,4.3);
  art.box(GOLD,0,1.1,0,10.3,.3,4.5);
  for (const dir of [-1,1]) {
    art.box(0xbc6936,dir*4.5,1.9,0,2.7,1.5,4.3);
    art.box(0xffce55,dir*4.5,2.68,0,2.8,.2,4.4);
  }
  for (let i=-3;i<=3;i++) art.disc(GOLD,i*1.24,.46,-2.19,.33,.14);
  art.drum(0x72322a,0,5,0,.18,9.7);
  art.box(0x713929,0,8.5,0,7.5,.16,.17);
  for (let i=-3;i<=3;i++) art.box(i%2?WHITE:0x09adac,i,6.1,-.26,1,4.6,.14);
  art.box(0xe32954,1.15,9.36,0,2.2,.95,.12);
  art.gem(0,6,-.49,1.25,GOLD,WHITE);
  return art.mesh('Treasure ship');
}

/** All clocks use unpaused exploration time. No real-time deadlines while in a vault. */
export class IslandEvents {
  private cycle = -1;
  private remaining = 0;
  private wait = 18;
  private points:THREE.Mesh[][] = [];
  private boat = ship();
  private cargo:THREE.Mesh;
  private complete = 0;
  private chase = 0;
  private group = new THREE.Group();
  pinned = false;

  constructor(root:THREE.Group,interactions:Interactions,
    private pay:(coins:number,final:boolean)=>void, private alert:()=>void) {
    const coin = new Scenery();
    coin.disc(GOLD,0,0,0,.58,.17);
    for (const side of [-1,1]) coin.box(0xfffaad,0,0,side*.11,.51,.51,.07,0,0,Math.PI/4);
    const token = coin.mesh('rain_coin',false);
    const consoleArt = new Scenery();
    consoleArt.drum(0x73314f,0,.56,0,.59,1.12,8);
    consoleArt.drum(0xff4349,0,1.26,0,.52,.47,8);
    consoleArt.box(WHITE,0,2.26,0,.19,.68,.19);
    consoleArt.box(WHITE,0,1.7,0,.2,.2,.2);
    const terminal = consoleArt.mesh('alarm_console');
    const chest = new Scenery();
    chest.box(0x96451c,0,.66,0,1.84,1.32,1.48);
    for (const x of [-.68,.68]) chest.box(GOLD,x,.66,0,.21,1.41,1.56);
    chest.gem(0,1.92,0,.62,0x06dbe6,WHITE);
    const crate = chest.mesh('cargo');
    this.cargo=crate.clone();
    this.cargo.scale.setScalar(.45);
    this.cargo.visible=false;
    this.group.add(this.cargo);
    const place = (model:THREE.Mesh,x:number,z:number) => {
      const mesh = model.clone();
      mesh.position.set(x,0,z);
      this.group.add(mesh);
      return mesh;
    };
    this.points = [
      Array.from({length:8},(_,i)=>place(token,7.5*Math.sin(i*Math.PI/4),12+7.5*Math.cos(i*Math.PI/4))),
      [place(terminal,-69,17),place(terminal,-83,9),place(terminal,-91,29)],
      [place(crate,4,62),place(crate,-33,26)],
    ];
    this.group.name = 'Island events';
    this.group.add(this.boat);
    this.group.visible = false;
    root.add(this.group);
    this.points.forEach((set,cycle)=>{
      if (!cycle) return;
      set.forEach((mesh,index)=>interactions.register({
        id:'island_'+cycle+'_'+index, position:mesh.position, radius:2.2,maxDy:1.6,holdTime:cycle===1 ? .65 : .42,
        label:cycle===1?'Disable alarm':index?'Deliver cargo':'Take cargo', color:cycle===1?'#ff4654':'#ffbe24',
        canUse:()=>this.active && this.cycle===cycle && mesh.visible,
        onComplete:()=>this.collect(mesh),
      }));
    });
  }

  get active() { return this.remaining>0 && this.group.visible; }
  get security() { return this.active && this.cycle===1 && this.chase>0; }
  caught() {
    if (this.security) {
      this.chase=this.complete=0;
      for (const console of this.points[1]!) console.visible=true;
      return true;
    }
    return false;
  }
  get seconds() { return Math.ceil(this.remaining); }
  get info() { return activities[this.cycle]!; }
  get target() { return this.active && this.pinned ? this.points[this.cycle]!.find(m=>m.visible)?.position : undefined; }
  get objective() {
    if (this.cycle===2) return this.complete ? 'Deliver to Plaza chest' : 'Take cargo · South shore';
    return this.info.action + ' ' + this.complete + '/' + this.points[this.cycle]!.length;
  }
  get progress() { return this.complete/this.points[this.cycle]!.length; }

  private end() {
    this.remaining=0;
    this.wait=55;
    this.cargo.visible=false;
    this.pinned=this.group.visible=false;
  }

  private collect(mesh:THREE.Mesh) {
    if (!this.active || !mesh.visible || !this.points[this.cycle]!.includes(mesh)) return;
    mesh.visible=false;
    this.complete++;
    const done = this.complete===this.points[this.cycle]!.length;
    if (this.cycle===1 && !done) {
      this.chase=6;
      this.alert();
    }
    if (this.cycle===2 && !done) {
      this.cargo.visible=true;
      this.points[2]![1]!.visible=true;
      this.pinned=true;
    }
    const coins = (this.cycle===0?1:0)+(done?this.info.reward:0);
    if (done) this.end();
    if (coins) this.pay(coins,done);
  }

  update(dt:number,player:THREE.Vector3,available:boolean) {
    this.group.visible=available && this.remaining>0;
    if (!available) return;
    this.chase = Math.max(0,this.chase-dt);
    if (!this.remaining) {
      this.wait-=dt;
      if (this.wait>0) return;
      this.cycle=(this.cycle+1)%activities.length;
      this.remaining=this.info.duration;
      this.complete=0;
      this.group.visible=true;
      this.boat.visible=this.cycle===2;
      this.points.forEach((set,i)=>set.forEach((m,j)=>m.visible=i===this.cycle && (i!==2 || j===0)));
    } else this.remaining=Math.max(0,this.remaining-dt);
    if (!this.remaining) { this.end(); return; }
    const time = this.info.duration-this.remaining;
    if (this.cycle===0) {
      this.points[0]!.forEach((m,i)=>{
        if (!m.visible) return;
        m.rotation.y=time*3+i;
        m.position.y=.95+.14*Math.sin(time*4+i)+Math.max(0,9+i*1.8-time*12);
        if (Math.abs(player.y-m.position.y)<1.65 && Math.hypot(player.x-m.position.x,player.z-m.position.z)<1.6) this.collect(m);
      });
    } else if (this.cycle===2) {
      this.boat.position.set(4+Math.max(0,18-time*5),Math.sin(time*2)*.22,70);
      this.boat.rotation.z=Math.sin(time)*.035;
      if (this.cargo.visible) {
        this.cargo.position.set(player.x,player.y+2.42,player.z);
        this.cargo.rotation.y=time;
      }
    }
  }
}
