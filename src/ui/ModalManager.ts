import {courseRank, FURNITURE, TROPHIES, trophies} from '../data/vaultCollection';
import { renderIslandJobs } from './IslandJobsPanel';
import type { IslandJob, JobResult } from '../data/islandJobs';
import {COURSES} from '../data/courseConfig';
import { showBoard, twinPanel } from './HeistPanel';
import type { HeistBoard, Route } from '../systems/HeistBoard';
import type { AudioManager } from '../core/AudioManager';
import { SUN_KEYS, type KeyId } from '../data/sunKeys';
import type { EventBus, HeldLoot } from '../core/EventBus';
import {
  COSMETIC_BY_ID,
  AURA_COSMETICS,
  HAT_COSMETICS,
  PANTS_COSMETICS,
  SHIRT_COSMETICS,
  TRAIL_COSMETICS,
  type CosmeticCategory,
} from '../data/cosmeticConfig';
import { GADGETS } from '../data/gadgetConfig';
import {
  isLegendaryOrHigher,
  MUTATIONS,
  RARITY_COLORS,
  RELICS,
  type MutationType,
  type Rarity,
} from '../data/lootConfig';
import {
  EGG_TIERS,
  VARIANT_MULTIPLIER,
  MAX_EQUIPPED_PETS,
  PETS,
  PET_BY_ID,
  rollPetFromEgg,
  rollPetVariant,
  type EggTierId,
  type PetVariant, type PetConfig,
} from '../data/petConfig';
import { getNextRebirthCost, getRebirthMultiplier } from '../data/tycoonConfig';
import {
  floorComplete,
  floorDef,
  houseBonuses,
  isFloorUnlocked,
  MAX_TIER,
  MILESTONE_EVERY,
  MILESTONE_INCOME,
  NAMED_FLOORS,
  roomTierCost,
  roomTierEffect,
  TIER_NAMES,
  tierOf,
  topFloor,
  vaultLevel,
  type HouseTiers,
  type RoomEffectKind,
} from '../data/baseTierConfig';
import {
  getDisplayedSpeed,
  getRealSpeedMultiplier,
  getSpeedUpgradeCost,
  MAX_SPEED_LEVEL,
  MAX_DASH_CHARGES,
  getDashChargeCost,
} from '../data/speedConfig';
import type { LeaderboardEntry } from '../entities/LobbyBotManager';
import type { AdManager } from '../sdk/AdManager';
import type { GameStore } from '../state/GameStore';
import {
  claimDailyChest,
  DAILY_REWARD_SCHEDULE, dailyDiamonds,
  getDailyChestStatus,
} from '../systems/DailyChestSystem';
import type { EconomySystem } from '../systems/EconomySystem';
import type { GadgetSystem } from '../systems/GadgetSystem';
import type { QuestSystem } from '../systems/QuestSystem';
import type { BlackMarketSystem } from '../systems/BlackMarketSystem';
import { formatCountdownMmSs, BLACK_MARKET_REROLL_COINS } from '../systems/BlackMarketSystem';
import { formatCash } from './HudController';
import { rarityGem } from './art';
import { createIcon, iconHtml, type IconName } from './icons';
import { cosmeticSvg, relicSvg } from './art/Inventory';
import { eggPortrait, petPortrait } from './art/Companions';
import { buildLeaderboardElement } from './Leaderboard';

export type ShopTab = 'gadgets' | 'boosts' | 'cosmetics';

function readSafeStorageFlag(key: string, defaultVal = true): boolean {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage.getItem(key) !== '0';
    }
  } catch {
    /* ignore */
  }
  return defaultVal;
}

function writeSafeStorageFlag(key: string, enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, enabled ? '1' : '0');
    }
  } catch {
    /* ignore */
  }
}

export interface SettingsExtraHandlers {
  isGuideEnabled?: () => boolean;
  onToggleGuide?: () => boolean;
  isHapticsEnabled?: () => boolean;
  onToggleHaptics?: () => boolean;
  onChangeCameraSensitivity?: (value: number) => void;
  onToggleInvertX?: () => void;
  onToggleInvertY?: () => void;
}

/** No-ads launch: boost prices in coins and the incubator skip in diamonds. */
export const BOOST_COIN_COST = { cash: 60, vip: 90 } as const;
export const INCUBATOR_SKIP_DIAMONDS = 3;

export interface HouseShopOptions {
  house?: HouseTiers;
  getHouse?: () => HouseTiers;
  onBuyRoom: (floor: number, room: number) => boolean | { ok: boolean } | Promise<boolean | { ok: boolean }>;
  initialFloor?: number;
  focusRoom?: number;
  onCelebrateFloor?: (floor: number) => void;
}

/** Trigger the AG-2 1.5 s camera pull-back + confetti burst when a house floor completes. */
export function triggerHouseFloorCelebration(opts: {
  confetti?: { burst: (x: number, y: number, z: number, count?: number, power?: number) => void };
  cameraPullBack?: (durationSec?: number, extraDistance?: number) => void;
  origin?: { x: number; y: number; z: number };
}): void {
  opts.cameraPullBack?.(1.5, 5.5);
  const p = opts.origin ?? { x: 0, y: 1.5, z: 0 };
  opts.confetti?.burst(p.x, p.y, p.z, 85, 1.15);
}

export interface MoreMenuActions {
  onIslandJobs?: () => void;
  onHeists?: () => void;
  onOpenShop: () => void;
  onOpenHouse?: () => void;
  onOpenShoes: () => void;
  onOpenAuras?: () => void;
  onOpenQuests: () => void;
  onOpenMarket: () => void;
  onOpenDaily: () => void;
  onOpenLeaderboard: () => void;
  onOpenRebirth: () => void;
  onTriggerEmote?: () => void;
  onToggleMinimap?: () => boolean;
  questClaimableCount?: number;
  marketLabel?: string;
}

interface PanelOptions {
  title: string;
  icon: IconName;
  headerBg: string;
  /** Header illustration (defaults per modal id via HEADER_ART). */
  art?: IconName;
  onClose?: () => void;
}

/** Header illustration per modal id (src/ui/art). */
const HEADER_ART: Record<string, IconName> = {
  shop: 'ill-vault-shop',
  pet_index: 'ill-pets',
  quests: 'ill-quests',
  collection: 'ill-quests',
  daily_chest: 'ill-daily-chest',
  leaderboard: 'ill-leaderboard',
  black_market: 'ill-black-market',
  rebirth: 'ill-rebirth',
  offline_earnings: 'art-cash',
  save_loot: 'ill-inventory',
  aura_shop: 'ill-aura-shop',
  shoe_shop: 'ill-shoe-shop',
  house_shop: 'ill-vault-house',
  settings: 'ill-settings',
  more_menu: 'ill-inventory',
};

const GADGET_ART: Record<string, IconName> = {
  dash: 'art-dash',
  decoy: 'art-decoy',
  grapple: 'art-grapple',
  cloak: 'art-ghost',
};

// Match PetFollower's variant scaling. Additional abilities keep their base strength.
function petStats(pet: PetConfig, variant: PetVariant = 'normal') {
  const pct = (value:number) => Math.round(value*VARIANT_MULTIPLIER[variant]*1000)/10;
  const extra = pet.jumpBonus ? ' · +'+Math.round(pet.jumpBonus*100)+'% jump outside vaults' :
    (pet.carryBonus || pet.magnetBonus || pet.relicRadar || pet.wardenStealth) ? ' · '+pet.perkLabel : '';
  return '+'+pct(pet.incomeBonus)+'% Cash/s · +'+pct(pet.speedBonus)+'% Speed'+extra;
}

function itemArt(svg: string) {
  const tile = document.createElement('span');
  tile.className = 'modal-tile-art item-drawing';
  tile.innerHTML = svg;
  return tile;
}

/** Fill a purchase button: cyan + cash icon when affordable, muted + lock otherwise. */
function setPriceButton(btn: HTMLButtonElement, label: string, affordable: boolean, extraClass = 'sd-btn--sm sd-btn--wide'): void {
  btn.className = `sd-btn ${affordable ? 'sd-btn--afford' : 'sd-btn--muted'} ${extraClass}`.trim();
  btn.replaceChildren(
    createIcon(affordable ? 'art-cash' : 'art-lock', 'sd-price-icon'),
    document.createTextNode(label)
  );
}

/** Small art tile shown in the top-right of a shop card. */
function tileArt(name: IconName, tint?: string): HTMLSpanElement {
  const wrap = document.createElement('span');
  wrap.className = 'modal-tile-art';
  const svg = createIcon(name);
  if (tint) wrap.style.color = tint;
  wrap.appendChild(svg);
  return wrap;
}

/** Rarity pill with its gem. */
function rarityPillHtml(rarity: Rarity, label: string, bg: string): string {
  return `<span class="modal-tile-rarity" style="background: ${bg}">${iconHtml(rarityGem(rarity))}${label}</span>`;
}

export class ModalManager {
  private backdrop: HTMLDivElement;
  private activeModalId: string | null = null;
  private activeCloseHandler: (() => void) | null = null;
  private activeTimers: number[] = [];
  private panelClock?: number;
  private releaseWallet?: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;

  constructor(
    private root: HTMLElement,
    private store: GameStore,
    private economy: EconomySystem,
    private adManager: AdManager,
    private bus: EventBus,
    private gadgetSystem?: GadgetSystem,
    private questSystem?: QuestSystem,
    private blackMarket?: BlackMarketSystem,
    private audio?: AudioManager
  ) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop hidden';
    this.backdrop.addEventListener('click', event => {
      if (event.target === this.backdrop) this.close();
    });
    this.root.appendChild(this.backdrop);

