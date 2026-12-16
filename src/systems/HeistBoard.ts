import { getUnlockedPedestalIndices } from '../data/tycoonConfig';
import { getEffectiveCashPerSec } from '../data/lootConfig';
import type { GameStore } from '../state/GameStore';

const DAY = 86_400_000;
export const CACHE_SITES = [
  { name: 'Palm walk', hint: 'Plaza · Palms in the sunset', x: -17, z: 23 },
  { name: 'Clock alley', hint: 'Bank · Where time casts a shadow', x: -96, z: 6 },
  { name: 'Crane pier', hint: 'Laser Hall · At the giant crane’s feet', x: -86, z: -41 },
  { name: 'Crystal spring', hint: 'Vault · Where crystals meet water', x: -21, z: -54 },
  { name: 'Market pier', hint: 'Plaza · Past the hatchlings', x: 34, z: 30 },
  { name: 'Mint terrace', hint: 'Bank · Beyond the southern pillars', x: -85, z: 35 },
] as const;
// Keep the saved site index stable while varying the hiding spot on each visit.
const ALTERNATE_SPOTS = [
  { x:-10, z:17 }, { x:-101, z:6 }, { x:-86, z:-34 },
  { x:-22, z:-49 }, { x:39, z:31 }, { x:-76, z:34 },
].map((position,i) => ({ ...CACHE_SITES[i]!, ...position }));

