import type { KeyId } from './sunKeys';

export type TileKind = 'dock' | 'step' | 'spring' | 'pearl' | 'scale' | 'beam' | 'gate' | 'relay' |
  'anchor' | 'sun' | 'moon' | 'loot' | 'exit' | 'cache' | 'seal' | 'fragile' | 'arena';
export interface JobTile {
  kind:TileKind;
  side:number;
  forward:number;
  height:number;
  width:number;
  depth:number;
  value:number;
}

export function tile(kind:TileKind, forward:number, side=0, height=0, width=3.6, depth=3.6, value=0):JobTile {
  return {kind,forward,side,height,width,depth,value};
}

export interface IslandJob {
  id:KeyId;
  title:string;
  item:string;
  brief:string;
  accent:number;
  dark:number;
  fee:number;
  par:number;
  entrance:[number,number];
  origin:[number,number];
  yaw:number;
  tiles: JobTile[];
}

const start=()=>tile('dock',0,0,0,5,5);
const east=-Math.PI/2;
export const ISLAND_JOBS:readonly IslandJob[] = [
  {
    id:'hub',title:'Pearl Run',item:'Pearl necklace',
    brief:'Jump from the white lines, collect three pearls and land on the striped springs. Hold forward to clear the long gaps.',
    accent:0x10cbac,dark:0x086956,fee:20,par:52,
    entrance:[-19,61],origin:[-45,81],yaw:east,
    tiles:[start(),tile('pearl',5.7,-1,.25,4,4),tile('spring',11,-1,.25,4,3.4),
      tile('pearl',17.6,-1,.6,4.8,4.3),tile('step',22.8,1,.9,3.8,3.8),
      tile('pearl',28,2,.9,3.7,3.7),tile('spring',33.3,2,.9,3.8,3.4),
      tile('exit',40,2,1,5,5)],
  },
  {
    id:'z1',title:'The Exact Take',item:'Bullion',
    brief:'Match the vault weight. Jump onto one gold pan in each pair, cross the balance beam and steal the bullion.',
    accent:0xffb633,dark:0x874113,fee:30,par:55,
    entrance:[-99,32],origin:[-134,47],yaw:0,
    tiles:[start(),tile('scale',5.6,-2.1,.3,3.25,3.6,1),tile('scale',5.6,2.1,.3,3.25,3.6,3),
      tile('step',11.1,0,.65,4.4,3.7),
      tile('scale',16.3,-2.1,1,3.25,3.6,4),tile('scale',16.3,2.1,1,3.25,3.6,2),
      tile('relay',21.5,0,1.25,4.4,4),tile('beam',27,0,1.25,1.4,5.6),
      tile('loot',33,0,1.65,4,4),tile('exit',38.7,1,1.5,4.6,4.6)],
  },
  {
    id:'z2',title:'Circuit Breaker',item:'Reactor core',
    brief:'Cross the first laser when it turns green. Hack the breaker to cut power for 8 seconds, then grab the core and reach the cache. Hack each gold seal to power down the red gates.',
    accent:0x2fd3ee,dark:0x115e7a,fee:40,par:65,
    entrance:[-68,-47],origin:[-183,-97],yaw:east,
    tiles:[start(),tile('step',5.8,-1,.3),tile('gate',11.9,-1,.3,3.4,5.6),
      tile('relay',18.3,0,.7,4,4),tile('gate',24.6,1,.7,3.1,5.5,1),
      tile('gate',31.4,0,.95,3.1,5.5,2),tile('loot',37.8,-1.6,1.3,3.8,3.8),
      tile('gate',44,-1.6,1.3,3.3,5.6,3),tile('exit',50.4,0,1.6,4.6,4.4)],
  },
  {
    id:'z3',title:'Phantom Archive',item:'Night idol',
    brief:'Use the stone altars to swap sun and moon bridges. Outlines cannot hold you. Lit stones vanish underfoot after 2 seconds. Stealing the idol and activating seals flip the path.',
    accent:0xca86ff,dark:0x67348d,fee:50,par:60,
    entrance:[-14,-66],origin:[-85,-111],yaw:east,
    tiles:[start(),tile('moon',5.8,0,.4,3.2,3.4),tile('moon',10.8,-1.7,.65,3,3),
      tile('anchor',16.15,-1.7,1,4.2,4),tile('sun',21.6,.1,1.3,3,3.2),
      tile('sun',26.7,1.65,1.55,2.9,3),tile('loot',32.1,1.65,1.9,4,4),
      tile('moon',37.7,.15,2.1,2.8,3.05),tile('moon',42.9,-1.25,2.2,2.8,3),
      tile('exit',48.6,-1.25,2.5,4.5,4.5)],
  },
];

// Short-route records predate the guardian encounter. Keep those times and
// paid milestones, but never rank a sprint against a full heist.
export interface JobRecord { time:number; clean:boolean; full?:boolean; classic?:number; }
export type JobRecords = Partial<Record<KeyId,JobRecord>>;

export function readJobs(raw:unknown):JobRecords {
  const out:JobRecords={};
  if (!raw || typeof raw!=='object') return out;
  for (const {id} of ISLAND_JOBS) {
    const best=(raw as JobRecords)[id];
    if (best && Number.isFinite(best.time) && best.time>0)
      out[id]={time:best.time,clean:best.clean===true,full:best.full===true,
        ...(best.classic && Number.isFinite(best.classic) && best.classic>0 ? {classic:best.classic} : {})};
  }
  return out;
}

export function allClean(records:JobRecords) {
  return ISLAND_JOBS.every(j=>records[j.id]?.clean);
}

export function bankJob(records:JobRecords, job:IslandJob, seconds:number, misses:number) {
  if (!Number.isFinite(seconds) || seconds<=0) throw new RangeError('Invalid run time');
  const prev=records[job.id];
  // Sixty fixed steps can sum to slightly more than a second.
  const clean=misses===0 && seconds<=job.par+1e-8;
  const newBest=!prev?.full || seconds<prev.time;
  const alreadyMastered=allClean(records);
  const coins=(!prev ? job.fee : 0)+(clean && !prev?.clean ? job.fee : 0);
  const classic=prev?.full ? prev.classic : prev?.time;
  records[job.id]={time:newBest ? seconds : prev.time,clean:clean || !!prev?.clean,full:true,...(classic?{classic}:{})};
  const sweep=!prev && ISLAND_JOBS.every(j=>records[j.id]);
  const trophy=!alreadyMastered && allClean(records);
  return {coins,diamonds:sweep ? 15 : 0,newBest,clean,seconds,misses,trophy};
}

export type JobResult=ReturnType<typeof bankJob> & {reward?:string};
