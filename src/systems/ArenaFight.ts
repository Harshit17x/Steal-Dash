import { GUARDIANS, PAD_DISTANCE, PAD_RADIUS } from '../data/islandStages';
import type { KeyId } from '../data/sunKeys';

// Arena coordinates match the deck mesh. Positive z points back towards the entrance.
export const safes=[[-2.95,-1.8],[2.95,-1.8],[2.95,1.8],[-2.95,1.8]] as const;
export const runes=[[-3,1.1],[0,-1.65],[3,1.1]] as const;
export const runeNames=['Moon','Star','Sun'];
const corners=['Far left','Far right','Near right','Near left'];
const directions=['Front','Left','Back','Right'];
type Result='hit'|'advance'|'warn'|undefined;
export class ArenaFight {
  active=false;
  round=0;
  remaining=0;
  duration=0;
  sequence:number[]=[];
  cursor=0;
  lane=0;
  private origin=0;
  private assist=false;
  private x=0;
  private z=0;
  constructor(readonly id:KeyId,private random:()=>number) {}
  get cleared(){return this.round===GUARDIANS[this.id].rounds;}
  get elapsed(){return this.duration-this.remaining;}
  get memoryTime(){return this.id==='z3'?this.sequence.length*.8+.55:0;}
  get revealing(){return this.elapsed<this.memoryTime;}
  get flash(){
    const t=this.elapsed-.25;
    return t>=0 && t%.8<.64 ? this.sequence[Math.floor(t/.8)]??-1 : -1;
  }
  get target(){return this.sequence[this.cursor]??-1;}
  get stations(){return this.id==='z1'?safes:runes;}
  get station(){
    return this.stations.findIndex(([x,z])=>Math.hypot(this.x-x,this.z-z)<1.27);
  }
  get action(){
    if (!this.active || this.revealing) return '';
    if (this.id==='z1' && this.station===this.target) return 'Lock';
    if (this.id==='z3' && this.station>=0) return 'Cast';
    return '';
  }
  get floatX(){return this.lane*PAD_DISTANCE+.54*Math.sin(this.elapsed*2.4);}
  get floatZ(){return (this.round%2?1:-1)*1.45*Math.sin(this.elapsed*1.25);}
  get sheltered(){return Math.hypot(this.x-this.floatX,this.z-this.floatZ)<PAD_RADIUS;}
  get heading(){return (this.origin+this.round)%4;}
  get horizontal(){return this.heading%2===1;}
  get sign(){return this.heading<2?1:-1;}
  get beamSpeed(){return 7.6+this.round*.75;}
  get beam(){return this.sign*(5.6-this.remaining*this.beamSpeed);}
  get crossing(){return (this.sign*(this.horizontal?this.x:this.z)+this.remaining*this.beamSpeed-5.6)/this.beamSpeed;}
  get warning(){return this.id==='z2'?this.crossing:this.remaining;}
  private warned=false;
  start(misses:number) {
    this.active=true;
    this.assist=misses>=3;
    this.warned=false;
    this.x=this.z=0;
    this.cursor=0;
    this.sequence=[];
    if (!this.round) this.origin=Math.floor(this.random()*4);
    const extra=(this.round===0?1:0)+(this.assist?1:0);
    switch(this.id) {
      case 'hub':
        this.lane=!this.round?Math.floor(this.random()*3)-1:(this.lane+2+Math.floor(this.random()*2))%3-1;
        this.duration=3.35-this.round*.26+extra;
        break;
      case 'z1': {
        const first=(this.origin+this.round*2)%4;
        this.sequence=[first,(first+(this.round===0?1:this.round===1?3:2))%4];
        this.duration=5.6-this.round*.37+extra;
        break;
      }
      case 'z2':
        this.duration=[3.3,2.72,3.05,2.36][this.round]!+extra;
        break;
      case 'z3': {
        let symbol=Math.floor(this.random()*3);
        for(let i=0;i<2+this.round;i++) {
          this.sequence.push(symbol);
          symbol=(symbol+1+Math.floor(this.random()*2))%3;
        }
        this.duration=this.memoryTime+this.sequence.length*2.35+extra;
        break;
      }
    }
    this.remaining=this.duration;
  }
  reset() {
    if(this.active) this.round=Math.max(0,this.round-1);
    this.active=false;
  }
  tick(dt:number,x:number,z:number,height:number,grounded:boolean,pressed:boolean):Result|string {
    this.x=x;
    this.z=z;
    const action=this.action;
    this.remaining-=dt;
    if (this.id==='z2') {
      if (Math.abs(this.crossing*this.beamSpeed)<.42 && height<.39) return 'Jump over the beam';
      if (this.remaining<=0) return 'hit';
    } else if (this.id==='hub') {
      if (this.remaining<=0) return grounded && this.sheltered?'hit':'Stay inside the life ring';
    } else {
      if (this.remaining<=0) return this.id==='z1'?'Press slammed · Lock both':'Time up · Watch the runes';
      if (grounded && pressed && action) {
        if (this.station!==this.target) return 'Wrong rune · Watch again';
        return ++this.cursor===this.sequence.length?'hit':'advance';
      }
    }
    if (!this.warned && this.warning<=.42) {
      this.warned=true;
      return 'warn';
    }
  }
  hint(touch:boolean){
    const clock=' · '+Math.max(.1,this.remaining).toFixed(1)+'s';
    const use=touch?'Tap ':'F · ';
    switch(this.id) {
      case 'hub': return (this.sheltered?'Follow the ring':'Get inside the ring')+clock;
      case 'z1': return corners[this.target]+' · '+(this.action?use+'Lock':'Safe '+(this.cursor+1)+'/2')+clock;
      case 'z2': return this.crossing<-.06?'Beam clear':directions[this.heading]+' · '+
        (this.crossing<=.42?'Jump now!':'Jump in '+(this.crossing-.42).toFixed(1)+'s');
      case 'z3':
        if (this.revealing) return 'Remember · '+(runeNames[this.flash]??'…');
        return (this.assist?runeNames[this.target]:'Repeat '+(this.cursor+1)+'/'+this.sequence.length)+' · '+use+'Cast'+clock;
    }
  }
}
