import type { InputManager, InputSnapshot } from '../core/InputManager';
import { runes, safes } from '../systems/ArenaFight';
import { ISLAND_JOBS } from '../data/islandJobs';
import type { PlayerController } from '../entities/PlayerController';
import { gateSignal, type IslandJobRun } from '../systems/IslandJobRun';

// Dev-only continuous traversal. Drive the real fixed tick, including jump release,
// without warping the avatar, disabling hazards or changing the countdown.
export class JobPilot {
  private results:string[]=[];
  private held=false;
  private waiting=false;
  private previous=-1;
  private memory:number[]=[];
  constructor(private input:InputManager, private touch:boolean, private status?:HTMLOutputElement|null) {}
  get next() {return ISLAND_JOBS[this.results.length];}
  private report(text:string) {
    if (this.status) this.status.textContent=(this.touch?'Touch':'Keyboard')+' '+this.results.join(' | ')+' '+text;
  }
  complete(run:IslandJobRun) {
    this.results.push(run.job.id+' '+run.elapsed.toFixed(1)+'s ('+run.misses+' misses)');
    this.held=this.waiting=false;
    this.previous=-1;
    this.report(this.next?'':'ALL CLEAR');
    return !this.next;
  }

  drive(run:IslandJobRun,player:PlayerController,yaw:number,snap:InputSnapshot) {
    if (!this.next) return;
    const {job,last,standing,action}=run;
    if (this.previous!==last || !run.elapsed) {
      this.waiting=false;
      this.previous=last;
    }
    let idx=last+1;
    if(job.id==='z1') {
      if(last===0) idx=run.targetWeight===7?2:1;
      if(last===1) idx=3;
      if(last===3) idx=run.targetWeight-run.weight===4?4:5;
      if(last===4) idx=6;
    }
    const from=job.tiles[last]!,to=job.tiles[idx];
    if(!to) return;
    const p=player.position;
    const dx=run.positions[idx]!.x-p.x,dz=run.positions[idx]!.z-p.z;
    const sx=dx*Math.cos(yaw)-dz*Math.sin(yaw);
    const ahead=-dx*Math.sin(yaw)-dz*Math.cos(yaw);
    const remaining=ahead-(to.forward-from.forward)+from.depth/2;
    if (player.isGrounded()) this.held=false;

    let use=action==='Lock' || action==='Unlock' || action==='Steal' || (action==='Hack' && (run.power<4 || last>run.checkpoint)) ||
      (action==='Shift' && (from.kind==='seal' || (last===0?!run.moon:run.moon)));
    const timed=to.kind==='gate' && (to.value===0||to.value===3);
    if(timed && standing===last && remaining<1.2 && remaining>.6) this.waiting=true;
    if(this.waiting && gateSignal(to.value,run.elapsed+ahead/6-.15,0)==='open') this.waiting=false;
    let x=0,z=0;
    if (run.bossActive) {
      const fight=run.fight;
      let tx=0,tz=0;
      if(job.id==='hub') {
        tx=fight.floatX;
        tz=fight.floatZ;
      } else if(job.id==='z1') [tx,tz]=safes[fight.target]!;
      else if(job.id==='z3') {
        if(fight.revealing) {
          if(fight.elapsed<.22) this.memory=[];
          if(fight.flash>=0 && this.memory[this.memory.length-1]!==fight.flash) this.memory.push(fight.flash);
        } else {
          const symbol=this.memory[fight.cursor]!;
          [tx,tz]=runes[symbol]!;
          use=action==='Cast' && fight.station===symbol;
        }
      }
      const lateral=tx-run.side;
      const depth=tz+run.forward-from.forward;
      x=Math.abs(lateral)>.22?Math.sign(lateral):0;
      z=Math.abs(depth)>.22?Math.sign(depth):0;
      if (x && z) {x*=Math.SQRT1_2;z*=Math.SQRT1_2;}
      if (job.id==='z2' && fight.crossing<=.32 && fight.crossing>.02 && player.isGrounded()) this.held=true;
    } else if (!this.waiting && !use && (run.elapsed>0 || player.isGrounded())) {
      if (this.touch) {
        const length=Math.max(.7,Math.hypot(sx,ahead));
        x=sx/length;
        z=-ahead/length;
      } else {
        const diagonal=Math.abs(sx)>.28 && Math.abs(sx)>ahead*.22;
        x=diagonal?Math.sign(sx):0;
        z=diagonal?-Math.SQRT1_2:-1;
        x*=Math.SQRT1_2;
      }
      if (remaining<.27 && player.isGrounded() && from.kind!=='spring') this.held=true;
    }
    if (this.touch) {
      this.input.setVirtualStick(x,z);
      this.input.setVirtualJump(this.held);
      this.input.setVirtualInteract(use);
      Object.assign(snap,this.input.poll());
    } else {
      Object.assign(snap,{moveX:x,moveZ:z,jumpPressed:this.held && player.isGrounded(),jumpHeld:this.held,
        interactPressed:use,interactHeld:use});
    }
    if(Math.floor(run.elapsed*60)%12===0) this.report(job.title+' '+last+' / '+(job.tiles.length-1)+' · '+run.misses+' misses · '+run.hint(this.touch));
  }
}
