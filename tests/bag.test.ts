import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { ALL_COSMETICS, AURA_COSMETICS } from '../src/data/cosmeticConfig';
import { RELICS } from '../src/data/lootConfig';
import { GameStore } from '../src/state/GameStore';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { BlackMarketSystem } from '../src/systems/BlackMarketSystem';
import { GadgetSystem } from '../src/systems/GadgetSystem';
import { EconomySystem } from '../src/systems/EconomySystem';
import { getPreviousUtcDayKey } from '../src/systems/DailyChestSystem';
import { ModalManager } from '../src/ui/ModalManager';
import { cosmeticSvg, relicSvg } from '../src/ui/art/Inventory';

function setup() {
  const host = document.createElement('div');
  document.body.append(host);
  const bus = new EventBus();
  const store = new GameStore(bus);
  const ads = new AdManager(new CrazyGamesService(bus),{setAdPaused:vi.fn()},{setAdMute:vi.fn()},bus);
  const modals = new ModalManager(host,store,new EconomySystem(store,bus),ads,bus,new GadgetSystem(store,bus),undefined,new BlackMarketSystem(store,bus));
  const actions = {
    onHeists: vi.fn(), onOpenHouse: vi.fn(), onOpenShop: vi.fn(), onOpenShoes: vi.fn(),
    onOpenAuras: vi.fn(), onOpenQuests: vi.fn(), onOpenMarket: vi.fn(), onOpenDaily: vi.fn(),
    onOpenLeaderboard: vi.fn(), onOpenRebirth: vi.fn(), onTriggerEmote: vi.fn(), onToggleMinimap: vi.fn(()=>true),
  };
  return {bus,store,host,modals,actions};
}

