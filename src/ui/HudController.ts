import type { EventBus } from '../core/EventBus';
import { GADGETS, GADGET_BY_ID } from '../data/gadgetConfig';
import { MUTATIONS, RARITY_COLORS } from '../data/lootConfig';
import {
  getCarryUpgradeFromPads,
  getNextRebirthCost,
  getRebirthMultiplier,
  isPadAvailable,
  TYCOON_PADS,
} from '../data/tycoonConfig';
import type { GameStore } from '../state/GameStore';
import { getUtcDayKey } from '../systems/DailyChestSystem';
import { createIcon, type IconName } from './icons';

export function formatCash(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '$0';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${Math.floor(value)}`;
}

export interface HudActions {
  onOpenShop: () => void;
  onOpenPets: () => void;
  onOpenQuests: () => void;
  onOpenRebirth: () => void;
  onOpenSettings: () => void;
  onOpenDaily?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenMarket?: () => void;
  onTriggerInteract: () => void;
  onTriggerEmote?: () => void;
}

export interface HudObjective {
  label: string;
  progress: number;
  text: string;
}

export class HudController {
  private cashChip: HTMLDivElement;
  private cashEl: HTMLSpanElement;
  private rateEl: HTMLSpanElement;
  private subCurrencyEl: HTMLDivElement;
  private marketChipEl: HTMLButtonElement;
  private boostBadgeEl: HTMLSpanElement;

  private objectiveLabelEl: HTMLSpanElement;
  private objectivePctEl: HTMLSpanElement;
  private objectiveFillEl: HTMLDivElement;

  private shopDotEl: HTMLSpanElement;
  private petsDotEl: HTMLSpanElement;
  private questsDotEl: HTMLSpanElement;
  private rebirthDotEl: HTMLSpanElement;
  private dailyDotEl: HTMLSpanElement;

  private wardenVignette: HTMLDivElement;
  private screenFlashEl: HTMLDivElement;
  private alertBanner: HTMLDivElement;

  private lootCard: HTMLDivElement;
  private lootRarityEl: HTMLSpanElement;
  private lootNameEl: HTMLSpanElement;
  private lootMetaEl: HTMLDivElement;

  private gadgetCard: HTMLDivElement;
  private gadgetNameEl: HTMLDivElement;
  private gadgetCdEl: HTMLDivElement;
  private promptBtn: HTMLButtonElement;
  private minimapChip: HTMLDivElement;
  private minimapPlayerDot: HTMLDivElement;
  private minimapHomeArrow: HTMLDivElement;

  private displayedCash = 0;
  private lastKnownCash = -1;
  private bounceTimer = 0;
  private customObjective: HudObjective | null = null;
  private questHasClaimable = false;

  constructor(
    root: HTMLElement,
    private store: GameStore,
    private bus: EventBus,
    private actions: HudActions
  ) {
    const hud = document.createElement('div');
    hud.className = 'hud-shell';

    // Top bar: Left Cash | Center Objective | Right Settings
    const topBar = document.createElement('div');
    topBar.className = 'hud-top-bar';

    const leftTop = document.createElement('div');
    leftTop.className = 'hud-left-top';

    this.cashChip = document.createElement('div');
    this.cashChip.className = 'hud-cash-chip';
    const coinWrap = document.createElement('span');
    coinWrap.className = 'hud-cash-icon';
    coinWrap.appendChild(createIcon('coin'));

    const cashStack = document.createElement('div');
    cashStack.className = 'hud-cash-stack';
    this.cashEl = document.createElement('span');
    this.cashEl.className = 'hud-cash-val';
    this.rateEl = document.createElement('span');
    this.rateEl.className = 'hud-rate-val';
    cashStack.append(this.cashEl, this.rateEl);
    this.cashChip.append(coinWrap, cashStack);

    this.subCurrencyEl = document.createElement('div');
    this.subCurrencyEl.className = 'hud-sub-currencies';

    this.marketChipEl = document.createElement('button');
    this.marketChipEl.type = 'button';
    this.marketChipEl.className = 'sd-btn sd-btn--purple sd-btn--sm hud-market-chip';
    this.marketChipEl.textContent = 'Market 5:00';
    this.marketChipEl.addEventListener('click', () => this.actions.onOpenMarket?.());

    this.boostBadgeEl = document.createElement('span');
    this.boostBadgeEl.className = 'hud-boost-chip hidden';

    leftTop.append(this.cashChip, this.subCurrencyEl, this.marketChipEl, this.boostBadgeEl);

    // Objective chip
    const objectiveWrap = document.createElement('div');
    objectiveWrap.className = 'hud-objective-wrap';
    const objectiveChip = document.createElement('div');
    objectiveChip.className = 'hud-objective-chip';

    const objRow = document.createElement('div');
    objRow.className = 'hud-objective-row';
    const objLabelWrap = document.createElement('span');
    objLabelWrap.className = 'hud-objective-label';
    objLabelWrap.appendChild(createIcon('star'));
    this.objectiveLabelEl = document.createElement('span');
    objLabelWrap.appendChild(this.objectiveLabelEl);

    this.objectivePctEl = document.createElement('span');
    this.objectivePctEl.className = 'hud-objective-pct';
    objRow.append(objLabelWrap, this.objectivePctEl);

    const objBar = document.createElement('div');
    objBar.className = 'hud-objective-bar';
    this.objectiveFillEl = document.createElement('div');
    this.objectiveFillEl.className = 'hud-objective-fill';
    objBar.appendChild(this.objectiveFillEl);
    objectiveChip.append(objRow, objBar);
    objectiveWrap.appendChild(objectiveChip);

    // Top-right Controls (Buttons + Minimap Compass Chip)
    const rightCol = document.createElement('div');
    rightCol.className = 'hud-right-col';

    const topRight = document.createElement('div');
    topRight.className = 'hud-right-top';

    const dailyBtn = document.createElement('button');
    dailyBtn.type = 'button';
    dailyBtn.className = 'sd-btn sd-btn--gold hud-top-btn hud-daily-btn';
    dailyBtn.setAttribute('aria-label', 'Daily Chest');
    dailyBtn.title = 'Daily Reward';
    dailyBtn.appendChild(createIcon('gift'));
    this.dailyDotEl = document.createElement('span');
    this.dailyDotEl.className = 'hud-rail-dot hidden';
    this.dailyDotEl.textContent = '!';
    dailyBtn.appendChild(this.dailyDotEl);
    dailyBtn.addEventListener('click', () => this.actions.onOpenDaily?.());

    const lbBtn = document.createElement('button');
    lbBtn.type = 'button';
    lbBtn.className = 'sd-btn sd-btn--muted hud-top-btn hud-lb-btn';
    lbBtn.setAttribute('aria-label', 'Leaderboard');
    lbBtn.title = 'Arena Rankings';
    lbBtn.appendChild(createIcon('trophy'));
    lbBtn.addEventListener('click', () => this.actions.onOpenLeaderboard?.());

    const rebirthTopBtn = document.createElement('button');
    rebirthTopBtn.type = 'button';
    rebirthTopBtn.className = 'sd-btn sd-btn--purple hud-top-btn hud-rebirth-btn';
    rebirthTopBtn.setAttribute('aria-label', 'Rebirth');
    rebirthTopBtn.title = 'Rebirth Portal';
    rebirthTopBtn.appendChild(createIcon('rebirth'));
    this.rebirthDotEl = document.createElement('span');
    this.rebirthDotEl.className = 'hud-rail-dot hidden';
    this.rebirthDotEl.textContent = '!';
    rebirthTopBtn.appendChild(this.rebirthDotEl);
    rebirthTopBtn.addEventListener('click', () => this.actions.onOpenRebirth());

    const emoteBtn = document.createElement('button');
    emoteBtn.type = 'button';
    emoteBtn.className = 'sd-btn sd-btn--primary hud-top-btn hud-emote-btn';
    emoteBtn.setAttribute('aria-label', 'Emote');
    emoteBtn.title = 'Wave / Dance [G]';
    emoteBtn.appendChild(createIcon('sparkles'));
    emoteBtn.addEventListener('click', () => this.actions.onTriggerEmote?.());

    topRight.append(dailyBtn, lbBtn, rebirthTopBtn, emoteBtn);

    // Stylized Hub-and-Spokes Minimap / Home Compass Chip
    this.minimapChip = document.createElement('div');
    this.minimapChip.className = 'hud-minimap-chip';
    this.minimapChip.setAttribute('aria-label', 'Arena Minimap');
    const zones = [
      { cls: 'hud-mm-zone hud-mm-z3', title: 'Deep Vault' },
      { cls: 'hud-mm-zone hud-mm-z2', title: 'Laser Hall' },
      { cls: 'hud-mm-zone hud-mm-z1', title: 'The Lobby' },
      { cls: 'hud-mm-zone hud-mm-hub', title: 'Home Plaza' },
      { cls: 'hud-mm-base', title: 'Your Base' },
      { cls: 'hud-mm-tower', title: 'Gold Tower' },
    ];
    for (const z of zones) {
      const el = document.createElement('div');
      el.className = z.cls;
      el.title = z.title;
      this.minimapChip.appendChild(el);
    }
    this.minimapHomeArrow = document.createElement('div');
    this.minimapHomeArrow.className = 'hud-mm-home-arrow hidden';
    this.minimapHomeArrow.title = 'Arrow Home';
    this.minimapPlayerDot = document.createElement('div');
    this.minimapPlayerDot.className = 'hud-mm-player';
    this.minimapChip.append(this.minimapHomeArrow, this.minimapPlayerDot);

    rightCol.append(topRight, this.minimapChip);
    topBar.append(leftTop, objectiveWrap, rightCol);

    // Left rail: 5 round icon buttons (Shop, Pets, Book, Market, Settings)
    const leftRail = document.createElement('div');
    leftRail.className = 'hud-left-rail';

    const shopItem = this.makeRailBtn('Shop', 'shop', 'hud-rail-btn--shop', () => actions.onOpenShop());
    const petsItem = this.makeRailBtn('Pets', 'paw', 'hud-rail-btn--pets', () => actions.onOpenPets());
    const bookItem = this.makeRailBtn('Book', 'book', 'hud-rail-btn--quests', () => actions.onOpenQuests());
    const marketItem = this.makeRailBtn('Market', 'star', 'hud-rail-btn--market', () =>
      (actions.onOpenMarket ?? actions.onOpenShop)()
    );
    const settingsItem = this.makeRailBtn(
      'Settings',
      'settings',
      'hud-rail-btn--settings hud-settings-btn',
      () => actions.onOpenSettings()
    );

    this.shopDotEl = shopItem.dot;
    this.petsDotEl = petsItem.dot;
    this.questsDotEl = bookItem.dot;

    leftRail.append(shopItem.btn, petsItem.btn, bookItem.btn, marketItem.btn, settingsItem.btn);

    // Warden alert vignette + banner
    this.wardenVignette = document.createElement('div');
    this.wardenVignette.className = 'hud-warden-vignette hidden';

    this.screenFlashEl = document.createElement('div');
    this.screenFlashEl.className = 'hud-screen-flash';

    this.alertBanner = document.createElement('div');
    this.alertBanner.className = 'hud-warden-alert hidden';
    this.alertBanner.textContent = 'WARDEN CHASING! RETURN TO HOME PLAZA!';

    // Held loot card
    this.lootCard = document.createElement('div');
    this.lootCard.className = 'hud-loot-card hidden';
    const lootHead = document.createElement('div');
    lootHead.className = 'hud-loot-head';
    this.lootRarityEl = document.createElement('span');
    this.lootRarityEl.className = 'hud-loot-rarity';
    this.lootNameEl = document.createElement('span');
    this.lootNameEl.className = 'hud-loot-name';
    lootHead.append(this.lootRarityEl, this.lootNameEl);

    this.lootMetaEl = document.createElement('div');
    this.lootMetaEl.className = 'hud-loot-meta';
    const lootHint = document.createElement('div');
    lootHint.className = 'hud-loot-hint';
    lootHint.textContent = 'Carry back to a Base Pedestal!';
    this.lootCard.append(lootHead, this.lootMetaEl, lootHint);

    // Desktop gadget badge
    this.gadgetCard = document.createElement('div');
    this.gadgetCard.className = 'hud-gadget-card';
    this.gadgetNameEl = document.createElement('div');
    this.gadgetNameEl.className = 'hud-gadget-name';
    this.gadgetCdEl = document.createElement('div');
    this.gadgetCdEl.className = 'hud-gadget-cd';
    this.gadgetCard.append(this.gadgetNameEl, this.gadgetCdEl);

    // Context interact prompt
    this.promptBtn = document.createElement('button');
    this.promptBtn.type = 'button';
    this.promptBtn.className = 'sd-btn sd-btn--gold hud-interact-prompt hidden';
    this.promptBtn.addEventListener('click', () => this.actions.onTriggerInteract());

    hud.append(
      this.wardenVignette,
      this.screenFlashEl,
      topBar,
      leftRail,
      this.alertBanner,
      this.lootCard,
      this.gadgetCard,
      this.promptBtn
    );
    root.appendChild(hud);

    this.store.subscribe(() => this.render());
    this.bus.on('WARDEN_STATE_CHANGED', () => this.render());
    this.bus.on('LOOT_PICKED_UP', ({ loot }) => {
      if (loot.rarity === 'mythic') this.triggerScreenFlash();
    });
  }

  triggerScreenFlash(): void {
    this.screenFlashEl.classList.remove('is-flashing');
    void this.screenFlashEl.offsetWidth;
    this.screenFlashEl.classList.add('is-flashing');
  }

  setContextPrompt(label: string | null): void {
    if (!label) {
      this.promptBtn.classList.add('hidden');
      return;
    }
    this.promptBtn.textContent = label;
    this.promptBtn.classList.remove('hidden');
  }

  setObjectiveOverride(objective: HudObjective | null): void {
    this.customObjective = objective;
    this.renderObjective();
  }

  setQuestDot(claimable: boolean): void {
    this.questHasClaimable = claimable;
    this.questsDotEl.classList.toggle('hidden', !claimable);
  }

  setMarketCountdown(label: string): void {
    this.marketChipEl.textContent = `Market ${label}`;
  }

  /** Smoothly counts displayed cash upward & animates counter bounce on gain. */
  tickVisual(dt: number): void {
    const target = this.store.state.cash;
    if (Math.abs(target - this.displayedCash) > 0.5) {
      if (target < this.displayedCash) {
        this.displayedCash = target;
      } else {
        this.displayedCash += (target - this.displayedCash) * Math.min(1, dt * 12);
        if (Math.abs(target - this.displayedCash) < 1) {
          this.displayedCash = target;
        }
      }
      this.cashEl.textContent = formatCash(this.displayedCash);
    }
    if (this.bounceTimer > 0) {
      this.bounceTimer = Math.max(0, this.bounceTimer - dt);
      if (this.bounceTimer === 0) {
        this.cashChip.classList.remove('is-bouncing');
      }
    }
  }

  updateMinimap(playerX: number, playerZ: number, carryingLoot: boolean): void {
    const leftPct = Math.max(4, Math.min(96, ((playerX + 112) / 160) * 100));
    const topPct = Math.max(4, Math.min(96, ((playerZ + 76) / 136) * 100));
    this.minimapPlayerDot.style.left = `${leftPct.toFixed(1)}%`;
    this.minimapPlayerDot.style.top = `${topPct.toFixed(1)}%`;

    if (carryingLoot) {
      const dx = 0 - playerX;
      const dz = 33 - playerZ;
      const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
      this.minimapHomeArrow.classList.remove('hidden');
      this.minimapHomeArrow.style.left = `${leftPct.toFixed(1)}%`;
      this.minimapHomeArrow.style.top = `${topPct.toFixed(1)}%`;
      this.minimapHomeArrow.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(0)}deg)`;
    } else {
      this.minimapHomeArrow.classList.add('hidden');
    }
  }

  triggerCashPop(): void {
    this.bounceTimer = 0.18;
    this.cashChip.classList.add('is-bouncing');
  }

  render(): void {
    const s = this.store.state;
    if (this.lastKnownCash < 0 || s.cash < this.displayedCash) {
      this.displayedCash = s.cash;
    } else if (s.cash > this.lastKnownCash) {
      this.triggerCashPop();
    }
    this.lastKnownCash = s.cash;

    this.cashEl.textContent = formatCash(this.displayedCash);
    this.rateEl.textContent = `+${formatCash(this.store.cashPerSec)}/s`;
    this.subCurrencyEl.textContent = `Coins: ${s.coins} · Diamonds: ${s.diamonds}`;

    // Boost & Golden Hour timer chip (shown only while active)
    const boostParts: string[] = [];
    let boostIcon: IconName = 'bolt';
    if (this.store.goldenHourRemaining > 0) {
      boostIcon = 'star';
      boostParts.push(`GOLDEN HOUR ${Math.ceil(this.store.goldenHourRemaining)}s · 2× LUCK`);
    }
    if (this.store.tempBoost.cashBoostRemaining > 0) {
      boostParts.push(`2× CASH ${Math.ceil(this.store.tempBoost.cashBoostRemaining)}s`);
    } else if (this.store.tempBoost.vipTrialRemaining > 0) {
      if (this.store.goldenHourRemaining <= 0) boostIcon = 'crown';
      boostParts.push(`VIP ${Math.ceil(this.store.tempBoost.vipTrialRemaining)}s`);
    }
    if (boostParts.length > 0) {
      this.boostBadgeEl.innerHTML = '';
      this.boostBadgeEl.append(createIcon(boostIcon), document.createTextNode(boostParts.join(' · ')));
      this.boostBadgeEl.classList.remove('hidden');
    } else {
      this.boostBadgeEl.classList.add('hidden');
    }

    const dailyAvailable = s.dailyChest.lastClaimDay !== getUtcDayKey();
    this.dailyDotEl.classList.toggle('hidden', !dailyAvailable);

    // Left rail alert dots
    const canBuyGadget = GADGETS.some(
      (g) => !s.unlockedGadgets.includes(g.id) && s.cash >= g.cost
    );
    this.shopDotEl.classList.toggle('hidden', !canBuyGadget);

    const petCounts = new Map<string, number>();
    for (const p of s.pets) {
      if (!p.isGolden) petCounts.set(p.petId, (petCounts.get(p.petId) ?? 0) + 1);
    }
    const canFusePet = Array.from(petCounts.values()).some((c) => c >= 3);
    this.petsDotEl.classList.toggle('hidden', !canFusePet);

    this.questsDotEl.classList.toggle('hidden', !this.questHasClaimable);

    const nextRebirthCost = getNextRebirthCost(s.rebirths);
    this.rebirthDotEl.classList.toggle('hidden', s.cash < nextRebirthCost);

    this.renderObjective();

    // Warden alert
    const chasing = this.store.wardenState === 'CHASE' || this.store.wardenState === 'ALERT';
    this.wardenVignette.classList.toggle('hidden', !chasing);
    this.alertBanner.classList.toggle('hidden', !chasing);

    // Held loot card
    const held = this.store.heldLoot;
    if (held) {
      this.lootCard.classList.remove('hidden');
      const rarityColor = RARITY_COLORS[held.rarity];
      this.lootCard.style.borderColor = rarityColor;
      this.lootRarityEl.style.background = rarityColor;
      this.lootRarityEl.textContent = held.rarity.toUpperCase();

      const mut = held.mutation !== 'normal' ? `[${MUTATIONS[held.mutation].label.toUpperCase()}] ` : '';
      this.lootNameEl.textContent = `${mut}${held.name}`;
      this.lootNameEl.style.color = rarityColor;

      const carryUpgrade = getCarryUpgradeFromPads(s.unlockedPads);
      const carryFactor = Math.max(0.45, 1 - held.weight * (1 - carryUpgrade));
      const speedPenaltyPct = Math.round((1 - carryFactor) * 100);
      this.lootMetaEl.textContent = `+${formatCash(held.effectiveCashPerSec)}/s when placed · −${speedPenaltyPct}% speed`;
    } else {
      this.lootCard.classList.add('hidden');
    }

    // Active gadget
    const activeId = this.store.getActiveGadget();
    if (activeId) {
      const cfg = GADGET_BY_ID[activeId];
      this.gadgetNameEl.textContent = `${cfg.name} [E / Shift]`;
      this.gadgetCdEl.textContent =
        this.store.gadgetCooldownRemaining > 0
          ? `Cooldown ${this.store.gadgetCooldownRemaining.toFixed(1)}s`
          : 'READY';
      this.gadgetCard.style.borderColor = cfg.badgeColor;
    } else {
      this.gadgetNameEl.textContent = 'No Gadget Equipped';
      this.gadgetCdEl.textContent = 'Buy in Shop';
      this.gadgetCard.style.borderColor = 'var(--panel-stroke)';
    }
  }

  private renderObjective(): void {
    if (this.customObjective) {
      const pct = Math.max(0, Math.min(1, this.customObjective.progress));
      this.objectiveLabelEl.textContent = this.customObjective.label;
      this.objectivePctEl.textContent = this.customObjective.text;
      this.objectiveFillEl.style.width = `${Math.round(pct * 100)}%`;
      return;
    }

    const s = this.store.state;
    if (this.store.heldLoot) {
      this.objectiveLabelEl.textContent = 'Bring relic home to a Pedestal!';
      this.objectivePctEl.textContent = '1/1';
      this.objectiveFillEl.style.width = '100%';
      return;
    }

    if (s.pedestals.length === 0) {
      this.objectiveLabelEl.textContent = 'Grab a relic in The Lobby';
      this.objectivePctEl.textContent = '0/1';
      this.objectiveFillEl.style.width = '12%';
      return;
    }

    const nextPad = TYCOON_PADS.find((p) => isPadAvailable(p.id, s.unlockedPads));
    if (nextPad) {
      const ratio = Math.max(0, Math.min(1, s.cash / nextPad.cost));
      this.objectiveLabelEl.textContent = `Save ${formatCash(nextPad.cost)} for ${nextPad.label}`;
      this.objectivePctEl.textContent = `${Math.round(ratio * 100)}%`;
      this.objectiveFillEl.style.width = `${Math.round(ratio * 100)}%`;
      return;
    }

    const rebirthCost = getNextRebirthCost(s.rebirths);
    const nextMult = getRebirthMultiplier(s.rebirths + 1);
    const ratio = Math.max(0, Math.min(1, s.cash / rebirthCost));
    this.objectiveLabelEl.textContent = `Rebirth for ${nextMult.toFixed(2)}× cash`;
    this.objectivePctEl.textContent = `${Math.round(ratio * 100)}%`;
    this.objectiveFillEl.style.width = `${Math.round(ratio * 100)}%`;
  }

  private makeRailBtn(
    label: string,
    icon: IconName,
    colorClass: string,
    onClick: () => void
  ): { btn: HTMLButtonElement; dot: HTMLSpanElement } {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hud-rail-btn ${colorClass}`;
    btn.setAttribute('aria-label', label);

    const iconEl = createIcon(icon);
    const textEl = document.createElement('span');
    textEl.className = 'hud-rail-label';
    textEl.textContent = label;

    const dot = document.createElement('span');
    dot.className = 'hud-rail-dot hidden';
    dot.textContent = '!';

    btn.append(iconEl, textEl, dot);
    btn.addEventListener('click', () => {
      btn.classList.remove('is-bouncing');
      void btn.offsetWidth;
      btn.classList.add('is-bouncing');
      onClick();
    });
    return { btn, dot };
  }
}
