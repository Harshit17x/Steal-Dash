import type { EventBus } from '../core/EventBus';
import { GADGETS, GADGET_BY_ID } from '../data/gadgetConfig';
import { MUTATIONS, RARITY_COLORS } from '../data/lootConfig';
import { getDisplayedSpeed } from '../data/speedConfig';
import {
  getCarryUpgradeFromPads,
  getNextRebirthCost,
  getRebirthMultiplier,
  isPadAvailable,
  TYCOON_PADS,
} from '../data/tycoonConfig';
import { MILESTONE_EVERY, MILESTONE_INCOME } from '../data/baseTierConfig';
import type { GameStore } from '../state/GameStore';
import { getUtcDayKey } from '../systems/DailyChestSystem';
import { rarityGem } from './art';
import { createIcon, type IconName } from './icons';

export function formatCash(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '$0';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${Math.floor(value)}`;
}

export interface HudActions {
  isSurplus?: () => boolean;
  petCarryBonus?: () => number;
  onOpenShop: () => void;
  onOpenPets: () => void;
  onOpenQuests: () => void;
  onOpenRebirth: () => void;
  onOpenSettings: () => void;
  onOpenDaily?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenMarket?: () => void;
  onOpenShoes?: () => void;
  onOpenMore?: () => void;
  onTriggerInteract: () => void;
  onTriggerEmote?: () => void;
}

export interface NightCycleDisplay {
  phase: 'day' | 'night';
  remaining: number;
}

export interface HudObjective {
  label: string;
  progress: number;
  text: string;
}

export interface HudGoalLine {
  id: string;
  tier: 'short' | 'mid' | 'long';
  label: string;
  progress: number;
  costText: string;
  affordable?: boolean;
  onSelect?: () => void;
}

export class HudController {
  private cashChip: HTMLDivElement;
  private cashEl: HTMLSpanElement;
  private rateEl: HTMLSpanElement;
  private displayedRate = -1;
  private subCurrencyEl: HTMLDivElement;
  private coinsValEl: HTMLSpanElement;
  private diamondsValEl: HTMLSpanElement;
  private marketChipEl: HTMLButtonElement;
  private boostBadgeEl: HTMLSpanElement;
  private speedChipEl: HTMLButtonElement;
  private speedValEl: HTMLSpanElement;
  private nightChipEl: HTMLDivElement;
  private nightLabelEl: HTMLSpanElement;
  private nightIconWrap: HTMLSpanElement;
  private lastNightPhase: 'day' | 'night' = 'day';

  private objectiveWrap: HTMLDivElement;
  private objectiveLabelEl: HTMLSpanElement;
  private objectivePctEl: HTMLSpanElement;
  private objectiveFillEl: HTMLDivElement;

  private topRightEl: HTMLDivElement;
  private settingsBtnEl: HTMLButtonElement;
  private goalStackEl: HTMLDivElement;
  private vaultBarEl: HTMLButtonElement;
  private vaultLevelValEl: HTMLSpanElement;
  private vaultFillEl: HTMLDivElement;
  private vaultMilestoneTagEl: HTMLSpanElement;
  private vaultTooltipEl: HTMLDivElement;

  private moreDotEl: HTMLSpanElement;
  private petsDotEl: HTMLSpanElement;

  private wardenVignette: HTMLDivElement;
  private speedLinesEl: HTMLDivElement;
  private speedLinesTimer = 0;
  private screenFlashEl: HTMLDivElement;
  private alertBanner: HTMLDivElement;

  private lootCard: HTMLDivElement;
  private lootRarityEl: HTMLSpanElement;
  private lootNameEl: HTMLSpanElement;
  private lootMetaEl: HTMLDivElement;
  private lootHint = document.createElement('div');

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

    // Top bar: Transient Objective Center (Tutorial) | Top-Right Night Timer + Settings (+ Minimap hidden toggle)
    const topBar = document.createElement('div');
    topBar.className = 'hud-top-bar';

    // Bottom-Left Primary Cluster: Speed chip stacked cleanly above Cash chip
    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'hud-bottom-left';

    this.cashChip = document.createElement('div');
    this.cashChip.className = 'hud-cash-chip hud-primary-item';
    this.cashChip.setAttribute('aria-label', 'Cash');
    const coinWrap = document.createElement('span');
    coinWrap.className = 'hud-cash-icon';
    coinWrap.appendChild(createIcon('art-cash'));

    const cashStack = document.createElement('div');
    cashStack.className = 'hud-cash-stack';
    this.cashEl = document.createElement('span');
    this.cashEl.className = 'hud-cash-val';

    const rateRow = document.createElement('span');
    rateRow.className = 'hud-rate-row';
    this.rateEl = document.createElement('span');
    this.rateEl.className = 'hud-rate-val';
    rateRow.append(createIcon('art-cps', 'hud-rate-icon'), this.rateEl);

    // Coins / Diamonds as icon + number; hidden labels keep the readable text
    // ("Coins: 42 · Diamonds: 3") for screen readers.
    this.subCurrencyEl = document.createElement('div');
    this.subCurrencyEl.className = 'hud-sub-currencies';
    const srText = (text: string) => {
      const el = document.createElement('span');
      el.className = 'sr-only';
      el.textContent = text;
      return el;
    };
    this.coinsValEl = document.createElement('span');
    this.coinsValEl.className = 'hud-sub-val';
    this.diamondsValEl = document.createElement('span');
    this.diamondsValEl.className = 'hud-sub-val';
    const coinsGroup = document.createElement('span');
    coinsGroup.className = 'hud-sub-item';
    coinsGroup.append(createIcon('art-coin'), srText('Coins: '), this.coinsValEl);
    const gemsGroup = document.createElement('span');
    gemsGroup.className = 'hud-sub-item';
    gemsGroup.append(srText(' · Diamonds: '), createIcon('art-gem'), this.diamondsValEl);
    this.subCurrencyEl.append(coinsGroup, gemsGroup);

    cashStack.append(this.cashEl, rateRow, this.subCurrencyEl);
    this.cashChip.append(coinWrap, cashStack);

    // Market countdown kept off-screen/accessible via More drawer
    this.marketChipEl = document.createElement('button');
    this.marketChipEl.type = 'button';
    this.marketChipEl.className = 'sd-btn sd-btn--purple sd-btn--sm hud-market-chip hidden';
    this.marketChipEl.textContent = 'Market 5:00';
    this.marketChipEl.addEventListener('click', () => this.actions.onOpenMarket?.());

    this.boostBadgeEl = document.createElement('span');
    this.boostBadgeEl.className = 'hud-boost-chip hidden';

    // Objective chip (shown only while Tutorial / customObjective is active)
    this.objectiveWrap = document.createElement('div');
    this.objectiveWrap.className = 'hud-objective-wrap hidden';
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
    this.objectiveWrap.appendChild(objectiveChip);

    // Top-right Controls: Night Timer + Settings Cog (+ Minimap toggled off by default)
    const rightCol = document.createElement('div');
    rightCol.className = 'hud-right-col';

    const topRight = document.createElement('div');
    topRight.className = 'hud-right-top';
    this.topRightEl = topRight;

    this.nightChipEl = document.createElement('div');
    this.nightChipEl.className = 'hud-night-chip hud-primary-item';
    this.nightChipEl.setAttribute('aria-label', 'Day Night Timer');
    this.nightIconWrap = document.createElement('span');
    this.nightIconWrap.className = 'hud-night-icon';
    this.nightIconWrap.appendChild(createIcon('art-sun'));
    this.nightLabelEl = document.createElement('span');
    this.nightLabelEl.className = 'hud-night-label';
    this.nightLabelEl.textContent = 'DAY';
    this.nightChipEl.append(this.nightIconWrap, this.nightLabelEl);

    const settingsBtn = document.createElement('button');
    this.settingsBtnEl = settingsBtn;
    settingsBtn.type = 'button';
    settingsBtn.className = 'hud-top-btn hud-settings-btn hud-primary-item';
    settingsBtn.setAttribute('aria-label', 'Settings');
    settingsBtn.title = 'Settings';
    settingsBtn.appendChild(createIcon('art-cog'));
    settingsBtn.addEventListener('click', () => actions.onOpenSettings());

    topRight.append(this.nightChipEl, settingsBtn);

    // Stylized Hub-and-Spokes Minimap (hidden by default; toggled via More drawer)
    this.minimapChip = document.createElement('div');
    this.minimapChip.className = 'hud-minimap-chip hidden';
    this.minimapChip.setAttribute('aria-label', 'Arena Minimap');
    const zones = [
      { cls: 'hud-mm-zone hud-mm-z3', title: 'Deep Vault' },
      { cls: 'hud-mm-zone hud-mm-z2', title: 'Laser Hall' },
      { cls: 'hud-mm-zone hud-mm-z1', title: 'Gold Bank' },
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
    topBar.append(this.objectiveWrap, rightCol);

    // Left rail: Compact 2-button action cluster (More/Bag with "!" badge, Pets)
    const leftRail = document.createElement('div');
    leftRail.className = 'hud-left-rail';

    const moreItem = this.makeRailBtn('More', 'art-bag', 'hud-rail-btn--more hud-primary-item', () =>
      (actions.onOpenMore ?? actions.onOpenShop)()
    );
    const petsItem = this.makeRailBtn('Pets', 'art-paw', 'hud-rail-btn--pets hud-primary-item', () =>
      actions.onOpenPets()
    );

    this.moreDotEl = moreItem.dot;
    this.petsDotEl = petsItem.dot;

    leftRail.append(moreItem.btn, petsItem.btn);

    // Warden alert vignette + banner
    this.wardenVignette = document.createElement('div');
    this.wardenVignette.className = 'hud-warden-vignette hidden';

    this.speedLinesEl = document.createElement('div');
    this.speedLinesEl.className = 'hud-speed-lines hidden';

    this.speedChipEl = document.createElement('button');
    this.speedChipEl.type = 'button';
    this.speedChipEl.className = 'hud-speed-chip hud-primary-item';
    this.speedChipEl.setAttribute('aria-label', 'Open Shoe Shop');
    this.speedValEl = document.createElement('span');
    this.speedValEl.className = 'hud-speed-val';
    const speedTag = document.createElement('span');
    speedTag.className = 'hud-speed-tag';
    speedTag.textContent = 'SPD';
    this.speedChipEl.append(createIcon('art-shoe', 'hud-speed-icon'), speedTag, this.speedValEl);
    this.speedChipEl.addEventListener('click', () => this.actions.onOpenShoes?.());

    bottomLeft.append(this.boostBadgeEl, this.speedChipEl, this.cashChip);

    this.screenFlashEl = document.createElement('div');
    this.screenFlashEl.className = 'hud-screen-flash';

    this.alertBanner = document.createElement('div');
    this.alertBanner.className = 'hud-warden-alert hidden';
    this.alertBanner.append(
      createIcon('art-alert', 'hud-warden-alert-icon'),
      document.createTextNode('Warden! Break line of sight.')
    );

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
    this.lootHint.className = 'hud-loot-hint';
    this.lootCard.append(lootHead, this.lootMetaEl, this.lootHint);

    // Desktop gadget badge (kept hidden unless gadget equipped & active HUD kept <= 6)
    this.gadgetCard = document.createElement('div');
    this.gadgetCard.className = 'hud-gadget-card hidden';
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

    // V4 AG-2: Top-left 3-line Goal Stack + Vault Level bar (hidden until GoalDirector/BaseTierSystem feeds them)
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-top-left';

    this.goalStackEl = document.createElement('div');
    this.goalStackEl.className = 'hud-goal-stack hidden';
    this.goalStackEl.setAttribute('aria-label', 'Progression Objectives');

    this.vaultBarEl = document.createElement('button');
    this.vaultBarEl.type = 'button';
    this.vaultBarEl.className = 'hud-vault-bar hidden';
    this.vaultBarEl.setAttribute('aria-label', 'Vault Level and Milestones');

    const vaultTop = document.createElement('div');
    vaultTop.className = 'hud-vault-top';
    this.vaultLevelValEl = document.createElement('span');
    this.vaultLevelValEl.className = 'hud-vault-lv';
    this.vaultMilestoneTagEl = document.createElement('span');
    this.vaultMilestoneTagEl.className = 'hud-vault-ms';
    vaultTop.append(this.vaultLevelValEl, this.vaultMilestoneTagEl);

    const vaultTrack = document.createElement('div');
    vaultTrack.className = 'hud-vault-track';
    this.vaultFillEl = document.createElement('div');
    this.vaultFillEl.className = 'hud-vault-fill';
    vaultTrack.appendChild(this.vaultFillEl);
    for (let t = 1; t < MILESTONE_EVERY; t++) {
      const tick = document.createElement('span');
      tick.className = 'hud-vault-tick';
      tick.style.left = `${(t / MILESTONE_EVERY) * 100}%`;
      vaultTrack.appendChild(tick);
    }

    this.vaultTooltipEl = document.createElement('div');
    this.vaultTooltipEl.className = 'hud-vault-tooltip';
    this.vaultTooltipEl.setAttribute('role', 'tooltip');

    this.vaultBarEl.append(vaultTop, vaultTrack, this.vaultTooltipEl);
    this.vaultBarEl.addEventListener('click', () => this.vaultBarEl.classList.toggle('is-tip-open'));

    topLeft.append(this.goalStackEl, this.vaultBarEl);

    hud.append(
      this.wardenVignette,
      this.speedLinesEl,
      this.screenFlashEl,
      topBar,
      topLeft,
      leftRail,
      bottomLeft,
      this.marketChipEl,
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

  triggerSpeedLines(duration = 1.0): void {
    this.speedLinesTimer = Math.max(this.speedLinesTimer, duration);
    this.speedLinesEl.classList.remove('hidden');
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
    if (objective?.label === this.customObjective?.label && objective?.text === this.customObjective?.text &&
        objective?.progress === this.customObjective?.progress) return;
    this.customObjective = objective;
    this.renderObjective();
  }

  /** Insert an extra top-right button cleanly beside Night Timer & Settings. */
  mountTopRightControl(el: HTMLElement): void {
    this.topRightEl.insertBefore(el, this.settingsBtnEl);
  }

  /** AG-2: Render Short / Mid / Long goal lines in the top-left tracker. */
  setGoalStack(goals: readonly HudGoalLine[] | null): void {
    this.goalStackEl.innerHTML = '';
    if (!goals || goals.length === 0) {
      this.goalStackEl.classList.add('hidden');
      return;
    }
    this.goalStackEl.classList.remove('hidden');
    for (const goal of goals.slice(0, 3)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hud-goal-line is-${goal.tier}${goal.affordable ? ' is-affordable' : ''}`;
      btn.setAttribute('data-goal-id', goal.id);
      btn.addEventListener('click', () => goal.onSelect?.());

      const head = document.createElement('div');
      head.className = 'hud-goal-head';

      const tierTag = document.createElement('span');
      tierTag.className = 'hud-goal-tier';
      tierTag.append(createIcon(goal.tier === 'short' ? 'art-star' : goal.tier === 'mid' ? 'art-build' : 'rebirth'));
      btn.title = goal.label + ' · ' + goal.costText;

      const labelEl = document.createElement('span');
      labelEl.className = 'hud-goal-label';
      labelEl.textContent = goal.label;

      const costEl = document.createElement('span');
      costEl.className = 'hud-goal-cost';
      costEl.textContent = goal.costText;

      head.append(tierTag, labelEl, costEl);

      const bar = document.createElement('div');
      bar.className = 'hud-goal-bar';
      const fill = document.createElement('div');
      fill.className = 'hud-goal-fill';
      const pct = Math.max(0, Math.min(1, goal.progress));
      fill.style.width = `${Math.round(pct * 100)}%`;
      bar.appendChild(fill);

      btn.append(head, bar);
      this.goalStackEl.appendChild(btn);
    }
  }

  /** AG-2: Render Vault Level progress bar with a milestone marker every 5 levels. */
  setVaultLevel(level: number | null, nextRewardText?: string): void {
    if (level === null || level < 0) {
      this.vaultBarEl.classList.add('hidden');
      return;
    }
    this.vaultBarEl.classList.remove('hidden');
    const clamped = Math.max(0, Math.floor(level));
    const step = clamped % MILESTONE_EVERY;
    const nextMs = Math.floor(clamped / MILESTONE_EVERY + 1) * MILESTONE_EVERY;
    this.vaultLevelValEl.textContent = `VAULT LV ${clamped}`;
    const bonus = Math.round(MILESTONE_INCOME * 100);
    this.vaultMilestoneTagEl.textContent = `Lv ${nextMs} · +${bonus}% income`;
    this.vaultFillEl.style.width = `${Math.round((step / MILESTONE_EVERY) * 100)}%`;
    this.vaultTooltipEl.textContent =
      nextRewardText ??
      `Upgrade rooms to reach vault level ${nextMs} and earn +${bonus}% relic income.`;
  }

  setQuestDot(claimable: boolean): void {
    this.questHasClaimable = claimable;
    this.render();
  }

  setMarketCountdown(label: string): void {
    this.marketChipEl.textContent = `Market ${label}`;
  }

  toggleMinimap(): boolean {
    const show = this.minimapChip.classList.contains('hidden');
    this.minimapChip.classList.toggle('hidden', !show);
    return show;
  }

  setNightCycleState(cycle: NightCycleDisplay | null): void {
    if (!cycle) {
      this.nightLabelEl.textContent = 'DAY';
      this.nightChipEl.classList.remove('is-night');
      return;
    }
    const secs = Math.max(0, Math.ceil(cycle.remaining));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    const clock = `${mins}:${rem < 10 ? '0' : ''}${rem}`;
    this.nightLabelEl.textContent = `${cycle.phase === 'night' ? 'NIGHT' : 'DAY'} ${clock}`;
    this.nightChipEl.classList.toggle('is-night', cycle.phase === 'night');
    if (cycle.phase !== this.lastNightPhase) {
      this.lastNightPhase = cycle.phase;
      this.nightIconWrap.innerHTML = '';
      this.nightIconWrap.appendChild(createIcon(cycle.phase === 'night' ? 'art-moon' : 'art-sun'));
    }
  }

  private renderRate(): void {
    const rate = this.store.cashPerSec;
    if (this.displayedRate === rate) return;
    this.displayedRate = rate;
    // Small pet boosts can be less than a dollar per second.
    const amount = rate > 0 && rate < 1000 ? '$' + Number(rate.toFixed(2)) : formatCash(rate);
    this.rateEl.textContent = '+' + amount + '/s';
  }

  /** Smoothly counts displayed cash upward & animates counter bounce on gain. */
  tickVisual(dt: number): void {
    // Losing the last relic stops cash notifications after the rate recalculates.
    this.renderRate();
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
    if (this.speedLinesTimer > 0) {
      this.speedLinesTimer = Math.max(0, this.speedLinesTimer - dt);
      if (this.speedLinesTimer === 0) {
        this.speedLinesEl.classList.add('hidden');
      }
    }
  }

  updateMinimap(playerX: number, playerZ: number, carryingLoot: boolean, destination?: { x: number; z: number }): void {
    const leftPct = Math.max(4, Math.min(96, ((playerX + 112) / 169) * 100));
    const topPct = Math.max(4, Math.min(96, ((playerZ + 76) / 143) * 100));
    this.minimapPlayerDot.style.left = `${leftPct.toFixed(1)}%`;
    this.minimapPlayerDot.style.top = `${topPct.toFixed(1)}%`;

    if (carryingLoot || destination) {
      const dx = (destination?.x ?? 0) - playerX;
      const dz = (destination?.z ?? 33) - playerZ;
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
    this.renderRate();
    this.coinsValEl.textContent = String(s.coins);
    this.diamondsValEl.textContent = String(s.diamonds);
    this.speedValEl.textContent = String(getDisplayedSpeed(s.speedLevel ?? 0));

    // Boost & Golden Hour timer chip (shown only while active)
    const boostParts: string[] = [];
    let boostIcon: IconName = 'art-dash';
    if (this.store.goldenHourRemaining > 0) {
      boostIcon = 'art-star';
      boostParts.push(`GOLDEN HOUR ${Math.ceil(this.store.goldenHourRemaining)}s · 2× LUCK`);
    }
    if (this.store.tempBoost.cashBoostRemaining > 0) {
      boostParts.push(`2× CASH ${Math.ceil(this.store.tempBoost.cashBoostRemaining)}s`);
    } else if (this.store.tempBoost.vipTrialRemaining > 0) {
      if (this.store.goldenHourRemaining <= 0) boostIcon = 'art-crown';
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
    const canBuyGadget = GADGETS.some(
      (g) => !s.unlockedGadgets.includes(g.id) && s.cash >= g.cost
    );
    const nextRebirthCost = getNextRebirthCost(s.rebirths);
    const hasMoreAlert =
      dailyAvailable || canBuyGadget || this.questHasClaimable || s.cash >= nextRebirthCost;
    this.moreDotEl.classList.toggle('hidden', !hasMoreAlert);

    const petCounts = new Map<string, number>();
    for (const p of s.pets) {
      if (!p.isGolden) petCounts.set(p.petId, (petCounts.get(p.petId) ?? 0) + 1);
    }
    const canFusePet = Array.from(petCounts.values()).some((c) => c >= 3);
    this.petsDotEl.classList.toggle('hidden', !canFusePet);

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
      this.lootRarityEl.replaceChildren(
        createIcon(rarityGem(held.rarity)),
        document.createTextNode(held.rarity.toUpperCase())
      );

      const mut = held.mutation !== 'normal' ? `[${MUTATIONS[held.mutation].label.toUpperCase()}] ` : '';
      this.lootNameEl.textContent = `${mut}${held.name}`;
      this.lootNameEl.style.color = rarityColor;

      const carryUpgrade = Math.min(0.85, getCarryUpgradeFromPads(s.unlockedPads) + (this.actions.petCarryBonus?.() ?? 0));
      const carryFactor = Math.max(0.45, 1 - this.store.carryWeight() * (1 - carryUpgrade));
      const speedPenaltyPct = Math.round((1 - carryFactor) * 100);
      const donate = this.actions.isSurplus?.() ?? false;
      const income = donate ? 'No pedestal upgrade' : '+' + formatCash(held.effectiveCashPerSec) + '/s when placed';
      this.lootMetaEl.textContent = income + ' · −' + speedPenaltyPct + '% speed';
      this.lootHint.replaceChildren(createIcon(donate ? 'art-gem' : 'art-pedestal'),
        donate ? 'Donate at the green Plaza drop' : 'Bring this relic to a home pedestal');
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
      this.objectiveWrap.classList.remove('hidden');
      const pct = Math.max(0, Math.min(1, this.customObjective.progress));
      this.objectiveLabelEl.textContent = this.customObjective.label;
      this.objectivePctEl.textContent = this.customObjective.text;
      this.objectiveFillEl.style.width = `${Math.round(pct * 100)}%`;
      return;
    }
    this.objectiveWrap.classList.add('hidden');

    const s = this.store.state;
    if (this.store.heldLoot) {
      this.objectiveLabelEl.textContent = 'Bring relic home to a Pedestal!';
      this.objectivePctEl.textContent = '1/1';
      this.objectiveFillEl.style.width = '100%';
      return;
    }

    if (s.pedestals.length === 0) {
      this.objectiveLabelEl.textContent = 'Grab a relic in Gold Bank';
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