    this.boundKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && this.isOpen()) {
        e.preventDefault();
        this.close();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.boundKeyDown);
    }
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.boundKeyDown);
    }
    this.close();
  }

  isOpen(): boolean {
    return this.activeModalId !== null;
  }

  close(): void {
    if (!this.activeModalId) return;
    this.clearTimers();
    this.releaseWallet?.();
    this.releaseWallet = undefined;
    const closedId = this.activeModalId;
    const onClose = this.activeCloseHandler;
    this.activeModalId = null;
    this.activeCloseHandler = null;
    this.backdrop.classList.add('hidden');
    this.backdrop.innerHTML = '';
    onClose?.();
    this.bus.emit('MODAL_CLOSED', { modalId: closedId });
  }

  private clearTimers(): void {
    window.clearInterval(this.panelClock);
    this.panelClock = undefined;
    for (const id of this.activeTimers) {
      clearTimeout(id);
    }
    this.activeTimers = [];
  }

  private triggerButtonBounce(btn: HTMLButtonElement): void {
    btn.classList.remove('is-bouncing');
    void btn.offsetWidth;
    btn.classList.add('is-bouncing');
  }

  private triggerInsufficientShake(btn: HTMLButtonElement, missingText: string): void {
    const prevNodes = Array.from(btn.childNodes);
    btn.classList.remove('sd-btn--error-shake');
    void btn.offsetWidth;
    btn.classList.add('sd-btn--error-shake');
    btn.textContent = missingText;
    this.audio?.playErrorBuzz();
    const timer = window.setTimeout(() => {
      btn.classList.remove('sd-btn--error-shake');
      btn.replaceChildren(...prevNodes);
    }, 1100);
    this.activeTimers.push(timer);
  }

  private triggerPurchaseFeedback(btn: HTMLButtonElement, label: string, color = '#3ddc5f'): void {
    this.triggerButtonBounce(btn);
    this.audio?.playPadBuy();
    this.bus.emit('PARTICLE_BURST', {
      color: Number.parseInt(color.replace('#', ''), 16) || 0x3ddc5f,
      count: 14,
      position: { x: 0, y: 1.5, z: 33 },
    });
    this.bus.emit('FLOATING_TEXT_REQUEST', {
      text: label,
      color,
      position: { x: 0, y: 2.0, z: 33 },
      scale: 1.15,
    });
  }

  private shopWallet(panel: HTMLElement): HTMLElement {
    const row = document.createElement('div');
    row.className = 'shop-wallet';
    row.innerHTML = ['art-cash', 'art-coin', 'art-gem']
      .map(icon => '<span>' + iconHtml(icon as IconName) + '<b></b></span>').join('');
    const amounts = row.querySelectorAll('b');
    this.releaseWallet = this.store.subscribe(({ state }) => {
      const values = [formatCash(state.cash), String(state.coins), String(state.diamonds)];
      amounts.forEach((label, index) => {
        if (label.textContent === values[index]) return;
        label.textContent = values[index]!;
        label.setAttribute('aria-label', values[index] + ' ' + ['cash', 'coins', 'diamonds'][index]);
      });
      const goal = panel.querySelector<HTMLElement>('[data-speed-price]');
      if (goal) {
        const missing = Number(goal.dataset.speedPrice) - state.cash;
        goal.textContent = missing > 0 ? 'Save ' + formatCash(missing) + ' more' : 'Ready to upgrade';
      }
    });
    return row;
  }

  private openPanel(
    modalId: string,
    opts: PanelOptions,
    render: (body: HTMLDivElement, footer: HTMLDivElement) => void
  ): void {
    const wasOpen = this.isOpen();
    if (wasOpen) this.activeCloseHandler?.();
    this.clearTimers();
    this.releaseWallet?.();
    this.releaseWallet = undefined;
    this.activeModalId = modalId;
    this.activeCloseHandler = opts.onClose ?? null;
    this.backdrop.innerHTML = '';

    const panel = document.createElement('div');
    panel.className = `sd-panel modal-panel modal-panel--${modalId.replace(/_/g, '-')} sd-pop-in`;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', opts.title);

    const header = document.createElement('div');
    header.className = 'sd-panel-header';
    header.style.setProperty('--panel-header-bg', opts.headerBg);

    const title = document.createElement('h2');
    title.className = 'sd-panel-title';
    title.append(createIcon(opts.icon), document.createTextNode(opts.title));

    const art = opts.art ?? HEADER_ART[modalId] ?? (modalId.startsWith('egg_') ? 'ill-pets' : undefined);
    if (art) {
      header.classList.add('has-art');
      header.appendChild(createIcon(art, 'sd-panel-art'));
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sd-close-btn';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.appendChild(createIcon('close'));
    closeBtn.addEventListener('click', () => this.close());


    header.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'sd-panel-body';

    const footer = document.createElement('div');
    footer.className = 'sd-panel-footer hidden';

    render(body, footer);
    const help: Record<string, string> = {
      shop: 'Spend vault cash on gadgets for your next run, or change your look.',
      quests: 'Complete heists and claim the rewards here.',
      leaderboard: 'Compare your income per second with the seven island rivals.',
      more_menu: 'Steal a relic and bring it home to earn cash every second. Use your earnings to upgrade your vault.',
      house_shop: 'Build rooms to grow your vault and earn more from every relic.',
      shoe_shop: 'Upgrade your running speed to outrun guards on the way home.',
    };
    if (help[modalId]) {
      const intro = document.createElement('p');
      intro.className = 'feature-intro';
      intro.textContent = help[modalId]!;
      body.prepend(intro);
    }
    if (footer.children.length > 0) {
      footer.classList.remove('hidden');
    }

    panel.append(header, body, footer);
    if (modalId.startsWith('egg_') || ['shop', 'shoe_shop', 'aura_shop', 'black_market'].includes(modalId)) {
      header.after(this.shopWallet(panel));
    }
    this.backdrop.appendChild(panel);
    this.backdrop.classList.remove('hidden');

    if (!wasOpen) {
      this.bus.emit('MODAL_OPENED', { modalId });
    }
  }

  openHeists(board: HeistBoard, track: (route:Route)=>void, journal:()=>void): void {
    this.openPanel('weekly', {title:'Heist board',icon:'art-gem',headerBg:'#009387'}, (body)=>{
      showBoard(body, board, route=>{this.close(); track(route);},journal);
      const day = board.state.day;
      this.panelClock = window.setInterval(()=>{
        board.refresh();
        if (board.state.day !== day) this.openHeists(board,track,journal);
      },1000);
    });
  }

  openTwinVault(win:()=>void, fail:()=>void): void {
    let cleanup: (()=>void) | undefined;
    this.openPanel('twin', {title:'Twin Vault',icon:'art-ruby',headerBg:'#a546d7',onClose:()=>cleanup?.()}, body=>{
      cleanup=twinPanel(body, ()=>{this.close();win();}, ()=>{this.close();fail();});
    });
  }

  openHunt(tracked: KeyId | null, onTrack: (id: KeyId | null) => void): void {
    const found = this.store.state.sunKeys;
    this.openPanel('sun_keys', { title: 'The Sun Keys', icon: 'sun-key', headerBg: '#087f91' }, (body) => {
      const intro = document.createElement('p');
      intro.className = 'hunt-copy';
      intro.textContent = found.length === SUN_KEYS.length
        ? 'Fountain restored! Find your Golden Cyber Falcon in Pets. Open the Heist board for weekly prizes and the Warden challenge.'
        : 'The fountain lost its golden halo. Find one key on each island. Your first key earns a Blocky Pup. Keys two and three each earn 3 diamonds. Collect all four for a Golden Cyber Falcon.';
      body.append(intro);
      for (const key of SUN_KEYS) {
        const taken = found.includes(key.id);
        const row = document.createElement('div');
        row.className = 'hunt-route';
        const info = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = key.name;
        const clue = document.createElement('span');
        clue.textContent = key.hint;
        info.append(title, clue);
        const btn = document.createElement('button');
        btn.className = 'sd-btn sd-btn--sm ' + (taken ? 'sd-btn--cash' : 'sd-btn--primary');
        btn.textContent = taken ? 'Found' : tracked === key.id ? 'Unpin' : 'Track';
        btn.disabled = taken;
        btn.onclick = () => { this.close(); onTrack(tracked === key.id ? null : key.id); };
        row.append(createIcon(taken ? 'check' : 'art-locate'), info, btn);
        body.append(row);
      }
      const legend = document.createElement('p');
      legend.className = 'laser-legend';
      legend.innerHTML = '<b>Lasers</b> <span>Safe</span><span>Charging</span><span>Live</span>';
      body.append(legend);
    });
  }

  openShopModal(initialTab: ShopTab = 'gadgets', category:CosmeticCategory='shirt'): void {
    let activeTab: ShopTab = initialTab;
    this.openPanel(
      'shop',
      { title: 'Vault Shop', icon: 'shop', headerBg: 'var(--c-primary)' },
      (body) => {
        const tabs = document.createElement('div');
        tabs.className = 'modal-tabs';

        const tabDefs: Array<{ id: ShopTab; label: string; icon: IconName }> = [
          { id: 'gadgets', label: 'Gadgets', icon: 'bolt' },
          { id: 'boosts', label: 'Boosts', icon: 'star' },
          { id: 'cosmetics', label: 'Cosmetics', icon: 'palette' },
        ];

        const content = document.createElement('div');

        const renderTab = () => {
          tabs.querySelectorAll('.modal-tab').forEach((btn) => {
            const selected = btn.getAttribute('data-tab') === activeTab;
            btn.classList.toggle('is-active', selected);
            btn.setAttribute('aria-pressed', String(selected));
          });
          content.innerHTML = '';

          if (activeTab === 'gadgets') {
            const grid = document.createElement('div');
            grid.className = 'modal-grid';
            for (const gadget of GADGETS) {
              const unlocked = this.store.state.unlockedGadgets.includes(gadget.id);
              const equipped = this.store.state.equippedGadget === gadget.id;
              const trial = this.store.tempBoost.vipTrialRemaining;
              const affordable = this.store.state.cash >= gadget.cost;

              const tile = document.createElement('div');
              tile.className = `modal-card-tile has-art ${equipped ? 'is-equipped' : ''}`;
              tile.style.borderColor = gadget.badgeColor;
              tile.appendChild(tileArt(GADGET_ART[gadget.id] ?? 'art-dash'));

              const top = document.createElement('div');
              const badge = document.createElement('span');
              badge.className = 'modal-tile-rarity';
              badge.style.background = gadget.badgeColor;
              badge.textContent = `${gadget.cooldown}s recharge`;

              const title = document.createElement('div');
              title.className = 'modal-tile-title';
              title.textContent = gadget.name;

              const meta = document.createElement('div');
              meta.className = 'modal-tile-meta';
              meta.textContent = gadget.description + (trial <= 0 ? '' :
                this.store.tempBoost.vipTrialGadget === gadget.id ? ' Trial active for '+Math.ceil(trial)+'s.' : ' Equips after the trial.');
              top.append(badge, title, meta);

              const btn = document.createElement('button');
              btn.type = 'button';
              if (equipped) {
                btn.className = 'sd-btn sd-btn--muted sd-btn--sm sd-btn--wide';
                btn.append(createIcon('check'), document.createTextNode(trial > 0 && this.store.tempBoost.vipTrialGadget !== gadget.id ? 'After trial' : 'Equipped'));
                btn.disabled = true;
              } else if (unlocked) {
                btn.className = 'sd-btn sd-btn--primary sd-btn--sm sd-btn--wide';
                btn.textContent = 'Equip';
                btn.onclick = () => {
                  this.store.equipGadget(gadget.id);
                  this.bus.emit('SAVE_REQUESTED', { immediate:true });
                  renderTab();
                };
              } else {
                setPriceButton(btn, formatCash(gadget.cost), affordable);
                btn.onclick = () => {
                  if (!this.store.spendCash(gadget.cost)) {
                    this.triggerInsufficientShake(
                      btn,
                      `Need ${formatCash(Math.max(1, gadget.cost - this.store.state.cash))}!`
                    );
                    return;
                  }
                  this.store.unlockGadget(gadget.id);
                  this.triggerPurchaseFeedback(btn, `BOUGHT ${gadget.name.toUpperCase()}!`, gadget.badgeColor);
                  this.bus.emit('SAVE_REQUESTED', { immediate: true });
                  renderTab();
                };
              }

              tile.append(top, btn);
              grid.appendChild(tile);
            }
            content.appendChild(grid);
          } else if (activeTab === 'boosts') {
            const grid = document.createElement('div');
            grid.className = 'modal-grid';

            const cashBoostCard = document.createElement('div');
            cashBoostCard.className = 'modal-card-tile has-art';
            cashBoostCard.style.borderColor = 'var(--c-gold)';
            cashBoostCard.innerHTML = `
              <div>
                <span class="modal-tile-rarity" style="background: var(--c-gold)">3 MIN BOOST</span>
                <div class="modal-tile-title">2× Cash Multiplier</div>
                <div class="modal-tile-meta">Add 3 minutes of double pedestal income this session.</div>
              </div>
            `;
            cashBoostCard.prepend(tileArt('art-cps'));
            const cashBoostBtn = document.createElement('button');
            cashBoostBtn.type = 'button';
            cashBoostBtn.className = 'sd-btn sd-btn--gold sd-btn--sm sd-btn--wide';
            const ads = this.adManager.adsEnabled;
            cashBoostBtn.append(createIcon(ads ? 'bolt' : 'coin'), document.createTextNode(ads ? 'Watch Ad (2× Cash)' : `Buy · ${BOOST_COIN_COST.cash} Coins`));
            cashBoostBtn.onclick = async () => {
              const ok = ads ? await this.adManager.showRewarded('shop_2x_cash') : this.store.spendCoins(BOOST_COIN_COST.cash);
              if (!ok && !ads) this.triggerInsufficientShake(cashBoostBtn, `Need ${BOOST_COIN_COST.cash - this.store.state.coins} more coins!`);
              if (ok) {
                this.economy.activate2xCashBoost(180);
                this.bus.emit('SAVE_REQUESTED',{immediate:true});
                this.close();
              }
            };
            cashBoostCard.appendChild(cashBoostBtn);

            const vipCard = document.createElement('div');
            vipCard.className = 'modal-card-tile has-art';
            vipCard.style.borderColor = 'var(--c-purple)';
            vipCard.innerHTML = `
              <div>
                <span class="modal-tile-rarity" style="background: var(--c-purple)">VIP TRIAL</span>
                <div class="modal-tile-title">Ghost Cloak Trial</div>
                <div class="modal-tile-meta">Borrow the cloak for 3 minutes. Activate it for 4.5 seconds of invisibility per use.</div>
              </div>
            `;
            vipCard.prepend(tileArt('art-ghost'));
            const vipBtn = document.createElement('button');
            vipBtn.type = 'button';
            vipBtn.className = 'sd-btn sd-btn--purple sd-btn--sm sd-btn--wide';
            vipBtn.append(createIcon(ads ? 'crown' : 'coin'), document.createTextNode(ads ? 'Watch Ad (VIP Cloak)' : `Buy · ${BOOST_COIN_COST.vip} Coins`));
            const cloakOwned = this.store.state.unlockedGadgets.includes('cloak');
            if (cloakOwned || !this.gadgetSystem) {
              vipBtn.disabled = true;
              vipBtn.textContent = cloakOwned ? 'Cloak already owned' : 'Unavailable';
            }
            vipBtn.onclick = async () => {
              const ok = ads ? await this.adManager.showRewarded('shop_vip_trial') : this.store.spendCoins(BOOST_COIN_COST.vip);
              if (!ok && !ads) this.triggerInsufficientShake(vipBtn, `Need ${BOOST_COIN_COST.vip - this.store.state.coins} more coins!`);
              if (ok) {
                this.gadgetSystem?.activateVipTrial('cloak', 180);
                this.bus.emit('SAVE_REQUESTED',{immediate:true});
                this.close();
              }
            };
            vipCard.appendChild(vipBtn);

            grid.append(cashBoostCard, vipCard);
            content.appendChild(grid);
          } else {
            let cosFilter: CosmeticCategory = category;
            const catRow = document.createElement('div');
            catRow.className = 'modal-tabs';
            catRow.style.gridTemplateColumns = 'repeat(4, 1fr)';

            const catDefs: Array<{ id: CosmeticCategory; label: string }> = [
              { id: 'shirt', label: 'Shirts' },
              { id: 'pants', label: 'Pants' },
              { id: 'hat', label: 'Hats' },
              { id: 'trail', label: 'Trails' },
            ];
            const cosGrid = document.createElement('div');
            cosGrid.className = 'modal-grid';

            const renderCosmetics = () => {
              catRow.querySelectorAll('.modal-tab').forEach((btn) => {
                btn.classList.toggle('is-active', btn.getAttribute('data-cat') === cosFilter);
              });
              cosGrid.innerHTML = '';
              const cosState = this.store.state.cosmetics;
              const items =
                cosFilter === 'shirt'
                  ? SHIRT_COSMETICS
                  : cosFilter === 'pants'
                    ? PANTS_COSMETICS
                    : cosFilter === 'hat'
                      ? HAT_COSMETICS
                      : TRAIL_COSMETICS;

              for (const item of items) {
                const unlocked = cosState.unlockedIds.includes(item.id);
                const equipped =
                  (item.category === 'shirt' && cosState.shirtId === item.id) ||
                  (item.category === 'pants' && cosState.pantsId === item.id) ||
                  (item.category === 'hat' && cosState.hatId === item.id) ||
                  (item.category === 'trail' && cosState.trailId === item.id);
                const affordable = this.store.state.cash >= item.cost;

                const tile = document.createElement('div');
                const isLegendGlow = item.id === 'trail_rainbow' || item.id === 'hat_crown';
                tile.className = `modal-card-tile has-art ${equipped ? 'is-equipped' : ''}${isLegendGlow ? ' is-legendary' : ''}`;
                tile.style.borderColor = item.cssColor ?? 'var(--panel-stroke)';
                tile.appendChild(itemArt(cosmeticSvg(item)));

                if (equipped) {
                  const badge = document.createElement('span');
                  badge.className = 'modal-tile-badge';
                  badge.appendChild(createIcon('art-check'));
                  tile.appendChild(badge);
                }

                const top = document.createElement('div');
                const swatch = document.createElement('span');
                swatch.className = 'modal-tile-rarity';
                swatch.style.background = item.cssColor ?? 'var(--c-muted)';
                swatch.textContent = item.category.toUpperCase();

                const title = document.createElement('div');
                title.className = 'modal-tile-title';
                title.textContent = item.name;

                const meta = document.createElement('div');
                meta.className = 'modal-tile-meta';
                meta.textContent = item.description;
                top.append(swatch, title, meta);

                const btn = document.createElement('button');
                btn.type = 'button';
                if (equipped) {
                  btn.className = 'sd-btn sd-btn--muted sd-btn--sm sd-btn--wide';
                  btn.append(createIcon('check'), document.createTextNode('Equipped'));
                  btn.disabled = true;
                } else if (unlocked) {
                  btn.className = 'sd-btn sd-btn--primary sd-btn--sm sd-btn--wide';
                  btn.textContent = 'Equip';
                  btn.onclick = () => {
                    this.store.equipCosmetic(item.id);
                    this.bus.emit('SAVE_REQUESTED', { immediate: true });
                    renderCosmetics();
                  };
                } else {
                  setPriceButton(btn, formatCash(item.cost), affordable);
                  btn.onclick = () => {
                    if (!this.store.spendCash(item.cost)) {
                      this.triggerInsufficientShake(
                        btn,
                        `Need ${formatCash(Math.max(1, item.cost - this.store.state.cash))}!`
                      );
                      return;
                    }
                    this.store.unlockCosmetic(item.id);
                    this.triggerPurchaseFeedback(btn, `UNLOCKED ${item.name.toUpperCase()}!`, item.cssColor ?? '#3ddc5f');
                    this.bus.emit('SAVE_REQUESTED', { immediate: true });
                    renderCosmetics();
                  };
                }

                tile.append(top, btn);
                cosGrid.appendChild(tile);
              }
            };

            for (const c of catDefs) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = `modal-tab ${c.id === cosFilter ? 'is-active' : ''}`;
              btn.setAttribute('data-cat', c.id);
              btn.textContent = c.label;
              btn.onclick = () => {
                cosFilter = c.id;
                renderCosmetics();
              };
              catRow.appendChild(btn);
            }

            content.append(catRow, cosGrid);
            renderCosmetics();
          }
        };

        for (const t of tabDefs) {
          const tabBtn = document.createElement('button');
          tabBtn.type = 'button';
          tabBtn.className = `modal-tab ${t.id === activeTab ? 'is-active' : ''}`;
          tabBtn.setAttribute('data-tab', t.id);
          tabBtn.append(createIcon(t.icon), document.createTextNode(t.label));
          tabBtn.onclick = () => {
            activeTab = t.id;
            renderTab();
          };
          tabs.appendChild(tabBtn);
        }

        body.append(tabs, content);
        renderTab();
      }
    );
  }

  openGadgetShopModal(): void {
    this.openShopModal('gadgets');
  }

  openPetIndexModal(): void {
    this.openPanel(
      'pet_index',
      { title: 'Pet Index & Fusion', icon: 'paw', headerBg: 'var(--c-cash)' },
      (body) => {
        const equippedCount = this.store.state.pets.filter((p) => p.equipped).length;
        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = `Equipped: ${equippedCount}/${MAX_EQUIPPED_PETS} · Fuse 3 identical pets into a 2× Golden pet!`;
        body.appendChild(sub);

        // Incubating premium eggs bar
        if (this.store.state.incubators.length > 0) {
          const incBox = document.createElement('div');
          incBox.className = 'modal-fuse-bar';
          const ticks: (() => void)[] = [];
          this.panelClock = window.setInterval(() => ticks.forEach(tick => tick()), 1000);
          for (const inc of this.store.state.incubators) {
            const incBtn = document.createElement('button');
            incBtn.type = 'button';
            const update = () => {
              if (incBtn.classList.contains('sd-btn--error-shake')) return;
              const remMs = Math.max(0, inc.readyAt - Date.now());
              incBtn.className = 'sd-btn sd-btn--sm ' + (remMs ? 'sd-btn--purple' : 'sd-btn--cash');
              const name = EGG_TIERS[inc.tier].name;
              const skip = this.adManager.adsEnabled ? 'Ad skip' : 'Skip for '+INCUBATOR_SKIP_DIAMONDS+' diamonds';
              incBtn.textContent = remMs ? name+' · '+formatCountdownMmSs(remMs)+' · '+skip : 'Claim '+name+'!';
            };
            update();
            ticks.push(update);
            incBtn.onclick = async () => {
              if (!this.store.state.incubators.some(e=>e.uid===inc.uid)) return;
              if (inc.readyAt > Date.now()) {
                const ok = this.adManager.adsEnabled ? await this.adManager.showRewarded('incubator_skip') : this.store.spendDiamonds(INCUBATOR_SKIP_DIAMONDS);
                if (!ok) {
                  if (!this.adManager.adsEnabled) this.triggerInsufficientShake(incBtn, `Need ${INCUBATOR_SKIP_DIAMONDS} diamonds!`);
                  return;
                }
              }
              if (!this.store.removeIncubatorEgg(inc.uid)) return;
              const rolled = rollPetFromEgg(inc.tier);
              const variant = rollPetVariant();
              this.store.addPet(rolled.id, variant);
              this.economy.recalculateRate();
              this.bus.emit('EGG_HATCHED', {
                tier: inc.tier,
                petId: rolled.id,
                rarity: rolled.rarity,
                isFirstHighRarity: isLegendaryOrHigher(rolled.rarity),
              });
              this.openPetIndexModal();
            };
            incBox.appendChild(incBtn);
          }
          body.appendChild(incBox);
        }

        // Group fuseable counts
        const nonGoldCounts = new Map<string, number>();
        for (const pet of this.store.state.pets) {
          if (!pet.isGolden) {
            nonGoldCounts.set(pet.petId, (nonGoldCounts.get(pet.petId) ?? 0) + 1);
          }
        }

        const fuseBar = document.createElement('div');
        fuseBar.className = 'modal-fuse-bar';
        for (const [petId, count] of nonGoldCounts.entries()) {
          const cfg = PET_BY_ID[petId];
          if (!cfg) continue;
          if (count >= 3) {
            const fuseBtn = document.createElement('button');
            fuseBtn.type = 'button';
            fuseBtn.className = 'sd-btn sd-btn--gold sd-btn--sm';
            fuseBtn.append(createIcon('sparkles'), document.createTextNode(`Fuse 3× ${cfg.name} → Golden 2×`));
            fuseBtn.onclick = () => {
              this.store.fuseGoldenPet(petId);
              this.economy.recalculateRate();
              this.openPetIndexModal();
            };
            fuseBar.appendChild(fuseBtn);
          }
        }
        if (fuseBar.children.length > 0) {
          body.appendChild(fuseBar);
        }

        // Collection Grid: shows every pet species + owned instances
        const grid = document.createElement('div');
        grid.className = 'modal-grid';

        for (const cfg of PETS) {
          const ownedInstances = this.store.state.pets.filter((p) => p.petId === cfg.id);
          if (ownedInstances.length === 0) {
            // Silhouette entry
            const tile = document.createElement('div');
            tile.className = 'modal-card-tile is-silhouette';
            tile.style.borderColor = RARITY_COLORS[cfg.rarity];
            tile.innerHTML = `
              <div>
                ${rarityPillHtml(cfg.rarity, cfg.rarity.toUpperCase(), RARITY_COLORS[cfg.rarity])}
                ${petPortrait(cfg.id)}
                <div class="modal-tile-title">${cfg.name}</div>
                <div class="modal-tile-meta">${cfg.weekly ? 'Exclusive to the weekly heist board.' : 'Hatch eggs in Home Plaza to discover this pet.'}</div>
              </div>
            `;
            grid.appendChild(tile);
            continue;
          }

          for (const pet of ownedInstances) {
            const variant = pet.variant ?? (pet.isGolden ? 'golden' : 'normal');
            const tile = document.createElement('div');
            const isLegPet = isLegendaryOrHigher(cfg.rarity) || pet.isGolden;
            tile.className = `modal-card-tile ${pet.equipped ? 'is-equipped' : ''}${isLegPet ? ' is-legendary' : ''}`;
            tile.style.borderColor = pet.isGolden ? 'var(--c-gold)' : RARITY_COLORS[cfg.rarity];

            if (pet.equipped) {
              const checkBadge = document.createElement('span');
              checkBadge.className = 'modal-tile-badge';
              checkBadge.title = 'Equipped';
              checkBadge.appendChild(createIcon('art-check'));
              tile.appendChild(checkBadge);
            }

            const top = document.createElement('div');
            const rarityPill = document.createElement('span');
            rarityPill.className = 'modal-tile-rarity';
            rarityPill.style.background = pet.isGolden ? 'var(--c-gold)' : RARITY_COLORS[cfg.rarity];
            rarityPill.append(
              createIcon(rarityGem(cfg.rarity)),
              document.createTextNode(`${variant === 'normal' ? '' : variant.toUpperCase() + ' '}${cfg.rarity.toUpperCase()}`)
            );

            const title = document.createElement('div');
            title.className = 'modal-tile-title';
            title.textContent = cfg.name;

            const nonGoldCopies = nonGoldCounts.get(cfg.id) ?? 0;
            const meta = document.createElement('div');
            meta.className = 'modal-tile-meta';
            meta.textContent = `${petStats(cfg,variant)}${!pet.isGolden ? ` · Fuse ${Math.min(3, nonGoldCopies)}/3` : ''}`;
            top.append(rarityPill, title, meta);
            rarityPill.insertAdjacentHTML('afterend', petPortrait(cfg.id, pet.variant ?? (pet.isGolden ? 'golden' : 'normal')));

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `sd-btn ${pet.equipped ? 'sd-btn--muted' : 'sd-btn--cash'} sd-btn--sm sd-btn--wide`;
            btn.textContent = pet.equipped ? 'Unequip' : 'Equip';
            btn.onclick = () => {
              this.store.togglePetEquipped(pet.uid);
              this.economy.recalculateRate();
              this.openPetIndexModal();
            };

            tile.append(top, btn);
            grid.appendChild(tile);
          }
        }

        body.appendChild(grid);
      }
    );
  }

  openEggModal(tier: EggTierId): void {
    const egg = EGG_TIERS[tier];
    this.openPanel(
      `egg_${tier}`,
      { title: egg.name, icon: 'star', headerBg: egg.accentColor },
      (body, footer) => {
        const renderOddsView = () => {
          body.innerHTML = '';
          footer.innerHTML = '';

          const sub = document.createElement('p');
          sub.className = 'modal-sub';
          sub.classList.add('egg-preview');
          sub.innerHTML = eggPortrait(tier) + `<span><b>${tier === 'common' ? 'Instant hatch' : tier === 'rare' ? '10-minute incubation' : '30-minute incubation'}</b>Each egg gives one of these companions.</span>`;
          body.appendChild(sub);

          const list = document.createElement('div');
          list.className = 'modal-list';
          const totalWeight = egg.dropTable.reduce((acc, d) => acc + d.weight, 0);
          for (const entry of egg.dropTable) {
            const pet = PET_BY_ID[entry.petId];
            if (!pet) continue;
            const pct = ((entry.weight / totalWeight) * 100).toFixed(0);
            const row = document.createElement('div');
            row.className = 'modal-item';
            row.innerHTML = `
              <div>
                <div class="item-title">${pet.name}</div>
                <div class="item-meta">${pet.rarity.toUpperCase()} · ${petStats(pet)}</div>
              </div>
              <span class="pill-chance">${pct}%</span>
            `;
            row.insertAdjacentHTML('afterbegin', petPortrait(pet.id));
            list.appendChild(row);
          }
          body.appendChild(list);

          const affordable = this.store.state.cash >= egg.cost;
          const isTimedIncubator = tier !== 'common';
          const hatchBtn = document.createElement('button');
          hatchBtn.type = 'button';
          setPriceButton(
            hatchBtn,
            isTimedIncubator
              ? `Incubate ${egg.name} (${tier === 'rare' ? '10m' : '30m'} · ${formatCash(egg.cost)})`
              : `Hatch ${egg.name} (${formatCash(egg.cost)})`,
            affordable,
            'sd-btn--wide'
          );
          hatchBtn.onclick = () => {
            if (!this.store.spendCash(egg.cost)) {
              this.triggerInsufficientShake(
                hatchBtn,
                `Need ${formatCash(Math.max(1, egg.cost - this.store.state.cash))}!`
              );
              return;
            }
            this.triggerPurchaseFeedback(hatchBtn, `HATCHING ${egg.name.toUpperCase()}!`, egg.accentColor);
            if (isTimedIncubator) {
              const now = Date.now();
              const egg = this.store.incubate(tier, now);
              this.bus.emit('SAVE_REQUESTED', { immediate: true });
              renderIncubatingView(egg);
              return;
            }
            const hadHatchedBefore = this.store.state.pets.length > 0;
            const rolled = rollPetFromEgg(tier);
            const variant = rollPetVariant();
            const added = this.store.addPet(rolled.id, variant);
            const isFirstHigh = isLegendaryOrHigher(rolled.rarity) && !this.store.firstHighPetCelebrated;
            if (isFirstHigh) this.store.firstHighPetCelebrated = true;

            this.economy.recalculateRate();
            this.bus.emit('EGG_HATCHED', {
              tier,
              petId: rolled.id,
              rarity: rolled.rarity,
              isFirstHighRarity: isFirstHigh,
            });

            runHatchSequence(rolled, variant, added.equipped, hadHatchedBefore);
          };
          footer.classList.remove('hidden');
          footer.appendChild(hatchBtn);
        };

        const renderIncubatingView = (order: { uid: string; readyAt: number }) => {
          body.innerHTML = '';
          footer.innerHTML = '';
          const p = document.createElement('p');
          p.className = 'modal-sub';
          const ads = this.adManager.adsEnabled;
          p.textContent = ads
            ? `${egg.name} placed in Incubator! Watch an Ad to hatch immediately or check back later in Pets.`
            : `${egg.name} placed in Incubator! Hatch it now for ${INCUBATOR_SKIP_DIAMONDS} diamonds, or check back later in Pets.`;
          body.appendChild(p);
          const skipAdBtn = document.createElement('button');
          skipAdBtn.type = 'button';
          skipAdBtn.className = 'sd-btn sd-btn--purple sd-btn--wide';
          skipAdBtn.textContent = ads ? 'Watch Ad to Hatch Now!' : 'Hatch now · '+INCUBATOR_SKIP_DIAMONDS+' diamonds';
          this.activeTimers.push(window.setTimeout(()=>{
            p.textContent = egg.name+' is ready!';
            skipAdBtn.textContent = 'Claim for free';
          }, Math.max(0, order.readyAt - Date.now())));
          skipAdBtn.onclick = async () => {
            if (!this.store.state.incubators.some(i=>i.uid===order.uid)) return;
            const ok = Date.now() >= order.readyAt ||
              (ads ? await this.adManager.showRewarded('incubator_skip') : this.store.spendDiamonds(INCUBATOR_SKIP_DIAMONDS));
            if (!ok) {
              if (!ads) this.triggerInsufficientShake(skipAdBtn, 'Need '+INCUBATOR_SKIP_DIAMONDS+' diamonds!');
              return;
            }
            if (!this.store.removeIncubatorEgg(order.uid)) return;
            const rolled = rollPetFromEgg(tier);
            const variant = rollPetVariant();
            const added = this.store.addPet(rolled.id, variant);
            this.economy.recalculateRate();
            this.bus.emit('EGG_HATCHED', {
              tier,
              petId: rolled.id,
              rarity: rolled.rarity,
              isFirstHighRarity: isLegendaryOrHigher(rolled.rarity),
            });
            runHatchSequence(rolled, variant, added.equipped, true);
          };
          footer.appendChild(skipAdBtn);
        };

        const runHatchSequence = (
          rolled: ReturnType<typeof rollPetFromEgg>,
          variant: PetVariant,
          autoEquipped: boolean,
          canSkipImmediately: boolean
        ) => {
          this.clearTimers();
          body.innerHTML = '';
          footer.innerHTML = '';
          footer.classList.remove('hidden');

          const rarityColor = RARITY_COLORS[rolled.rarity];
          const stage = document.createElement('div');
          stage.className = 'egg-hatch-stage';
          stage.style.setProperty('--egg-color', egg.accentColor);
          stage.style.setProperty('--burst-color', rarityColor);

          const eggEl = document.createElement('div');
          eggEl.className = 'egg-visual is-wobbling';
          const crackA = document.createElement('div');
          crackA.className = 'egg-crack egg-crack-a';
          const crackB = document.createElement('div');
          crackB.className = 'egg-crack egg-crack-b';
          eggEl.innerHTML = eggPortrait(tier);
          eggEl.append(crackA, crackB);

          const hint = document.createElement('p');
          hint.className = 'modal-sub';
          hint.textContent = canSkipImmediately ? 'Hatching... tap Skip anytime!' : 'Hatching your very first pet...';

          const flash = document.createElement('div');
          flash.className = 'egg-flash';

          stage.append(eggEl, hint, flash);
          body.appendChild(stage);

          let revealed = false;
          const showReveal = () => {
            if (revealed) return;
            revealed = true;
            this.clearTimers();

            stage.innerHTML = '';
            const burst = document.createElement('div');
            burst.className = 'egg-sunburst';

            const flashNow = document.createElement('div');
            flashNow.className = 'egg-flash is-flashing';

            const reveal = document.createElement('div');
            reveal.className = 'egg-pet-reveal';

            const orb = document.createElement('div');
            orb.className = 'egg-pet-orb';
            orb.innerHTML = petPortrait(rolled.id, variant);

            const variantPrefix = variant !== 'normal' ? `${variant.toUpperCase()} ` : '';
            const rarityEl = document.createElement('div');
            rarityEl.className = 'egg-pet-rarity';
            rarityEl.textContent = `${variantPrefix}${rolled.rarity.toUpperCase()} PET`;

            const nameEl = document.createElement('div');
            nameEl.className = 'egg-pet-name';
            nameEl.textContent = rolled.name;

            const perkEl = document.createElement('div');
            perkEl.className = 'item-meta';
            perkEl.textContent = petStats(rolled,variant);

            const statusEl = document.createElement('div');
            statusEl.className = 'item-meta';
            statusEl.textContent = autoEquipped
              ? 'Equipped and ready to follow you!'
              : 'Your squad is full. Swap companions in Pets.';

            reveal.append(orb, rarityEl, nameEl, perkEl, statusEl);
            stage.append(burst, reveal, flashNow);

            footer.innerHTML = '';
            const againBtn = document.createElement('button');
            againBtn.type = 'button';
            againBtn.className = 'sd-btn sd-btn--primary sd-btn--wide';
            againBtn.textContent = this.store.state.cash >= egg.cost ? 'Hatch Another!' : 'Back to Egg';
            againBtn.onclick = () => renderOddsView();
            footer.appendChild(againBtn);
          };

          if (canSkipImmediately) {
            const skipBtn = document.createElement('button');
            skipBtn.type = 'button';
            skipBtn.className = 'sd-btn sd-btn--gold sd-btn--wide';
            skipBtn.textContent = 'Tap or Hold to Skip';
            skipBtn.addEventListener('click', () => showReveal());
            footer.appendChild(skipBtn);
          }

          const crackTimer = window.setTimeout(() => {
            eggEl.classList.add('is-cracking');
          }, 580);
          this.activeTimers.push(crackTimer);

          const wobbleTimer = window.setTimeout(() => {
            flash.classList.add('is-flashing');
            const revealTimer = window.setTimeout(() => showReveal(), 180);
            this.activeTimers.push(revealTimer);
          }, 1260);
          this.activeTimers.push(wobbleTimer);
        };

        renderOddsView();
      }
    );
  }

  openQuestsModal(): void {
    this.openPanel(
      'quests',
      { title: 'Heist Quests', icon: 'quest', headerBg: 'var(--c-gold)' },
      (body) => {
        const toolbar = document.createElement('div');
        toolbar.className = 'quest-toolbar';
        const completed = document.createElement('span');
        completed.className = 'modal-sub';
        completed.style.margin = '0';
        completed.textContent = `Completed: ${this.store.state.quests.completedCount} · Complete goals for cash!`;

        const bookBtn = document.createElement('button');
        bookBtn.type = 'button';
        bookBtn.className = 'sd-btn sd-btn--sm sd-btn--primary';
        bookBtn.append(createIcon('book'), document.createTextNode('Collection'));
        bookBtn.onclick = () => this.openCollectionBookModal();

        toolbar.append(completed, bookBtn);
        body.appendChild(toolbar);

        const list = document.createElement('div');
        list.className = 'modal-list';

        if (!this.questSystem) {
          const empty = document.createElement('div');
          empty.className = 'modal-item';
          empty.textContent = 'No quest tracker available.';
          list.appendChild(empty);
          body.appendChild(list);
          return;
        }

        const active = this.questSystem.getActiveQuests();
        for (const q of active) {
          const row = document.createElement('div');
          row.className = 'modal-item';
          row.style.flexDirection = 'column';
          row.style.alignItems = 'stretch';
          row.style.gap = '8px';

          const top = document.createElement('div');
          top.style.display = 'flex';
          top.style.alignItems = 'center';
          top.style.justifyContent = 'space-between';
          top.style.gap = '10px';

          const info = document.createElement('div');
          info.innerHTML = `
            <div class="item-title">${q.config.title}</div>
            <div class="item-meta">${q.config.description} · Reward: <strong>+${formatCash(q.config.rewardCash)}</strong></div>
          `;

          if (q.complete) {
            const claimBtn = document.createElement('button');
            claimBtn.type = 'button';
            claimBtn.className = 'sd-btn sd-btn--sm sd-btn--cash';
            claimBtn.textContent = `Claim ${formatCash(q.config.rewardCash)}`;
            claimBtn.onclick = () => {
              this.questSystem?.claimQuest(q.config.id);
              this.openQuestsModal();
            };
            top.append(info, claimBtn);
          } else {
            const badge = document.createElement('span');
            badge.className = 'pill-chance';
            badge.textContent = `${q.progress}/${q.config.target}`;
            top.append(info, badge);
          }

          const bar = document.createElement('div');
          bar.className = 'quest-prog-bar';
          const fill = document.createElement('div');
          fill.className = 'quest-prog-fill';
          const pct = Math.min(100, Math.round((q.progress / q.config.target) * 100));
          fill.style.width = `${pct}%`;
          bar.appendChild(fill);

          row.append(top, bar);
          list.appendChild(row);
        }
        body.appendChild(list);
      }
    );
  }

  openCollectionBookModal(): void {
    const mutations: MutationType[] = ['normal', 'golden', 'diamond', 'rainbow'];
    const stats = this.store.getCollectionStats();
    const discoveredSet = new Set(this.store.state.discoveredRelics);
    const pct = Math.round((stats.totalFound / Math.max(1, stats.totalCombos)) * 100);
    const bookBonusPct = Math.round((stats.bookMultiplier - 1) * 100);

    this.openPanel(
      'collection',
      { title: 'Collection Book', icon: 'book', headerBg: 'var(--c-primary)' },
      (body, footer) => {
        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = `Discovered ${stats.totalFound}/${stats.totalCombos} (${pct}%) · +5% Cash/s per completed page (Active: +${bookBonusPct}%)`;
        body.appendChild(sub);

        const pagesRow = document.createElement('div');
        pagesRow.className = 'modal-fuse-bar';
        for (const page of stats.pages) {
          const pill = document.createElement('span');
          pill.className = 'pill-chance';
          pill.style.background = page.complete ? 'var(--c-cash)' : 'var(--c-bg-soft)';
          pill.textContent = `${page.title}: ${page.found}/${page.total} found${page.complete ? ' (+5%)' : ''}`;
          pagesRow.appendChild(pill);
        }
        body.appendChild(pagesRow);

        const grid = document.createElement('div');
        grid.className = 'collection-grid';

        for (const relic of RELICS) {
          for (const mut of mutations) {
            const key = `${relic.id}:${mut}`;
            const unlocked = discoveredSet.has(key);
            const card = document.createElement('div');
            card.className = `collection-card${unlocked ? '' : ' is-locked'}`;
            card.style.borderColor = unlocked ? RARITY_COLORS[relic.rarity] : 'var(--c-muted)';

            if (unlocked) {
              const badge = document.createElement('span');
              badge.className = 'collection-badge';
              badge.style.background = mut === 'normal' ? RARITY_COLORS[relic.rarity] : MUTATIONS[mut].color;
              badge.textContent = mut === 'normal' ? relic.rarity.toUpperCase() : MUTATIONS[mut].label.toUpperCase();

              const title = document.createElement('div');
              title.className = 'item-title';
              title.style.fontSize = '13px';
              title.textContent = relic.name;

              const rate = document.createElement('div');
              rate.className = 'item-meta';
              rate.textContent = `+$${relic.baseCashPerSec * MUTATIONS[mut].multiplier}/s`;

              card.append(badge, title, rate);
              badge.insertAdjacentHTML('afterend',relicSvg(relic.id));
            } else {
              const qMark = document.createElement('div');
              qMark.className = 'item-title';
              qMark.textContent = '?';
              const meta = document.createElement('div');
              meta.className = 'item-meta';
              meta.textContent = `${relic.rarity.toUpperCase()} · ${MUTATIONS[mut].label}`;
              card.append(qMark, meta);
            }
            grid.appendChild(card);
          }
        }
        body.appendChild(grid);

        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'sd-btn sd-btn--muted sd-btn--block';
        backBtn.textContent = 'Back to Quests';
        backBtn.onclick = () => this.openQuestsModal();
        footer.appendChild(backBtn);
      }
    );
  }

  openDailyChestModal(onClaimed?: (rewardCash: number, streak: number) => void): void {
    const status = getDailyChestStatus(this.store);
    this.openPanel(
      'daily_chest',
      { title: 'Daily Chest', icon: 'gift', headerBg: 'var(--c-gold)' },
      (body, footer) => {
        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = status.canClaim
          ? 'Day '+status.nextStreak+' · '+formatCash(status.rewardCash)+
            (status.rewardDiamonds ? ' and '+status.rewardDiamonds+(status.rewardDiamonds===1?' diamond':' diamonds') : '')+
            (status.grantsDiamondEgg ? ' plus a Diamond pet' : '')
          : `Today's reward claimed! Current streak: ${status.currentStreak} day(s). Come back tomorrow!`;
        body.appendChild(sub);

        const grid = document.createElement('div');
        grid.className = 'daily-days-grid';
        DAILY_REWARD_SCHEDULE.forEach((baseAmt, i) => {
          const dayNum = i + 1;
          const card = document.createElement('div');
          const isClaimed = status.canClaim ? dayNum < Math.min(7,status.nextStreak) : dayNum <= status.currentStreak;
          const isToday = status.canClaim && dayNum === Math.min(7, status.nextStreak);
          card.className = `daily-day-card${isClaimed ? ' is-claimed' : ''}${isToday ? ' is-today' : ''}`;
          const diamonds = dailyDiamonds(dayNum);
          const cash = Math.round(baseAmt * getRebirthMultiplier(this.store.state.rebirths));
          card.innerHTML = '<div>Day '+dayNum+(dayNum===7?'+':'')+'</div><span>'+iconHtml('art-cash')+formatCash(cash)+'</span>'+
            (diamonds ? '<span>'+iconHtml('art-gem')+'+'+diamonds+'<span class="sr-only"> diamonds</span></span>' : '')+
            (dayNum===7 ? '<span>'+iconHtml('art-paw')+'Diamond pet</span>' : '');
          grid.appendChild(card);
        });
        body.appendChild(grid);

        const claimBtn = document.createElement('button');
        claimBtn.type = 'button';
        claimBtn.className = `sd-btn sd-btn--block ${status.canClaim ? 'sd-btn--cash' : 'sd-btn--muted'}`;
        claimBtn.disabled = !status.canClaim;
        claimBtn.textContent = status.canClaim
          ? `CLAIM +${formatCash(status.rewardCash)}`
          : 'CLAIMED TODAY';
        claimBtn.onclick = () => {
          const res = claimDailyChest(this.store, this.bus);
          if (res.claimed) {
            onClaimed?.(res.rewardCash, res.streak);
            this.close();
          }
        };
        footer.appendChild(claimBtn);
      }
    );
  }

  openLeaderboardModal(
    getEntries: () => LeaderboardEntry[],
    getRaidsEnabled: () => boolean,
    setRaidsEnabled: (next: boolean) => void
  ): void {
    this.openPanel(
      'leaderboard',
      { title: 'Arena Leaderboard', icon: 'trophy', headerBg: 'var(--c-primary)' },
      (body) => {
        const el = buildLeaderboardElement(getEntries(), getRaidsEnabled(), (next) => {
          setRaidsEnabled(next);
          this.openLeaderboardModal(getEntries, getRaidsEnabled, setRaidsEnabled);
        });
        body.appendChild(el);
      }
    );
  }

  openBlackMarketModal(handlers: {
    onEggPurchased?: (tier: EggTierId) => void;
    onVoucherPurchased?: (relicId: string) => void;
    onBoostPurchased?: () => void;
  }): void {
    const bm = this.blackMarket;
    if (!bm) return;
    const state = bm.ensureInitialized();
    const rem = Math.max(0,state.nextRefreshAt-Date.now());

    this.openPanel(
      'black_market',
      { title: `Black Market · ${formatCountdownMmSs(rem)}`, icon: 'star', headerBg: '#7c3aed' },
      (body, footer) => {
        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = 'New stock every five minutes. Each item can be bought once per rotation.';
        this.panelClock = window.setInterval(()=>{
          if (Date.now() >= state.nextRefreshAt || state.rotationIndex !== this.store.state.blackMarket.rotationIndex) {
            this.openBlackMarketModal(handlers);
            return;
          }
          const node = this.backdrop.querySelector('.sd-panel-title')?.lastChild;
          if (node?.nodeType === Node.TEXT_NODE) node.textContent = 'Black Market · '+formatCountdownMmSs(state.nextRefreshAt-Date.now());
        },1000);
        body.appendChild(sub);

        const grid = document.createElement('div');
        grid.className = 'modal-grid';
        for (const slot of state.slots) {
          const owned = slot.kind === 'cosmetic' && this.store.state.cosmetics.unlockedIds.includes(slot.payloadId);
          const bought = owned || state.purchasedIndices.includes(slot.slotIndex);
          const relic = RELICS.find(r=>r.id===slot.payloadId);
          const description = slot.kind === 'voucher' && relic ? 'Discover in Book · +' + formatCash(relic.baseCashPerSec * 25) + ' once'
            : slot.kind === 'egg' ? (slot.payloadId === 'rare' ? '10 min' : '30 min') + ' · Claim in Pets'
            : slot.kind === 'cosmetic' ? 'Unlock and equip' : 'Instant reward';
          const card = document.createElement('div');
          card.className = `modal-card-tile ${bought ? 'is-equipped' : ''}${slot.isLegendary ? ' is-legendary' : ''}`;
          card.style.borderColor = slot.isLegendary ? '#ffb020' : 'var(--panel-stroke)';
          card.innerHTML = `
            <div>
              <span class="modal-tile-rarity" style="background:${slot.isLegendary ? '#ffb020' : '#7c3aed'}">${slot.isLegendary ? 'LEGENDARY ' : ''}${slot.kind.toUpperCase()}</span>
              <div class="modal-tile-title">${slot.kind === 'voucher' && relic ? relic.name + ' voucher' : ''}</div>
              <div class="modal-tile-meta">${description}</div>
            </div>
          `;
          // SVG art per stock kind (eggs / cosmetics / vouchers / mystery boosts).
          card.classList.add('has-art');
          if (slot.kind !== 'voucher') card.querySelector('.modal-tile-title')!.textContent=slot.label;
          const cosmetic = COSMETIC_BY_ID[slot.payloadId];
          card.prepend(slot.kind==='egg' ? itemArt(eggPortrait(slot.payloadId as EggTierId)) :
            slot.kind==='cosmetic' && cosmetic ? itemArt(cosmeticSvg(cosmetic)) :
            slot.kind==='voucher' && relic ? itemArt(relicSvg(relic.id)) :
            tileArt(slot.payloadId==='boost_2x'?'art-cps':slot.payloadId==='coin_bundle'?'art-coin':'art-gem'));
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `sd-btn ${bought ? 'sd-btn--muted' : slot.isLegendary ? 'sd-btn--gold' : 'sd-btn--cash'} sd-btn--sm sd-btn--wide`;
          btn.disabled = bought;
          btn.textContent = owned ? 'Owned' : bought ? 'Purchased' : `Buy (${slot.cost} ${slot.currency})`;
          btn.onclick = () => {
            const res = bm.buySlot(slot.slotIndex, handlers, state.rotationIndex);
            if (!res.ok) {
              this.triggerInsufficientShake(btn, res.error ?? 'Not enough!');
              return;
            }
            this.triggerPurchaseFeedback(btn, `BOUGHT ${slot.label.toUpperCase()}!`, '#ffb020');
            this.economy.recalculateRate();
            this.openBlackMarketModal(handlers);
          };
          card.appendChild(btn);
          grid.appendChild(card);
        }
        body.appendChild(grid);

        const rerollBtn = document.createElement('button');
        rerollBtn.type = 'button';
        const canReroll = this.store.state.coins >= BLACK_MARKET_REROLL_COINS;
        rerollBtn.className = `sd-btn ${canReroll ? 'sd-btn--gold' : 'sd-btn--muted'} sd-btn--wide`;
        rerollBtn.textContent = `Reroll Stock (${BLACK_MARKET_REROLL_COINS} Coins)`;
        rerollBtn.onclick = () => {
          if (!bm.rerollWithCoins()) {
            this.triggerInsufficientShake(
              rerollBtn,
              `Need ${Math.max(1, BLACK_MARKET_REROLL_COINS - this.store.state.coins)} Coins!`
            );
            return;
          }
          this.triggerPurchaseFeedback(rerollBtn, 'STOCK REROLLED!', '#ffc531');
          this.openBlackMarketModal(handlers);
        };
        footer.appendChild(rerollBtn);
      }
    );
  }

  openRebirthModal(): void {
    const rebirths = this.store.state.rebirths;
    const cost = getNextRebirthCost(rebirths);
    const curMult = getRebirthMultiplier(rebirths);
    const nextMult = getRebirthMultiplier(rebirths + 1);
    const affordable = this.store.state.cash >= cost;

    this.openPanel(
      'rebirth',
      { title: 'Rebirth Portal', icon: 'rebirth', headerBg: 'var(--c-purple)' },
      (body, footer) => {
        const compare = document.createElement('div');
        compare.className = 'rebirth-compare';
        compare.innerHTML = `
          <div>
            <div class="rebirth-stat-label">CURRENT</div>
            <div class="rebirth-stat-val" style="color: var(--panel-ink)">${curMult.toFixed(2)}×</div>
          </div>
          <div class="rebirth-arrow">→</div>
          <div>
            <div class="rebirth-stat-label">AFTER REBIRTH</div>
            <div class="rebirth-stat-val" style="color: var(--c-purple)">${nextMult.toFixed(2)}×</div>
          </div>
        `;

        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = `Rebirth costs ${formatCash(cost)}. Your cash, pads, plot and displayed relics reset. Keep pets, rooms, upgrades and keys. Earn +5 diamonds, the Vault Crown and ${nextMult.toFixed(2)}× relic income.`;

        const vaultBtn = document.createElement('button');
        vaultBtn.type = 'button';
        const canVaultUp = this.store.state.diamonds >= 5;
        vaultBtn.className = `sd-btn ${canVaultUp ? 'sd-btn--primary' : 'sd-btn--muted'} sd-btn--sm sd-btn--wide`;
        vaultBtn.disabled = !canVaultUp;
        vaultBtn.textContent = `Offline Vault Cap: ${this.store.getVaultCapHours()}h (+2h for 5 Diamonds)`;
        vaultBtn.onclick = () => {
          if (this.store.upgradeVaultCap(5)) {
            this.openRebirthModal();
          }
        };

        body.append(compare, sub, vaultBtn);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sd-btn ${affordable ? 'sd-btn--purple' : 'sd-btn--muted'} sd-btn--wide`;
        btn.appendChild(createIcon(affordable ? 'art-rebirth' : 'art-lock', 'sd-price-icon'));
        btn.appendChild(document.createTextNode(`Rebirth Now (${formatCash(cost)})`));
        btn.onclick = async () => {
          if (!this.economy.performRebirth()) {
            this.triggerInsufficientShake(
              btn,
              `Need ${formatCash(Math.max(1, cost - this.store.state.cash))}!`
            );
            return;
          }
          this.triggerPurchaseFeedback(btn, `REBIRTH ${rebirths + 1}!`, '#a35bff');
          this.close();
          await this.adManager.showMidgame('post_rebirth');
        };
        footer.appendChild(btn);
      }
    );
  }

  openOfflineEarningsModal(amount: number, elapsedSeconds: number): void {
    const mins = Math.max(1, Math.round(elapsedSeconds / 60));
    this.openPanel(
      'offline_earnings',
      { title: 'Welcome Back!', icon: 'coin', headerBg: 'var(--c-gold)' },
      (body, footer) => {
        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = `Your vault earned ${formatCash(amount)} while away (${mins} min).`;
        body.appendChild(sub);

        const row = document.createElement('div');
        row.className = 'modal-equal-actions';

        const claimBtn = document.createElement('button');
        claimBtn.type = 'button';
        claimBtn.className = 'sd-btn sd-btn--muted';
        claimBtn.textContent = `Claim ${formatCash(amount)}`;
        claimBtn.onclick = () => {
          this.store.addCash(amount);
          this.bus.emit('SAVE_REQUESTED', { immediate: true });
          this.close();
        };

        const doubleBtn = document.createElement('button');
        doubleBtn.type = 'button';
        doubleBtn.className = 'sd-btn sd-btn--gold';
        doubleBtn.textContent = `2× Claim ${formatCash(amount * 2)} (Ad)`;
        doubleBtn.onclick = async () => {
          const ok = await this.adManager.showRewarded('offline_2x');
          this.store.addCash(ok ? amount * 2 : amount);
          this.bus.emit('SAVE_REQUESTED', { immediate: true });
          this.close();
        };

        if (this.adManager.adsEnabled) row.append(claimBtn, doubleBtn);
        else {
          claimBtn.className = 'sd-btn sd-btn--cash sd-btn--wide';
          row.append(claimBtn);
        }
        footer.appendChild(row);
      }
    );
  }

  openSaveLootModal(droppedLoot: HeldLoot, onDecision: (saved: boolean) => void): void {
    this.adManager.markSaveLootOffered();
    let decided = false;
    const finish = (saved: boolean) => {
      if (decided) return;
      decided = true;
      onDecision(saved);
    };

    this.openPanel(
      'save_loot',
      {
        title: 'Save Your Relic?',
        icon: 'star',
        headerBg: 'var(--c-danger)',
        onClose: () => finish(false),
      },
      (body, footer) => {
        const mut = droppedLoot.mutation !== 'normal' ? `${MUTATIONS[droppedLoot.mutation].label} ` : '';
        const preview = document.createElement('div');
        preview.className = 'modal-item';
        preview.style.borderColor = RARITY_COLORS[droppedLoot.rarity];
        preview.innerHTML = `
          <div>
            <div class="item-title" style="color:${RARITY_COLORS[droppedLoot.rarity]}">${mut}${droppedLoot.name}</div>
            <div class="item-meta">${droppedLoot.rarity.toUpperCase()} · +${formatCash(droppedLoot.effectiveCashPerSec)}/s forever</div>
          </div>
        `;
        body.appendChild(preview);

        // Equal-size buttons per CrazyGames QA compliance
        const row = document.createElement('div');
        row.className = 'modal-equal-actions';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'sd-btn sd-btn--cash';
        saveBtn.textContent = 'Watch ad to keep it';
        saveBtn.onclick = async () => {
          const ok = await this.adManager.showRewarded('save_dropped_loot');
          decided = true;
          this.close();
          onDecision(ok);
        };

        const declineBtn = document.createElement('button');
        declineBtn.type = 'button';
        declineBtn.className = 'sd-btn sd-btn--muted';
        declineBtn.textContent = 'No thanks';
        declineBtn.onclick = () => {
          decided = true;
          this.close();
          onDecision(false);
        };

        row.append(saveBtn, declineBtn);
        footer.appendChild(row);
      }
    );
  }

  openAuraShopModal(): void {
    this.openPanel(
      'aura_shop',
      { title: 'Aura Shop', icon: 'sparkles', headerBg: 'var(--c-purple)' },
      (body) => {
        const render = () => {
          body.innerHTML = '';
          const s = this.store.state;
          const intro = document.createElement('p');
          intro.className = 'feature-intro';
          intro.textContent = 'Choose a glow for your feet. Auras change your look without affecting speed or stealth.';
          body.appendChild(intro);

          const grid = document.createElement('div');
          grid.className = 'modal-grid';
          for (const aura of AURA_COSMETICS) {
            const unlocked = s.cosmetics.unlockedIds.includes(aura.id);
            const equipped = (s.cosmetics.auraId ?? 'aura_none') === aura.id;
            const cost = aura.coinsCost ?? 0;
            const affordable = s.coins >= cost;

            const tile = document.createElement('div');
            tile.className = `modal-card-tile has-art ${equipped ? 'is-equipped' : ''}`;
            tile.style.borderColor = aura.cssColor ?? '#a855f7';
            tile.appendChild(itemArt(cosmeticSvg(aura)));

            const top = document.createElement('div');
            const title = document.createElement('div');
            title.className = 'modal-tile-title';
            title.textContent = aura.name;
            const meta = document.createElement('div');
            meta.className = 'modal-tile-meta';
            meta.textContent = aura.description;
            top.append(title, meta);

            const btn = document.createElement('button');
            btn.type = 'button';
            if (equipped) {
              btn.className = 'sd-btn sd-btn--muted sd-btn--sm sd-btn--wide';
              btn.textContent = 'Equipped';
              btn.disabled = true;
            } else if (unlocked) {
              btn.className = 'sd-btn sd-btn--primary sd-btn--sm sd-btn--wide';
              btn.textContent = 'Equip';
              btn.onclick = () => {
                this.store.equipCosmetic(aura.id);
                this.bus.emit('SAVE_REQUESTED', { immediate:true });
                render();
              };
            } else if (aura.coinsCost == null) {
              btn.className = 'sd-btn sd-btn--muted sd-btn--sm sd-btn--wide';
              btn.textContent = aura.island ? 'Island heist' : 'Weekly reward';
              btn.disabled = true;
            } else {
              btn.className = `sd-btn ${affordable ? 'sd-btn--afford' : 'sd-btn--muted'} sd-btn--sm sd-btn--wide`;
              btn.append(createIcon(affordable ? 'art-coin' : 'art-lock', 'sd-price-icon'), document.createTextNode(`${cost} Coins`));
              btn.onclick = () => {
                if (!this.store.buyCosmeticWithCoins(aura.id)) {
                  this.triggerInsufficientShake(btn, `Need ${Math.max(1, cost - s.coins)} Coins!`);
                  return;
                }
                this.triggerPurchaseFeedback(btn, `AURA ${aura.name.toUpperCase()}!`, aura.cssColor);
                this.bus.emit('SAVE_REQUESTED', { immediate: true });
                render();
              };
            }
            tile.append(top, btn);
            grid.appendChild(tile);
          }
          body.appendChild(grid);
        };
        render();
      }
    );
  }

  openShoeShopModal(onSpeedBought?: (newLevel: number) => void): void {
    this.openPanel(
      'shoe_shop',
      { title: 'Shoe Shop', icon: 'shoe', headerBg: 'var(--c-primary)' },
      (body) => {
        const wrap = document.createElement('div');
        const refresh = () => {
          wrap.innerHTML = '';
          this.renderShoeShopSection(wrap, () => refresh(), onSpeedBought);
        };
        refresh();
        body.appendChild(wrap);
      }
    );
  }

  private renderShoeShopSection(
    container: HTMLElement,
    onRefresh: () => void,
    onSpeedBought?: (newLevel: number) => void
  ): void {
    const lv = this.store.state.speedLevel ?? 0;
    const isMax = lv >= MAX_SPEED_LEVEL;
    const curDisplay = getDisplayedSpeed(lv);
    const nextDisplay = isMax ? curDisplay : getDisplayedSpeed(lv + 1);
    const realPct = Math.round((getRealSpeedMultiplier(lv) - 1) * 1000)/10;
    const nextRealPct = isMax ? realPct : Math.round((getRealSpeedMultiplier(lv + 1) - 1) * 1000)/10;
    const cost = getSpeedUpgradeCost(lv);
    const affordable = !isMax && this.store.state.cash >= cost;

    const card = document.createElement('div');
    card.className = 'modal-item';
    card.style.borderColor = '#38bdf8';
    card.classList.add('modal-item--art');
    card.innerHTML = `
      ${iconHtml('art-shoe', 'modal-item-art')}
      <div class="modal-item-text">
        <div class="item-title">Turbo Sneakers · Lv ${lv}/${MAX_SPEED_LEVEL}</div>
        <progress class="speed-meter" aria-label="Sneaker level" value="${lv}" max="${MAX_SPEED_LEVEL}"></progress>
        <div class="item-meta">Speed ${curDisplay}${isMax ? ' (MAX)' : ` → ${nextDisplay}`} · +${realPct}%${isMax ? '' : ` → +${nextRealPct}%`}</div>
        ${isMax ? '' : `<div class="speed-goal" data-speed-price="${cost}">${affordable ? 'Ready to upgrade' : 'Save ' + formatCash(cost - this.store.state.cash) + ' more'}</div>`}
      </div>
    `;

    const buyBtn = document.createElement('button');
    buyBtn.type = 'button';
    if (isMax) {
      buyBtn.className = 'sd-btn sd-btn--muted sd-btn--sm';
      buyBtn.textContent = 'MAXED';
      buyBtn.disabled = true;
    } else {
      setPriceButton(buyBtn, `Upgrade ${formatCash(cost)}`, affordable, 'sd-btn--sm');
      buyBtn.onclick = () => {
        const res = this.store.buySpeedUpgrade();
        if (!res.ok) {
          this.triggerInsufficientShake(
            buyBtn,
            `Need ${formatCash(Math.max(1, res.cost - this.store.state.cash))}!`
          );
          return;
        }
        this.audio?.playSpeedWhoosh();
        this.triggerPurchaseFeedback(buyBtn, `SPEED ${getDisplayedSpeed(res.newLevel)}!`, '#38bdf8');
        this.bus.emit('SAVE_REQUESTED', { immediate: true });
        onSpeedBought?.(res.newLevel);
        onRefresh();
      };
    }

    card.appendChild(buyBtn);
    container.appendChild(card);
    if (isMax) this.renderDashChargeCard(container, onRefresh);
  }

  /** V4 D4 late speed sink: Dash charges (Q) once the sneakers are maxed. */
  private renderDashChargeCard(container: HTMLElement, onRefresh: () => void): void {
    const owned = this.store.state.dashCharges ?? 0;
    const full = owned >= MAX_DASH_CHARGES;
    const cost = getDashChargeCost(owned);
    const card = document.createElement('div');
    card.className = 'modal-item modal-item--art';
    card.style.borderColor = '#a78bfa';
    card.innerHTML = `
      ${iconHtml('art-shoe', 'modal-item-art')}
      <div class="modal-item-text">
        <div class="item-title">Dash Charges · ${owned}/${MAX_DASH_CHARGES}</div>
        <div class="item-meta">Press Q for a burst of speed. Charges refill over time. No dashing inside vaults.</div>
      </div>
    `;
    const btn = document.createElement('button');
    btn.type = 'button';
    if (full) {
      btn.className = 'sd-btn sd-btn--muted sd-btn--sm';
      btn.textContent = 'MAXED';
      btn.disabled = true;
    } else {
      setPriceButton(btn, `Buy ${formatCash(cost)}`, this.store.state.cash >= cost, 'sd-btn--sm');
      btn.onclick = () => {
        const res = this.store.buyDashCharge();
        if (!res.ok) {
          this.triggerInsufficientShake(btn, `Need ${formatCash(Math.max(1, res.cost - this.store.state.cash))}!`);
          return;
        }
        this.audio?.playSpeedWhoosh();
        this.triggerPurchaseFeedback(btn, `DASH ×${res.charges}!`, '#a78bfa');
        this.bus.emit('SAVE_REQUESTED', { immediate: true });
        onRefresh();
      };
    }
    card.appendChild(btn);
    container.appendChild(card);
  }

  openSettingsModal(
    onToggleMute: () => void,
    onToggleQuality: () => void,
    onToggleReduceFlashing?: () => void,
    extra?: SettingsExtraHandlers
  ): void {
    this.openPanel(
      'settings',
      { title: 'Settings', icon: 'art-cog', headerBg: '#008975' },
      body => {
        const s = this.store.state.settings;
        const section = (name: string, icon: IconName) => {
          const heading = document.createElement('h3');
          heading.append(createIcon(icon), name);
          body.append(heading);
        };
        const toggle = (id: string, name: string, hint: string, read: () => boolean, change: () => void) => {
          const row = document.createElement('div');
          row.className = 'preference';
          const text = document.createElement('div');
          const description = document.createElement('small');
          description.id = 'hint-' + id;
          description.textContent = hint;
          text.append(name, description);
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.setting = id;
          button.setAttribute('role', 'switch');
          button.setAttribute('aria-label', name);
          button.setAttribute('aria-describedby', description.id);
          const refresh = () => {
            const enabled = read();
            button.setAttribute('aria-checked', String(enabled));
            button.textContent = enabled ? 'ON' : 'OFF';
          };
          button.onclick = () => { change(); refresh(); };
          refresh();
          row.append(text, button);
          body.append(row);
        };
        const slider = (label: string, value: number, hint: string, update: (n: number) => void, camera = false) => {
          const row = document.createElement('label');
          row.className = 'preference slider';
          const head = document.createElement('span');
          const number = document.createElement('strong');
          const description = document.createElement('small');
          description.textContent = hint;
          const input = document.createElement('input');
          input.type = 'range';
          input.className = 'sd-slider-input';
          input.min = camera ? '50' : '0';
          input.max = camera ? '200' : '100';
          input.step = camera ? '5' : '1';
          input.value = String(Math.round(value * 100));
          input.setAttribute('aria-label', label);
          const sync = () => {
            number.textContent = camera ? (Number(input.value) / 100).toFixed(2) + '×' : input.value + '%';
            input.setAttribute('aria-valuetext', number.textContent);
          };
          sync();
          input.oninput = () => { sync(); update(Number(input.value) / 100); };
          head.append(label, number);
          row.append(head, description, input);
          body.append(row);
        };
        section('Sound', 'sound');
        toggle('sound', 'Game audio', 'Mute or restore all sounds without changing the levels.', () => !s.muted, onToggleMute);
        slider('Effects Volume', s.sfxVolume ?? 1, 'Footsteps, guards and pickups', v => {
          this.store.setSfxVolume(v);
          this.audio?.setSfxVolume(v);
        });
        slider('Ambience Volume', s.musicVolume ?? 0.75, 'Background music and island sounds', v => {
          this.store.setMusicVolume(v);
          this.audio?.setMusicVolume(v);
        });
        section('Camera', 'art-locate');
        slider('Camera Sensitivity', s.cameraSensitivity ?? 1, 'Higher values turn the view faster when you drag.', v => {
          this.store.setCameraSensitivity(v);
          extra?.onChangeCameraSensitivity?.(v);
        }, true);
        toggle('invert-x', 'Invert horizontal view', 'Reverse left and right when dragging.', () => !!s.invertX,
          extra?.onToggleInvertX ?? (() => this.store.setInvertX(!s.invertX)));
        toggle('invert-y', 'Invert vertical view', 'Reverse up and down when dragging.', () => !!s.invertY,
          extra?.onToggleInvertY ?? (() => this.store.setInvertY(!s.invertY)));
        section('Display & assistance', 'art-sun');
        toggle('quality', 'High graphics', 'Show more detail. Turn off for smoother play on slower devices.', () => s.quality === 'high', onToggleQuality);
        toggle('flashing', 'Reduce flashing', 'Soften bright effects and camera shake.', () => s.reduceFlashing,
          onToggleReduceFlashing ?? (() => this.store.setReduceFlashing(!s.reduceFlashing)));
        const guide = extra?.isGuideEnabled ?? (() => readSafeStorageFlag('sd_guide'));
        const haptics = extra?.isHapticsEnabled ?? (() => readSafeStorageFlag('sd_haptics'));
        toggle('guide', 'Guide arrows', 'Follow the ground trail to your target or back home.', guide,
          extra?.onToggleGuide ?? (() => writeSafeStorageFlag('sd_guide', !guide())));
        toggle('haptics', 'Vibration', 'Feel feedback on supported phones and controllers.', haptics,
          extra?.onToggleHaptics ?? (() => writeSafeStorageFlag('sd_haptics', !haptics())));
        section('Controls', 'art-dash');
        const controls = document.createElement('div');
        controls.className = 'controls-guide';
        controls.innerHTML = '<b>Touch</b> Move with your left thumb. Drag on the right to look around. Hold the action button near a relic or key.<br><br>' +
          '<b>Keyboard</b> WASD to move, Space to jump, F to interact, Q to dash, E to use a gadget and C to center the camera.';
        body.append(controls);
      }
    );
  }

  openIslandJobs(selected:KeyId|undefined, start:(job:IslandJob)=>void, blocked:string, result?:JobResult) {
    this.openPanel('island_jobs',{title:result?'Heist complete!':'Island heists',icon:'map',headerBg:'#008a87'},body=>{
      renderIslandJobs(body,this.store.state.collection.jobs,selected,blocked,result,job=>{
        this.close();
        start(job);
      },{...this.store.state.cosmetics,equip:id=>{
        if (this.store.equipCosmetic(id)) this.bus.emit('SAVE_REQUESTED',{immediate:true});
      }});
    });
  }

  openMoreMenuModal(actions: MoreMenuActions): void {
    this.openPanel(
      'more_menu',
      { title: 'Bag & Menu', icon: 'bag', headerBg: 'var(--c-primary)' },
      (body) => {
        const s = this.store.state;
        const activeGadget = this.store.getActiveGadget();
        const trial = this.store.tempBoost.vipTrialRemaining;
        const gadgetLabel = activeGadget
          ? `${GADGETS.find((g) => g.id === activeGadget)?.name ?? activeGadget} · ${trial > 0 ? Math.ceil(trial)+'s trial' : 'Equipped'}`
          : 'No Gadget Equipped';

        // Stat strip: icon pills for every currency / stat.
        const equipped = document.createElement('div');
        equipped.className='bag-loadout';
        for(const id of [s.cosmetics.shirtId,s.cosmetics.pantsId,s.cosmetics.hatId,s.cosmetics.trailId,s.cosmetics.auraId ?? 'aura_none']){
          const item=COSMETIC_BY_ID[id];
          if(!item) continue;
          const chip=document.createElement('button');
          chip.type='button';
          chip.innerHTML=cosmeticSvg(item)+'<span>'+item.name+'</span>';
          chip.onclick=()=>item.category==='aura'?this.openAuraShopModal():this.openShopModal('cosmetics',item.category);
          equipped.append(chip);
        }
        const statsStrip = document.createElement('div');
        statsStrip.className = 'modal-item more-stats';
        const stat = (icon: IconName, value: string, label: string) =>
          `<span class="more-stat" title="${label}">${iconHtml(icon)}<span class="sr-only">${label}: </span><b>${value}</b></span>`;
        statsStrip.innerHTML = `
          ${stat('art-cash', formatCash(s.cash), 'Cash')}
          ${stat('art-coin', String(s.coins), 'Coins')}
          ${stat('art-gem', String(s.diamonds), 'Diamonds')}
          ${stat('art-shoe', String(getDisplayedSpeed(s.speedLevel ?? 0)), 'Speed')}
          ${stat('art-rebirth', `${getRebirthMultiplier(s.rebirths).toFixed(2)}×`, 'Rebirth multiplier')}
          <span class="more-stat more-stat--gadget">${iconHtml(activeGadget ? (GADGET_ART[activeGadget] ?? 'art-dash') : 'art-dash')}<span>${gadgetLabel}</span></span>
        `;
        body.append(statsStrip, equipped);

        const dailyReady =
          s.dailyChest.lastClaimDay !== new Date().toISOString().slice(0, 10);
        const canRebirth = s.cash >= getNextRebirthCost(s.rebirths);

        const grid = document.createElement('div');
        grid.className = 'modal-grid more-grid';

        interface MoreCard {
          id: string;
          title: string;
          meta: string;
          icon: IconName;
          art: IconName;
          accent: string;
          btnClass: string;
          btnLabel?: string;
          badge?: boolean;
          closeFirst?: boolean;
          run: () => void;
        }

        const cards: MoreCard[] = [
          ...(actions.onIslandJobs ? [{
            id:'islands', title:'Island heists', meta:'Four solo parkour routes · '+Object.keys(s.collection.jobs).length+'/4 cleared',
            icon:'map' as IconName, art:'golden-sail' as IconName,
            accent:'#087f89', btnClass:'sd-btn--cash', run:actions.onIslandJobs,
          }] : []),
          {id:'gallery',title:'Vault display',meta:'Furniture, trophies, pets & parkour times',
            icon:'star',art:'ill-vault-house',accent:'#087f89',btnClass:'sd-btn--cash',run:()=>this.openGallery()},
          ...(actions.onHeists ? [{
            id: 'weekly', title:'Heist board', meta:'Weekly prizes, Twin Vault & Warden boss',
            icon:'art-gem' as IconName, art:'ill-inventory' as IconName,
            accent:'#018a81', btnClass:'sd-btn--cash', run: actions.onHeists,
          }] : []),
          ...(actions.onOpenHouse
            ? [
                {
                  id: 'house',
                  title: 'Vault House',
                  meta: 'Upgrade F1–F5 & Wings',
                  icon: 'art-build' as IconName,
                  art: 'ill-vault-house' as IconName,
                  accent: 'var(--c-primary)',
                  btnClass: 'sd-btn--primary',
                  run: () => actions.onOpenHouse!(),
                },
              ]
            : []),
          {
            id: 'shop',
            title: 'Vault Shop',
            meta: 'Gadgets, Boosts & Gear',
            icon: 'shop',
            art: 'ill-vault-shop',
            accent: 'var(--cat-shop)',
            btnClass: 'sd-btn--primary',
            badge: GADGETS.some((g) => !s.unlockedGadgets.includes(g.id) && s.cash >= g.cost),
            run: () => actions.onOpenShop(),
          },
          {
            id: 'shoes',
            title: 'Shoe Shop',
            meta: `Lv ${s.speedLevel ?? 0} · ${getDisplayedSpeed(s.speedLevel ?? 0)} Speed`,
            icon: 'shoe',
            art: 'ill-shoe-shop',
            accent: 'var(--cat-shoes)',
            btnClass: 'sd-btn--primary',
            badge:
              (s.speedLevel ?? 0) < MAX_SPEED_LEVEL &&
              s.cash >= getSpeedUpgradeCost(s.speedLevel ?? 0),
            run: () => actions.onOpenShoes(),
          },
          ...(actions.onOpenAuras
            ? [
                {
                  id: 'auras',
                  title: 'Aura Shop',
                  meta: `${s.coins} Coins · ${AURA_COSMETICS.length-1} radiant rings`,
                  icon: 'sparkles' as IconName,
                  art: 'ill-aura-shop' as IconName,
                  accent: 'var(--cat-aura)',
                  btnClass: 'sd-btn--purple',
                  run: () => actions.onOpenAuras!(),
                },
              ]
            : []),
          {
            id: 'quests',
            title: 'Book & Quests',
            meta: 'Relic collection & milestones',
            icon: 'book',
            art: 'ill-quests',
            accent: 'var(--cat-quests)',
            btnClass: 'sd-btn--gold',
            badge: (actions.questClaimableCount ?? 0) > 0,
            run: () => actions.onOpenQuests(),
          },
          {
            id: 'market',
            title: 'Black Market',
            meta: actions.marketLabel ?? 'Rotating coin deals',
            icon: 'star',
            art: 'ill-black-market',
            accent: 'var(--cat-market)',
            btnClass: 'sd-btn--purple',
            run: () => actions.onOpenMarket(),
          },
          {
            id: 'daily',
            title: 'Daily Chest',
            meta: dailyReady ? 'Claim today’s reward' : 'Claimed · Day '+s.dailyChest.streak,
            icon: 'gift',
            art: 'ill-daily-chest',
            accent: 'var(--cat-daily)',
            btnClass: 'sd-btn--gold',
            badge: dailyReady,
            run: () => actions.onOpenDaily(),
          },
          {
            id: 'leaderboard',
            title: 'Leaderboard',
            meta: 'Relic income rankings & raids',
            icon: 'trophy',
            art: 'ill-leaderboard',
            accent: 'var(--cat-leaderboard)',
            btnClass: 'sd-btn--primary',
            run: () => actions.onOpenLeaderboard(),
          },
          {
            id: 'rebirth',
            title: 'Rebirth',
            meta: `${getRebirthMultiplier(s.rebirths).toFixed(2)}× relic income`,
            icon: 'rebirth',
            art: 'ill-rebirth',
            accent: 'var(--cat-rebirth)',
            btnClass: 'sd-btn--purple',
            badge: canRebirth,
            run: () => actions.onOpenRebirth(),
          },
        ];

        if (actions.onTriggerEmote) {
          cards.push({
            id: 'emote',
            title: 'Emote',
            meta: 'Show off in the plaza',
            icon: 'sparkles',
            art: 'ill-emote',
            accent: 'var(--c-danger)',
            btnClass: 'sd-btn--primary',
            btnLabel: 'Emote [G]',
            closeFirst: true,
            run: () => actions.onTriggerEmote?.(),
          });
        }
        if (actions.onToggleMinimap) {
          cards.push({
            id: 'map',
            title: 'Map',
            closeFirst: true,
            meta: 'Show or hide the minimap',
            icon: 'more',
            art: 'ill-map',
            accent: 'var(--cat-misc)',
            btnClass: 'sd-btn--muted',
            btnLabel: 'Toggle Map',
            run: () => actions.onToggleMinimap?.(),
          });
        }

        for (const item of cards) {
          const tile = document.createElement('div');
          tile.className = `modal-card-tile more-card${item.badge ? ' has-alert' : ''}`;
          tile.setAttribute('data-more-item', item.id);
          tile.style.setProperty('--card-accent', item.accent);

          const artWrap = document.createElement('div');
          artWrap.className = 'more-card-art';
          artWrap.appendChild(createIcon(item.art, 'sd-ill'));

          const ribbon = document.createElement('div');
          ribbon.className = 'more-card-ribbon';
          ribbon.appendChild(createIcon('deco-ribbon', 'more-card-ribbon-bg'));
          const title = document.createElement('div');
          title.className = 'modal-tile-title';
          title.textContent = item.title;
          if (item.badge) {
            const sr = document.createElement('span');
            sr.className = 'sr-only';
            sr.textContent = ' (!)';
            title.appendChild(sr);
            const alert = document.createElement('span');
            alert.className = 'more-card-alert';
            alert.setAttribute('aria-hidden', 'true');
            alert.textContent = '!';
            tile.appendChild(alert);
          }
          ribbon.appendChild(title);

          const meta = document.createElement('div');
          meta.className = 'modal-tile-meta';
          meta.textContent = item.meta;
          if (item.id === 'market' && this.blackMarket) {
            const market = this.blackMarket;
            this.panelClock = window.setInterval(()=>{
              meta.textContent = 'Refreshes in '+formatCountdownMmSs(market.getRemainingMs());
            },1000);
          }

          const run = () => {
            if (item.closeFirst) this.close();
            item.run();
          };
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `sd-btn ${item.btnClass} sd-btn--sm sd-btn--wide`;
          btn.append(createIcon(item.icon), document.createTextNode(item.btnLabel ?? 'Open'));
          btn.onclick = run;
          // The whole card is a big tap target; the button stays for keyboard focus.
          tile.addEventListener('click', (e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            run();
          });

          tile.append(artWrap, ribbon, meta, btn);
          grid.appendChild(tile);
        }

        body.appendChild(grid);
      }
    );
  }

  /**
   * V4 AG-2: House Shop Panel (F1–F5 + Wing tabs, Earn/Defend cards, Vault Level bar & rebirth gates).
   */
  openGallery(): void {
    this.openPanel('gallery',{title:'Vault display',icon:'art-build',headerBg:'#087f89'},body=>{
      const {collection:c,pets,sunKeys} = this.store.state;
      const unlocked = trophies(c,sunKeys.length);
      const hints = {sun:'Find a Sun Key', ruby:'Deliver a ruby', crown:'Beat the Warden', runner:'Clear a course', sail:'Clean escapes on all four islands'};
      const choices = document.createElement('section');
      choices.className = 'gallery-options';
      body.append(choices);
      const render = () => {
        choices.innerHTML = '<p>See your display beside the Vault House door. Decorations are free and do not change your stats.</p>';
        const row = (title:string) => {
          const name = document.createElement('h3');
          name.textContent = title;
          const grid = document.createElement('div');
          grid.className = 'gallery-choices';
          choices.append(name,grid);
          return grid;
        };
        const choice = (grid:HTMLElement,label:string,selected:boolean,choose:()=>void,art:string,lock?:string) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('aria-pressed',String(selected && !lock));
          btn.disabled = !!lock;
          btn.innerHTML = lock ? iconHtml('art-lock') : art;
          btn.append(document.createTextNode(label));
          if (lock) {
            const hint = document.createElement('small');
            hint.textContent = lock;
            btn.append(hint);
          }
          btn.onclick = () => {
            choose();
            this.store.notify();
            this.bus.emit('SAVE_REQUESTED',{immediate:true});
            const scroll = body.scrollTop;
            render();
            body.scrollTop = scroll;
          };
          grid.append(btn);
        };
        const seats = row('Furniture');
        for (const id of Object.keys(FURNITURE) as Array<keyof typeof FURNITURE>) {
          choice(seats,FURNITURE[id],c.furniture===id,()=>c.furniture=id,iconHtml(id==='fountain'?'art-gem':id==='sofa'?'art-build':'star'));
        }
        const cups = row('Trophy shelf');
        for (const id of Object.keys(TROPHIES) as Array<keyof typeof TROPHIES>) {
          choice(cups,TROPHIES[id],c.trophy===id,()=>c.trophy=id,
            iconHtml(id==='ruby'?'art-ruby':id==='sun'?'sun-key':id==='runner'?'art-shoe':id==='sail'?'golden-sail':'star'),unlocked[id]?undefined:hints[id]);
        }
        const perch = row(pets.length?'Pet perch · Keeps your equipped team':'Pet perch · Hatch a pet to display it');
        choice(perch,'Empty',!c.pet,()=>c.pet='',iconHtml('close'));
        const seen = new Set<string>();
        for (const p of pets) {
          const pet = PET_BY_ID[p.petId], variant = p.variant ?? (p.isGolden?'golden':'normal');
          const key = p.petId+variant;
          if (!pet || seen.has(key)) continue;
          seen.add(key);
          const shown = pets.some(q=>q.uid===c.pet && q.petId===p.petId && (q.variant ?? 'normal')===variant);
          choice(perch,(variant==='normal'?'':variant+' ')+pet.name,shown,()=>c.pet=p.uid,petPortrait(p.petId,variant));
        }
        const records = document.createElement('div');
        records.className = 'gallery-records';
        records.innerHTML = '<h3>Parkour records</h3><p>Start on the entrance tile and crack the cage. Beat the gold time to earn the reward again.</p>';
        for (const course of [...COURSES].sort((a,b)=>courseRank(a.id).level-courseRank(b.id).level)) {
          const {level,par,reward} = courseRank(course.id);
          const best = c.records[course.id];
          const line = document.createElement('div');
          line.innerHTML = '<b>'+level+' · '+course.name+'</b><span>Gold '+par+'s · '+reward+' coins</span><strong>'+
            (best ? (best<=par?'★ ':'')+best.toFixed(1)+'s':'—')+'</strong>';
          records.append(line);
        }
        choices.append(records);
      };
      render();
    });
  }

  openHouseModal(opts: HouseShopOptions): void {
    const readHouse = (): HouseTiers => opts.getHouse?.() ?? opts.house ?? {};
    let activeFloor = Math.max(1, opts.initialFloor ?? Math.max(1, topFloor(readHouse())));

    this.openPanel(
      'house_shop',
      { title: 'Vault House', icon: 'art-build', art: 'ill-vault-house', headerBg: 'var(--c-primary)' },
      (body) => {
        const summaryBar = document.createElement('div');
        summaryBar.className = 'house-vault-summary';

        const tabs = document.createElement('div');
        tabs.className = 'modal-tabs house-floor-tabs';

        const content = document.createElement('div');
        const gallery = document.createElement('button');
        gallery.className = 'sd-btn sd-btn--cash gallery-open';
        gallery.textContent = 'Customize display · Parkour records';
        gallery.onclick = () => this.openGallery();
        body.append(summaryBar, gallery, tabs, content);

        const formatEffect = (kind: RoomEffectKind, amount: number, curTier: number): string => {
          const curTotal = amount * curTier;
          if (kind === 'income') {
            return `+${Math.round(amount * 100)}% All Income/tier (Now +${Math.round(curTotal * 100)}%)`;
          }
          if (kind === 'deposit') {
            return `+${amount}s Deposit Bonus/tier (Now +${curTotal}s)`;
          }
          if (kind === 'lock') {
            return `+${amount}s Base Lock/tier (Now +${curTotal}s)`;
          }
          return `+${Math.round(amount * 100)}% Raid Repel/tier (Now ${Math.round(curTotal * 100)}%)`;
        };

        const render = () => {
          const house = readHouse();
          const rebirths = this.store.state.rebirths ?? 0;
          const cash = this.store.state.cash ?? 0;
          const bonuses = houseBonuses(house, rebirths);
          const lvl = vaultLevel(house);
          const step = lvl % MILESTONE_EVERY;
          const nextMs = Math.floor(lvl / MILESTONE_EVERY + 1) * MILESTONE_EVERY;

          summaryBar.innerHTML = '';
          const lvRow = document.createElement('div');
          lvRow.className = 'house-vault-row';
          const lvTitle = document.createElement('span');
          lvTitle.className = 'house-vault-title';
          lvTitle.textContent = `Vault Level ${lvl}`;
          const msHint = document.createElement('span');
          msHint.className = 'house-vault-ms';
          msHint.textContent = `Milestone ★ Lv ${nextMs} (+${Math.round(MILESTONE_INCOME * 100)}% Income)`;
          lvRow.append(lvTitle, msHint);

          const track = document.createElement('div');
          track.className = 'hud-vault-track';
          const fill = document.createElement('div');
          fill.className = 'hud-vault-fill';
          fill.style.width = `${Math.round((step / MILESTONE_EVERY) * 100)}%`;
          track.appendChild(fill);
          for (let i = 1; i < MILESTONE_EVERY; i++) {
            const tick = document.createElement('span');
            tick.className = 'hud-vault-tick';
            tick.style.left = `${(i / MILESTONE_EVERY) * 100}%`;
            track.appendChild(tick);
          }

          const bonusRow = document.createElement('div');
          bonusRow.className = 'house-vault-bonuses';
          bonusRow.textContent =
            `Income ${bonuses.incomeMult.toFixed(2)}× · Deposit +${bonuses.depositSec}s · Lock ${bonuses.lockSec}s · Resist ${Math.round(bonuses.resist * 100)}%`;

          summaryBar.append(lvRow, track, bonusRow);

          const maxShownFloor = Math.max(NAMED_FLOORS + 1, topFloor(house) + 1);
          tabs.innerHTML = '';
          for (let f = 1; f <= maxShownFloor; f++) {
            const def = floorDef(f);
            const unlocked = isFloorUnlocked(house, f, rebirths);
            const tab = document.createElement('button');
            tab.type = 'button';
            tab.className = `modal-tab house-floor-tab${activeFloor === f ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}`;
            tab.setAttribute('data-floor', String(f));
            tab.textContent = def.isWing ? `W${f - NAMED_FLOORS}` : `F${f}`;
            if (!unlocked) {
              tab.title = rebirths < def.rebirthReq ? `Rebirth ${def.rebirthReq}` : `Unlock F${f - 1} first`;
            }
            tab.addEventListener('click', () => {
              activeFloor = f;
              render();
            });
            tabs.appendChild(tab);
          }

          const def = floorDef(activeFloor);
          const unlocked = isFloorUnlocked(house, activeFloor, rebirths);
          content.innerHTML = '';

          const floorHeader = document.createElement('div');
          floorHeader.className = 'house-floor-head';
          const floorName = document.createElement('span');
          floorName.className = 'house-floor-name';
          floorName.textContent = def.isWing ? def.name : `Floor ${def.id} · ${def.name}`;
          floorHeader.appendChild(floorName);

          if (!unlocked) {
            const gate = document.createElement('span');
            gate.className = 'house-floor-lock-pill';
            gate.append(
              createIcon('art-lock'),
              document.createTextNode(
                rebirths < def.rebirthReq ? `Rebirth ${def.rebirthReq}` : `Need F${activeFloor - 1} T1`
              )
            );
            floorHeader.appendChild(gate);
          }
          content.appendChild(floorHeader);

          const grid = document.createElement('div');
          grid.className = 'modal-grid house-room-grid';

          for (const room of def.rooms) {
            const curTier = tierOf(house, activeFloor, room.index);
            const maxed = curTier >= MAX_TIER;
            const nextTier = Math.min(MAX_TIER, curTier + 1);
            const cost = maxed ? 0 : roomTierCost(activeFloor, room.index, nextTier);
            const eff = roomTierEffect(activeFloor, room.index);
            const affordable = unlocked && !maxed && cash >= cost;

            const tile = document.createElement('div');
            tile.className = `modal-card-tile house-room-card${opts.focusRoom === room.index ? ' is-focused' : ''}${curTier > 0 ? ' has-built' : ''}`;
            tile.setAttribute('data-room', `${activeFloor}_${room.index}`);

            const top = document.createElement('div');
            top.className = 'house-room-top';

            const tag = document.createElement('span');
            tag.className = `house-role-tag house-role--${room.role}`;
            tag.append(
              createIcon(room.role === 'earn' ? 'art-cash' : 'art-shield'),
              document.createTextNode(room.role === 'earn' ? 'Earn' : 'Defend')
            );

            const tierLabel = document.createElement('span');
            tierLabel.className = 'house-tier-badge';
            const curName = curTier > 0 ? TIER_NAMES[curTier - 1]! : 'Empty';
            const nextName = maxed ? 'MAX' : TIER_NAMES[curTier]!;
            tierLabel.textContent = maxed ? `${curName} · MAX` : `${curName} → ${nextName}`;
            top.append(tag, tierLabel);

            const title = document.createElement('div');
            title.className = 'modal-tile-title';
            title.textContent = room.name;

            const pips = document.createElement('div');
            pips.className = 'house-tier-pips';
            for (let t = 1; t <= MAX_TIER; t++) {
              const pip = document.createElement('span');
              pip.className = `house-tier-pip house-tier-pip--t${t}${t <= curTier ? ' is-owned' : ''}`;
              pip.title = TIER_NAMES[t - 1]!;
              pips.appendChild(pip);
            }

            const effectEl = document.createElement('div');
            effectEl.className = 'modal-tile-meta house-room-effect';
            effectEl.textContent = formatEffect(eff.kind, eff.amount, curTier);

            const btn = document.createElement('button');
            btn.type = 'button';
            if (!unlocked) {
              btn.className = 'sd-btn sd-btn--muted sd-btn--sm sd-btn--wide';
              btn.append(
                createIcon('art-lock', 'sd-price-icon'),
                document.createTextNode(
                  rebirths < def.rebirthReq ? `Rebirth ${def.rebirthReq}` : `Need F${activeFloor - 1}`
                )
              );
              btn.disabled = true;
            } else if (maxed) {
              btn.className = 'sd-btn sd-btn--cash sd-btn--sm sd-btn--wide';
              btn.append(createIcon('art-check'), document.createTextNode('Maxed (Neon)'));
              btn.disabled = true;
            } else {
              setPriceButton(btn, formatCash(cost), affordable);
              btn.addEventListener('click', async () => {
                if (this.store.state.cash < cost) {
                  this.triggerInsufficientShake(btn, `Need ${formatCash(Math.max(1, cost - this.store.state.cash))}!`);
                  return;
                }
                const wasFloorComplete = floorComplete(readHouse(), activeFloor, 1);
                const result = await opts.onBuyRoom(activeFloor, room.index);
                const ok = typeof result === 'boolean' ? result : result.ok;
                if (!ok) {
                  this.triggerInsufficientShake(btn, 'Locked!');
                  return;
                }
                this.triggerPurchaseFeedback(btn, `${room.name} → ${TIER_NAMES[nextTier - 1]}!`, '#2fa4ff');
                if (!wasFloorComplete && floorComplete(readHouse(), activeFloor, 1)) {
                  opts.onCelebrateFloor?.(activeFloor);
                }
                render();
              });
            }

            tile.append(top, title, pips, effectEl, btn);
            grid.appendChild(tile);
          }

          content.appendChild(grid);
        };

        render();
      }
    );
  }
}