describe('bag and item accuracy',()=>{
  beforeEach(()=>{vi.useFakeTimers();});
  afterEach(()=>{document.body.replaceChildren();vi.useRealTimers();});
  it('gives every cosmetic and relic a distinct SVG, including empty slots',()=>{
    const items=[...ALL_COSMETICS.map(cosmeticSvg),...RELICS.map(r=>relicSvg(r.id))];
    const shapes=items.map(markup=>{
      const svg=new DOMParser().parseFromString(markup,'image/svg+xml').documentElement;
      expect(svg.tagName).toBe('svg');
      expect(svg.innerHTML).not.toContain('undefined');
      expect(svg.childElementCount).toBeGreaterThan(1);
      return svg.innerHTML;
    });
    expect(new Set(shapes).size).toBe(items.length);
  });

  it('dispatches all twelve illustrated actions once and opens the right category for all five slots',()=>{
    const {host,modals,actions}=setup();
    const ids=['weekly','house','shop','shoes','auras','quests','market','daily','leaderboard','rebirth','emote','map'];
    for (const [i,action] of Object.values(actions).entries()) {
      modals.openMoreMenuModal(actions);
      const tile=host.querySelector('[data-more-item="'+ids[i]+'"]')!;
      expect(tile.querySelector('.more-card-art svg')).toBeTruthy();
      tile.querySelector('button')!.click();
      expect(action).toHaveBeenCalledTimes(1);
    }
    for (const cat of ['shirt','pants','hat','trail','aura']) {
      modals.openMoreMenuModal(actions);
      expect(host.querySelectorAll('.bag-loadout button')).toHaveLength(5);
      host.querySelector('.bag-loadout [data-item^="'+cat+'_"]')!.closest('button')!.click();
      const items=ALL_COSMETICS.filter(i=>i.category===cat);
      expect(host.querySelectorAll('.item-drawing svg[data-item]')).toHaveLength(items.length);
      for(const item of items) expect(host.querySelector('svg[data-item="'+item.id+'"]')).toBeTruthy();
    }
    modals.dispose();
  });

  it('charges the exact price once, equips each aura and updates wallet and bag',()=>{
    const {host,store,modals,actions}=setup();
    store.addCoins(2000);
    modals.openAuraShopModal();
    const select=(id:string)=>host.querySelector('[data-item="'+id+'"]')!.closest('.modal-card-tile')!.querySelector('button')!;
    for (const aura of [...AURA_COSMETICS,...AURA_COSMETICS]) {
      const before=store.state.coins;
      const owned=store.state.cosmetics.unlockedIds.includes(aura.id);
      if (aura.coinsCost == null && !owned) {
        expect(select(aura.id).disabled).toBe(true);
        expect(select(aura.id).textContent).toBe(aura.island?'Island heist':'Weekly reward');
        continue;
      }
      select(aura.id).click();
      expect(store.state.coins).toBe(before-(owned?0:aura.coinsCost!));
      expect(select(aura.id).disabled).toBe(true);
      expect(store.state.cosmetics.auraId).toBe(aura.id);
      expect(host.querySelectorAll('.shop-wallet b')[1]?.textContent).toBe(String(store.state.coins));
    }
    modals.openMoreMenuModal(actions);
    expect(host.querySelector('.bag-loadout')!.textContent).toContain(AURA_COSMETICS.at(-1)!.name);
    modals.dispose();
  });

  it('gives full time on each boost purchase and prevents buying a trial of an owned cloak',()=>{
    const {store,host,modals} = setup();
    store.addCoins(500);
    const boost=(index:number)=>{
      modals.openShopModal('boosts');
      return host.querySelectorAll<HTMLButtonElement>('.modal-card-tile button')[index]!;
    };
    for (const index of [0,1,0,1]) boost(index).click();
    expect(store.state.coins).toBe(200);
    expect(store.tempBoost.cashBoostRemaining).toBe(360);
    expect(store.tempBoost.vipTrialRemaining).toBe(360);
    store.unlockGadget('cloak');
    expect(boost(1).disabled).toBe(true);
    modals.dispose();
  });

  it('refreshes the market countdown and stock without leaving a timer on close',()=>{
    const {host,modals,store} = setup();
    modals.openBlackMarketModal({});
    const initial = store.state.blackMarket.rotationIndex;
    vi.advanceTimersByTime(2000);
    expect(host.querySelector('.sd-panel-title')?.textContent).toContain('4:58');
    vi.advanceTimersByTime(298000);
    expect(store.state.blackMarket.rotationIndex).toBe(initial+1);
    modals.close();
    vi.advanceTimersByTime(300000);
    expect(store.state.blackMarket.rotationIndex).toBe(initial+1);
    modals.dispose();
  });

  it('incubates market eggs once, rejects stale stock and never charges for owned gear',()=>{
    const {bus,store,modals}=setup();
    const market=new BlackMarketSystem(store,bus);
    store.addDiamonds(50);
    store.addCash(50000);
    store.addCoins(500);
    for (const legendary of [false,true]) {
      const rng=vi.spyOn(Math,'random').mockReturnValue(legendary?0:.9);
      const {rotationIndex,slots}=market.rotateStock();
      rng.mockRestore();
      const egg=slots[0]!;
      const before=store.state[egg.currency];
      const count=store.state.incubators.length;
      expect(market.buySlot(0,{},rotationIndex-1).ok).toBe(false);
      expect(market.buySlot(0,{},rotationIndex).ok).toBe(true);
      expect(market.buySlot(0,{},rotationIndex).ok).toBe(false);
      expect(store.state[egg.currency]).toBe(before-egg.cost);
      expect(store.state.incubators).toHaveLength(count+1);
      expect(store.state.incubators.at(-1)).toMatchObject({tier:legendary?'mythic':'rare',durationMs:(legendary?30:10)*60000});
      const balance=store.state.coins;
      store.unlockCosmetic(slots[1]!.payloadId);
      expect(market.buySlot(1,{},rotationIndex).ok).toBe(false);
      expect(store.state.coins).toBe(balance);
    }
    modals.dispose();
  });

  it('updates a waiting egg to a free claim, then awards a single pet',()=>{
    const {host,store,modals}=setup();
    store.addDiamonds(12);
    store.incubate('rare',Date.now()-599000);
    modals.openPetIndexModal();
    const claim=host.querySelector<HTMLButtonElement>('.modal-fuse-bar button')!;
    expect(claim.textContent).toContain('0:01');
    vi.advanceTimersByTime(1000);
    expect(claim.textContent).toContain('Claim');
    claim.click();
    claim.click();
    expect(store.state.pets).toHaveLength(1);
    expect(store.state.incubators).toHaveLength(0);
    expect(store.state.diamonds).toBe(12);
    modals.dispose();
  });

  it('shows the actual pet variant bonuses and the day 7+ reward',()=>{
    const {host,store,modals}=setup();
    for (const v of ['normal','golden','diamond','rainbow'] as const) store.addPet('blocky_pup',v);
    modals.openPetIndexModal();
    for(const [income,speed] of [[8,4],[16,8],[20,10],[28,14]]) {
      expect(host.textContent).toContain('+'+income+'% Cash/s · +'+speed+'% Speed');
    }
    store.setDailyChestClaimed(getPreviousUtcDayKey(),7);
    modals.openDailyChestModal();
    const today=host.querySelector('.daily-day-card.is-today')!;
    expect(today.textContent).toContain('+5');
    expect(today.textContent).toContain('Diamond pet');
    expect(today.classList.contains('is-claimed')).toBe(false);
    host.querySelector<HTMLButtonElement>('.sd-btn--block')!.click();
    expect(store.state.diamonds).toBe(5);
    expect(store.state.pets.at(-1)?.variant).toBe('diamond');
    modals.dispose();
  });
});
