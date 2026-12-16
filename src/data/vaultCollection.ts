import {allClean, readJobs, type JobRecords} from './islandJobs';
import {COURSES} from './courseConfig';

export const FURNITURE = { sofa:'Mint sofa', fountain:'Crystal fountain', throne:'Eclipse throne' };
export const TROPHIES = { sun:'Sun crest', ruby:'Twin ruby', crown:'Eclipse Crown', runner:'Parkour cup', sail:'Golden sail' };
export interface Collection {
  furniture: keyof typeof FURNITURE;
  trophy: keyof typeof TROPHIES;
  pet: string;
  rubies: number;
  crowns: number;
  records: Record<string, number>;
  jobs: JobRecords;
}

export function readCollection(value?: unknown): Collection {
  const raw = value && typeof value === 'object' ? value as Partial<Collection> : {};
  const count = (n?:number) => n && Number.isSafeInteger(n) && n > 0 ? n : 0;
  const records: Record<string,number> = {};
  for (const course of COURSES) {
    const time = raw.records?.[course.id];
    if (typeof time === 'number' && Number.isFinite(time) && time > 0) records[course.id] = time;
  }
  return {
    furniture: typeof raw.furniture === 'string' && Object.hasOwn(FURNITURE,raw.furniture) ? raw.furniture : 'sofa',
    trophy: typeof raw.trophy === 'string' && Object.hasOwn(TROPHIES,raw.trophy) ? raw.trophy : 'sun',
    pet: typeof raw.pet === 'string' ? raw.pet : '',
    jobs: readJobs(raw.jobs),
    rubies: count(raw.rubies), crowns: count(raw.crowns), records,
  };
}

export function trophies(c: Collection, keys: number) {
  return {sun:keys > 0, ruby:c.rubies > 0, crown:c.crowns > 0, runner:Object.keys(c.records).length > 0, sail:allClean(c.jobs)};
}

// Alternate entrances within a zone share the same access requirements.
const ORDER = ['z1v1','z1v2','z2v1','z2v2','z3v1','z3v2'];
export function courseRank(id:string) {
  const level = Math.max(1,ORDER.indexOf(id)+1);
  return {level, par:[32,23,24,23,29,26][level-1]!, reward:10+level*5};
}

export function recordCourse(c:Collection, id:string, elapsed:number) {
  if (!ORDER.includes(id) || !Number.isFinite(elapsed) || elapsed <= 0) return null;
  const best = c.records[id];
  if (best && best <= elapsed) return null;
  const {par,reward} = courseRank(id);
  const gold = elapsed <= par;
  c.records[id] = elapsed;
  // Both bonuses are lifetime firsts, so respawning the cage cannot farm coins.
  return {gold, coins: (best ? 0 : reward) + (gold && (!best || best > par) ? reward : 0)};
}
