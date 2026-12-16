import { getUnlockedPedestalIndices } from '../data/tycoonConfig';
import { getEffectiveCashPerSec } from '../data/lootConfig';
import type { GameStore } from '../state/GameStore';

const DAY = 86_400_000;
export const CACHE_SITES = [
  { name: 'Palm walk', hint: 'Home Plaza · West of the fountain', x: -17, z: 23 },
  { name: 'Clock alley', hint: 'Gold Bank · East of the clock tower', x: -96, z: 6 },
  { name: 'Crane pier', hint: 'Laser Hall · Beneath the crane arm', x: -86, z: -41 },
  { name: 'Crystal spring', hint: 'Deep Vault · Follow the west wall', x: -21, z: -54 },
  { name: 'Market pier', hint: 'Home Plaza · Beyond the egg stands', x: 34, z: 30 },
  { name: 'Mint terrace', hint: 'Gold Bank · South of the lobby', x: -85, z: 35 },
] as const;
export const CREW_SAFE = { name: 'Twin vault', x: -72, z: 23 };
export const DROP = { name: 'Plaza drop', x: -32, z: 20 };
export type Job = 'deposits' | 'caches' | 'escapes';
export type Route = 'crew' | 'cache' | 'builder' | null;
export interface WeeklyState {
  week: number;
  day: number;
  deposits: number;
  caches: number;
  escapes: number;
  opened: number[];
}
export const emptyWeek = (): WeeklyState => ({ week: -1, day: -1, deposits: 0, caches: 0, escapes: 0, opened: [] });
export function readWeek(value: unknown): WeeklyState {
  const result = emptyWeek();
  if (!value || typeof value !== 'object') return result;
  const raw = value as Partial<WeeklyState>;
  for (const k of ['week', 'day', 'deposits', 'caches', 'escapes'] as const) {
    const n = raw[k];
    if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) result[k] = n;
  }
  if (Array.isArray(raw.opened)) result.opened = [...new Set(raw.opened.filter(i => Number.isInteger(i) && !!CACHE_SITES[i]))];
  return result;
}

export function jobs(week: number) {
  return [
    { id: 'deposits', title: 'Vault builder', text: 'Place relics at home. If none fit, donate at the green Plaza drop.', goal: 3 + week % 3, reward: 80 },
    { id: 'caches', title: 'Secret stashes', text: 'Open hidden chests', goal: 2 + week % 2, reward: 60 },
    { id: 'escapes', title: 'Twin vault', text: 'Deliver the ruby to Home Plaza', goal: 1 + (week + 1) % 2, reward: 100 },
  ] as const;
}
export function todaySites(day: number) {
  // Stagger the second site so no consecutive days have a site in common.
  return [day % CACHE_SITES.length, (day + 3) % CACHE_SITES.length];
}

export class HeistBoard {
  route: Route = null;
  carrying = false;
  constructor(private store: GameStore, private report: (message: string) => void, private now = Date.now) {
    this.refresh();
  }
  get unlocked() { return this.store.state.sunKeys.length === 4; }
  get state() { return this.store.state.weekly; }
  get sites() { return todaySites(this.state.day).filter(i => !this.state.opened.includes(i)); }
  // A fully upgraded vault must still be able to finish every weekly board.
  get surplus() {
    const held = this.store.heldLoot;
    if (!this.unlocked || !held || this.carrying) return false;
    const { unlockedPads, plotStage, pedestals } = this.store.state;
    for (const index of getUnlockedPedestalIndices(unlockedPads, plotStage)) {
      const current = pedestals.find(p => p.slotIndex === index);
      if (!current || getEffectiveCashPerSec(current.relicId, current.mutation) < held.effectiveCashPerSec) return false;
    }
    return true;
  }
  donate() {
    if (!this.surplus) return;
    this.store.popHeld();
    this.store.notify();
    this.refresh();
    if (this.state.deposits >= jobs(this.state.week)[0].goal) this.report('Relic donated · Weekly goal already paid');
    else this.deposit();
  }
  get target() {
    if (this.carrying || this.surplus) return DROP;
    if (this.store.heldLoot) return undefined;
    if (this.route === 'crew') return CREW_SAFE;
    if (this.route === 'cache') return CACHE_SITES[this.sites[0]!];
    return undefined;
  }
  refresh() {
    const day = Math.floor(this.now() / DAY);
    const week = Math.floor((day + 3) / 7); // Monday at 00:00 UTC
    const s = this.state;
    if (s.week === week && s.day === day) return false;
    if (s.week !== week) Object.assign(s, emptyWeek(), { week });
    s.day = day;
    s.opened = [];
    return true;
  }
  private progress(id: Job, coins: number, label: string) {
    const s = this.state;
    const tasks = jobs(s.week);
    const job = tasks.find(j => j.id === id)!;
    const completed = s[id] < job.goal && ++s[id] === job.goal;
    if (completed) coins += job.reward;
    if (completed && id === 'deposits' && this.route === 'builder') this.route = null;
    const jackpot = completed && tasks.every(j => s[j.id] >= j.goal);
    if (jackpot) this.store.addDiamonds(10);
    if (coins) this.store.addCoins(coins);
    else this.store.notify();
    this.report((completed ? job.title + ' complete' : label) + (coins ? ' · +' + coins + ' coins' : '') + (jackpot ? ' · +10 diamonds' : ''));
  }
  deposit() {
    if (!this.unlocked) return;
    this.refresh();
    if (this.state.deposits < jobs(this.state.week)[0].goal) this.progress('deposits', 0, 'Weekly deposit recorded');
  }
  openCache(site: number) {
    this.refresh();
    if (!this.unlocked || !this.sites.includes(site)) return false;
    this.state.opened.push(site);
    if (!this.sites.length && this.route === 'cache') this.route = null;
    this.progress('caches', 20, CACHE_SITES[site]!.name);
    return true;
  }
  takeRuby() {
    if (!this.unlocked || this.carrying || this.store.heldLoot) return false;
    this.route = null;
    this.carrying = true;
    return true;
  }
  deliver() {
    if (!this.carrying) return false;
    this.carrying = false;
    this.refresh();
    this.progress('escapes', 35, 'Ruby delivered');
    return true;
  }
  caught() {
    if (!this.carrying) return;
    this.carrying = false;
    this.route = 'crew';
    this.report('Ruby returned to the Twin Vault. Try again!');
  }
}

// The NPC lookout decodes one symbol at a time. Misses preserve earlier matches.
export class TwinLock {
  readonly total = 3;
  round = 0;
  signal: number;

  constructor(private random = Math.random) {
    this.signal = Math.floor(this.random() * 3);
  }

  press(shape: number) {
    if (this.round === this.total) return 'ignored';
    if (shape !== this.signal) return 'miss';
    if (++this.round === this.total) return 'done';
    // Always change the prompt so a double tap cannot clear two locks.
    this.signal = (this.signal + 1 + Math.floor(this.random() * 2)) % 3;
    return 'next';
  }
}
