import { describe, expect, it, vi } from 'vitest';
import { showBoard, twinPanel } from '../src/ui/HeistPanel';
import { SUN_KEYS } from '../src/data/sunKeys';
import { GameStore } from '../src/state/GameStore';
import { sanitizeSaveData } from '../src/state/SaveManager';
import { CACHE_SITES, cacheLocation, CREW_SAFE, DROP, HeistBoard, jobs, todaySites, TwinLock } from '../src/systems/HeistBoard';

const day = 86_400_000;
const wednesday = Date.UTC(2026, 11, 16);

function unlock(store:GameStore) {
  for (const {id} of SUN_KEYS) store.collectSunKey(id);
}

describe('weekly heists', () => {
  it('keeps the three trackers beside their goals, clears finished routes and still allows ruby replays', () => {
    const store = new GameStore();
    unlock(store);
    const board = new HeistBoard(store, vi.fn(), () => wednesday);
    const panel = document.createElement('div');
    const draw = () => {
      panel.replaceChildren();
      showBoard(panel, board, route => { board.route = route; }, vi.fn());
      return Array.from(panel.querySelectorAll('article button')) as HTMLButtonElement[];
    };
    const buttons = draw();
    expect(buttons.map(b => b.ariaLabel)).toEqual(['Track Vault builder','Track Secret stashes','Track Twin vault']);
    buttons[0]!.click();
    expect(board.route).toBe('builder');
    const stop = draw()[0]!;
    expect(stop.textContent).toBe('Stop');
    stop.click();
    expect(board.route).toBeNull();
    draw()[0]!.click();
    for (let i = 0; i < jobs(board.state.week)[0].goal; i++) board.deposit();
    expect(board.route).toBeNull();
    draw()[0]!.click();
    expect(board.route).toBe('cache');
    for (const site of board.sites) board.openCache(site);
    expect(board.route).toBeNull();
    for (let i = 0; i < jobs(board.state.week)[2].goal; i++) {
      draw()[0]!.click();
      expect(board.target).toBe(CREW_SAFE);
      board.takeRuby();
      expect(draw()).toHaveLength(0);
      expect(panel.textContent).toContain('green Plaza drop');
      board.deliver();
    }
    const replay = draw();
    expect(replay).toHaveLength(1);
    expect(panel.textContent).toContain('10 bonus diamonds earned');
    expect(panel.textContent?.match(/Paid/g)).toHaveLength(3);
    replay[0]!.click();
    expect(board.target).toBe(CREW_SAFE);
  });

  it('gates all payouts, pays each job and jackpot once and preserves the save on reload', () => {
    const store = new GameStore();
    const report = vi.fn();
    const board = new HeistBoard(store,report,()=>wednesday);
    board.deposit();
    expect(board.takeRuby()).toBe(false);
    expect(board.openCache(board.sites[0]!)).toBe(false);
    expect(report).not.toHaveBeenCalled();
    unlock(store);
    const {coins,diamonds} = store.state;
    const [build,secrets,crew] = jobs(board.state.week);
    expect(secrets.goal).toBe(2);
    board.route='crew';
    expect(board.target).toBe(CREW_SAFE);
    expect(board.takeRuby()).toBe(true);
    expect(board.takeRuby()).toBe(false);
    expect(board.target).toBe(DROP);
    board.caught();
    expect(board.deliver()).toBe(false);
    expect(board.target).toBe(CREW_SAFE);
    for (let i=0; i<crew.goal; i++) {
      expect(board.takeRuby()).toBe(true);
      expect(board.deliver()).toBe(true);
      expect(board.deliver()).toBe(false);
    }
    expect(store.state.coins-coins).toBe(crew.goal*35+100);
    board.route='cache';
    const [first,second] = board.sites;
    expect(board.openCache(first!)).toBe(true);
    expect(board.openCache(first!)).toBe(false);
    expect(board.target).toBe(cacheLocation(second!,board.state.day));
    const copy = store.exportSnapshot();
    expect(board.openCache(second!)).toBe(true);
    expect(copy.weekly.opened).toEqual([first]);
    expect(board.target).toBeUndefined();
    expect(store.state.diamonds).toBe(diamonds);
    for(let i=0; i<build.goal+2; i++) board.deposit();
    expect(store.state.diamonds).toBe(diamonds+10);
    expect(store.state.coins-coins).toBe(crew.goal*35+40+240);
    store.applyRebirth();
    const restored = new GameStore(undefined,sanitizeSaveData(JSON.parse(JSON.stringify(store.exportSnapshot()))));
    const next = new HeistBoard(restored,report,()=>wednesday);
    expect(next.sites).toEqual([]);
    expect(next.state.deposits).toBe(build.goal);
    const before = restored.state.coins;
    next.deposit();
    next.takeRuby();
    next.deliver();
    expect(restored.state.coins-before).toBe(35);
    expect(restored.state.diamonds).toBe(diamonds+10+5); // Rebirth pays five separately.
  });

  it('cycles all six locations and resets only daily progress before Monday UTC', () => {
    let now = wednesday;
    const store = new GameStore();
    unlock(store);
    const board = new HeistBoard(store,vi.fn(),()=>now);
    const week = board.state.week;
    const seen = new Set<number>();
    for(let i=0;i<3;i++) {
      const pair = board.sites;
      expect(pair).toHaveLength(2);
      for(const site of pair) {
        seen.add(site);
        expect(board.openCache(site)).toBe(true);
      }
      now+=day;
      board.refresh();
      expect(board.sites.some(site=>pair.includes(site))).toBe(false);
      expect(board.state.caches).toBe(2);
    }
    expect(seen.size).toBe(CACHE_SITES.length);
    now=wednesday+5*day-1;
    board.deposit();
    expect(board.state.week).toBe(week);
    now++;
    board.refresh();
    expect(board.state).toMatchObject({week:week+1,caches:0,escapes:0,deposits:0,opened:[]});
    expect(jobs(week+1)[1].goal).toBe(3);
    expect(todaySites(board.state.day)).toEqual(board.sites);
    expect(sanitizeSaveData({weekly:{opened:[0,1,0,-1,55],deposits:-1}}).weekly).toMatchObject({opened:[0,1],deposits:0});
  });

  it.each(['buttons', 'keyboard'])('memorizes both timed rows and wins once with %s', input => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    const body = document.createElement('div');
    const win = vi.fn();
    const cleanup = twinPanel(body, win);
    const key = (letter: string, repeat = false) => {
      const event = new KeyboardEvent('keydown', {code:'Key'+letter, repeat, cancelable:true});
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    try {
      body.querySelector<HTMLButtonElement>(':scope > button')!.click();
      for (const letter of 'JKL') expect(key(letter)).toBe(false);
      for (const length of [3,5]) {
        const row = Array.from(body.querySelectorAll('.lock-cue svg'), svg => svg.getAttribute('aria-label'));
        expect(row).toHaveLength(length);
        vi.advanceTimersByTime(length === 3 ? 3000 : 4000);
        expect(body.querySelectorAll('.lock-slot')).toHaveLength(length);
        for (const shape of row) {
          const button = body.querySelector<HTMLButtonElement>('button[aria-label^="'+shape+'"]')!;
          expect(key(button.textContent!, true)).toBe(true);
          if (input === 'buttons') button.click();
          else expect(key(button.textContent!)).toBe(true);
        }
        expect(win).toHaveBeenCalledTimes(length === 5 ? 1 : 0);
      }
      body.querySelectorAll('button').forEach(button => button.click());
      expect(win).toHaveBeenCalledOnce();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
    expect(key('A')).toBe(false);
  });

  it('keeps matches after a miss, rejects double taps and finishes on the third match', () => {
    const lock = new TwinLock(() => 0);
    expect(lock.press(0)).toBe('next');
    expect(lock.press(0)).toBe('miss');
    expect(lock.round).toBe(1);
    expect(lock.signal).toBe(1);
    expect(lock.press(1)).toBe('next');
    expect(lock.press(2)).toBe('done');
    expect(lock.press(2)).toBe('ignored');
  });
});