export function cacheLocation(index: number, day: number) {
  return (Math.floor(day/3) % 2 ? ALTERNATE_SPOTS : CACHE_SITES)[index];
}
export const CREW_SAFE = { name: 'Twin vault', x: -72, z: 23 };
export const DROP = { name: 'Plaza drop', x: -32, z: 20 };
export type Job = 'deposits' | 'caches' | 'escapes';
export const BOSS_GATE = { name: 'Eclipse Crown', x: -18, z: -61 };
export const SEALS = [
  { name: 'Sun seal', x: -17, z: -40 },
  { name: 'Moon seal', x: -3, y: .61, z: -54 },
  { name: 'Crown seal', x: 10, z: -63 },
];
export const BOSS_SECONDS = 45;
export const ATTACKS = [
  {name:'Run out of the ring', radius:3.5, windup:1.65},
  {name:'Step out of the lane', radius:1.85, windup:1.35},
  {name:'Jump the shockwave', radius:8, windup:1.15},
] as const;
export const SIDE_VAULTS = [
  { name: 'Amber safe', x: -87, z: 31, bonus: 45 },
  { name: 'Ice safe', x: -98, z: 8, bonus: 70 },
];
export const LIFT = { name: 'Rooftop lift', x: -66, z: 15 };
export const ROOFS = [-62, -55, -48].map(x => ({ x, y: 8, z: 20, name: 'Skyline zipline' }));
export const TUNNEL = { name: 'Bank tunnel', x: -87, z: 26 };
export const SHORTCUT = { name: 'Vault chute', x: -10, z: -67 };
const PRIZES = [
  { pet: 'sun_lynx', aura: 'aura_solstice' },
  { pet: 'lunar_owl', aura: 'aura_eclipse' },
];
export type Route = 'crew' | 'cache' | 'builder' | 'boss' | 'bonus' | 'roof' | 'tunnel' | null;
export interface WeeklyState {
  week: number;
  day: number;
  deposits: number;
  caches: number;
  escapes: number;
  bossWins: number;
  rewardClaimed: boolean;
  opened: number[];
}
export const emptyWeek = (): WeeklyState => ({ week: -1, day: -1, deposits: 0, caches: 0, escapes: 0, bossWins: 0, rewardClaimed: false, opened: [] });
export function readWeek(value: unknown): WeeklyState {
  const result = emptyWeek();
  if (!value || typeof value !== 'object') return result;
  const raw = value as Partial<WeeklyState>;
  result.rewardClaimed = raw.rewardClaimed === true;
  for (const k of ['week', 'day', 'deposits', 'caches', 'escapes', 'bossWins'] as const) {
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
  private cargo: 'Ruby' | 'Crown' | null = null;
  private extras = 0;
  private escape: 'roof' | 'tunnel' | null = null;
  private heatClock = 0;
  private pulseClock = 0;
  wanted = 0;
  cooldown = 0;
  mustRetreat = false;
  recovery = 0;
  // Camping beside the safe keeps the patrol engaged until a tag or retreat.
  get alarmPursuit() { return this.wanted > 0 && (this.cooldown > 0 || this.mustRetreat); }
  get alarmWarning() {
    return this.mustRetreat ? 'Alarm · Move 8m from the safe' :
      this.cooldown > 0 ? 'Lose the guards · ' + Math.ceil(this.cooldown) + 's' : null;
  }
  onRoof = false;
  seal = -1;
  seconds = 0;
  pulse: { x: number; y:number; z: number; phase:number; angle:number; remaining: number } | null = null;
  get bossActive() { return this.seal >= 0; }
  get carrying() { return this.cargo !== null; }
  get busy() { return this.carrying || this.bossActive; }
  get item() { return this.cargo; }
  get canEscape() { return this.carrying && !this.escape && !this.onRoof; }
  get tunnel() { return this.cargo === 'Crown' ? SHORTCUT : TUNNEL; }
  get nextSafe() { return this.carrying && !this.escape && !this.onRoof ? SIDE_VAULTS[this.extras] : undefined; }
  get payout() {
    if (!this.cargo) return 0;
    let coins = this.cargo === 'Ruby' ? 35 : this.state.bossWins ? 80 : 200;
    for (let i = 0; i < this.extras; i++) coins += SIDE_VAULTS[i]!.bonus;
    return coins + (this.escape === 'roof' ? 25 : this.escape === 'tunnel' ? -15 : 0);
  }
  get prize() { return PRIZES[this.state.week % PRIZES.length]!; }
  get completed() { return jobs(this.state.week).every(j => this.state[j.id] >= j.goal); }
  claimWeekly() {
    this.refresh();
    if (!this.unlocked || !this.completed || this.state.rewardClaimed) return false;
    const { pet, aura } = this.prize;
    const cosmetics = this.store.state.cosmetics.unlockedIds;
    const duplicate = cosmetics.includes(aura);
    this.state.rewardClaimed = true;
    if (!duplicate) cosmetics.push(aura);
    // Repeat pets are useful for fusion. The duplicate aura converts to diamonds.
    this.store.addPet(pet);
    if (duplicate) this.store.addDiamonds(10);
    this.report(duplicate ? 'Weekly pet · Duplicate aura exchanged for 10 diamonds' : 'Weekly pet and aura added to your bag!');
    return true;
  }
  constructor(private store: GameStore, private report: (message: string, inRun?: boolean) => void, private now = Date.now) {
    this.refresh();
  }
  get unlocked() { return this.store.state.sunKeys.length === 4; }
  get state() { return this.store.state.weekly; }
  get sites() { return todaySites(this.state.day).filter(i => !this.state.opened.includes(i)); }
  get searching() { return this.route === 'cache' && !this.busy && !this.store.heldLoot; }
  get clue() {
    return cacheLocation(this.sites[0]!, this.state.day);
  }
  // A fully upgraded vault must still be able to finish every weekly board.
  get surplus() {
    const held = this.store.heldLoot;
    if (!this.unlocked || !held || this.busy) return false;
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
    if (!this.store.heldLoot) this.coolOff();
    if (this.state.deposits >= jobs(this.state.week)[0].goal) this.report('Relic donated · Weekly goal already paid');
    else this.deposit();
  }
  get target(): { name: string; x: number; z: number; y?: number } | undefined {
    if (this.bossActive) return SEALS[this.seal];
    if (this.onRoof) return ROOFS[ROOFS.length - 1];
    if (this.route === 'bonus' && this.nextSafe) return this.nextSafe;
    if (this.route === 'roof' && this.canEscape) return LIFT;
    if (this.route === 'tunnel' && this.canEscape) return this.tunnel;
    if (this.carrying || this.surplus) return DROP;
    if (this.route === 'boss' && !this.store.heldLoot) return BOSS_GATE;
    if (this.store.heldLoot) return undefined;
    if (this.route === 'crew') return CREW_SAFE;
    if (this.route === 'cache') return this.clue;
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
    this.report((completed ? job.title + ' complete' : label) + (coins ? ' · +' + coins + ' coins' : '') + (jackpot ? ' · +10 diamonds! Claim your weekly pet and aura.' : ''));
  }
  deposit() {
    if (!this.store.heldLoot && !this.busy) this.coolOff();
    if (!this.unlocked) return;
    this.refresh();
    if (this.state.deposits < jobs(this.state.week)[0].goal) this.progress('deposits', 0, 'Weekly deposit recorded');
  }
  openCache(site: number) {
    this.refresh();
    if (!this.unlocked || this.busy || !this.sites.includes(site)) return false;
    this.state.opened.push(site);
    if (!this.sites.length && this.route === 'cache') this.route = null;
    this.progress('caches', 20, CACHE_SITES[site]!.name);
    return true;
  }
  raiseWanted(amount: number) {
    this.wanted = Math.min(5, this.wanted + amount);
    this.heatClock = 0;
  }
  private coolOff() {
    this.wanted = this.heatClock = 0;
  }
  tick(dt: number, player: { x: number; y: number; z: number }, warden?: {x:number; z:number}) {
    this.recovery = Math.max(0,this.recovery-dt);
    if (this.mustRetreat && Math.hypot(player.x-CREW_SAFE.x, player.z-CREW_SAFE.z) >= 8) this.mustRetreat = false;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.onRoof && player.y < 6) {
      this.onRoof = false;
      this.route = null;
      this.report('Missed the jump · Keep running or retry the lift', true);
    }
    this.heatClock += dt;
    if ((this.carrying || this.store.heldLoot) && this.wanted && this.heatClock >= 12) this.raiseWanted(1);
    else if (!this.busy && !this.alarmWarning && !this.store.heldLoot && this.wanted && this.heatClock >= 7) {
      this.wanted--;
      this.heatClock = 0;
    }
    if (!this.bossActive) return;
    this.seconds -= dt;
    this.pulseClock -= dt;
    if (this.pulse && (this.pulse.remaining -= dt) <= 0) {
      const {x,y,z,angle,phase} = this.pulse;
      const dx = player.x-x, dz = player.z-z;
      const radius = ATTACKS[phase]!.radius;
      const hit = phase === 1
        ? Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle)) < radius &&
          Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle)) < 12
        : Math.hypot(dx,dz) < radius && (phase !== 2 || player.y < y+.65);
      this.pulse = null;
      if (hit) this.penalty(6, 'Warden strike');
      else this.recovery = 1.2;
    }
    if (this.seconds <= 0 && this.bossActive) this.caught('Time ran out');
    else if (this.bossActive && this.pulseClock <= 0) {
      const angle = warden ? Math.atan2(player.x-warden.x, player.z-warden.z) : 0;
      const y = Math.abs(player.x)<5 && Math.abs(player.z+54)<5 ? .61 : 0;
      this.pulse = {x:player.x, y, z:player.z, phase:this.seal, angle, remaining:ATTACKS[this.seal]!.windup};
      this.pulseClock = 4.7 - this.seal * .74;
    }
  }
  private penalty(seconds:number, reason:string) {
    this.seconds -= seconds;
    this.recovery = 2;
    this.pulseClock = 2.4;
    if (this.seconds <= 0) this.caught('Time ran out');
    else this.report(reason + ' · −' + seconds + 's · Keep moving!', true);
  }
  contact() {
    if (this.bossActive && !this.pulse && !this.recovery) this.penalty(4, 'Warden tag');
  }
  alarm() {
    this.mustRetreat = true;
    this.cooldown = 7;
    this.raiseWanted(1);
    this.report('Alarm! Run 8m away and evade guards for 7s', true);
  }
  takeRuby() {
    if (!this.unlocked || this.busy || this.alarmWarning || this.store.heldLoot) return false;
    this.route = null;
    this.cargo = 'Ruby';
    this.raiseWanted(2);
    return true;
  }
  startBoss() {
    if (!this.unlocked || this.busy || this.store.heldLoot) return false;
    this.route = 'boss';
    this.seal = 0;
    this.seconds = BOSS_SECONDS;
    this.recovery = 1.6;
    this.pulseClock = 1.5;
    this.raiseWanted(3);
    this.report('Activate 3 seals · Move clear of red rings!', true);
    return true;
  }
  activateSeal(index: number) {
    if (!this.bossActive || index !== this.seal) return false;
    this.raiseWanted(1);
    this.pulse = null;
    this.recovery = 1.65;
    this.pulseClock = 1;
    if (++this.seal === SEALS.length) {
      this.seal = -1;
      this.route = null;
      this.cargo = 'Crown';
      this.report('Crown stolen! Guards incoming · Deliver to Plaza', true);
    } else this.report(SEALS[this.seal]!.name + ' · ' + ATTACKS[this.seal]!.name, true);
    return true;
  }
  stealExtra() {
    if (!this.nextSafe) return false;
    this.extras++;
    this.route = null;
    this.raiseWanted(2);
    this.report(this.payout + ' coins at risk · Open Run options for routes', true);
    return true;
  }
  takeLift() {
    if (!this.canEscape) return false;
    this.route = 'roof';
    this.onRoof = true;
    return true;
  }
  escapeVia(kind: 'roof' | 'tunnel') {
    if (kind === 'roof' ? !this.onRoof : !this.canEscape) return false;
    this.escape = kind;
    this.onRoof = false;
    this.route = null;
    if (kind === 'tunnel') this.coolOff();
    return true;
  }
  private resetRun() {
    this.cargo = null;
    this.extras = 0;
    this.onRoof = false;
    this.escape = null;
    this.seal = -1;
    this.pulse = null;
    this.seconds = 0;
    this.route = null;
    this.coolOff();
  }
  deliver() {
    if (!this.carrying) return false;
    this.refresh();
    const coins = this.payout;
    const crown = this.cargo === 'Crown';
    this.store.state.collection[crown ? 'crowns' : 'rubies']++;
    this.resetRun();
    if (crown) {
      const first = this.state.bossWins++ === 0;
      if (first) this.store.addDiamonds(5);
      this.store.addCoins(coins);
      this.report('Crown delivered · +' + coins + ' coins' + (first ? ' · +5 diamonds' : ''));
    } else this.progress('escapes', coins, 'Ruby delivered');
    return true;
  }
  caught(reason = 'Caught') {
    this.coolOff();
    if (!this.busy) return;
    const ruby = this.cargo === 'Ruby';
    this.resetRun();
    this.route = ruby ? 'crew' : 'boss';
    this.report(reason + (ruby ? ' · Ruby returned to Twin Vault' : ' · Restart at Eclipse Crown'), true);
  }
}

// The preview displays the whole sequence once. Adjacent shapes always differ.
export class TwinLock {
  readonly code: number[] = [];
  round = 0;
  get signal() { return this.code[this.round]; }
  get total() { return this.code.length; }
  constructor(random = Math.random, length = 3) {
    this.code.push(Math.floor(random() * 3));
    while (this.code.length < length) {
      this.code.push((this.code[this.code.length - 1]! + 1 + Math.floor(random() * 2)) % 3);
    }
  }
  press(shape: number) {
    if (this.round === this.total) return 'ignored';
    if (shape !== this.signal) return 'miss';
    return ++this.round === this.total ? 'done' : 'next';
  }
}
