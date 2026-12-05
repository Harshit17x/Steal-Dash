import type { EventBus, HeldLoot } from '../core/EventBus';
import {
  ALL_COSMETICS,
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
} from '../data/lootConfig';
import {
  EGG_TIERS,
  GOLDEN_PET_MULTIPLIER,
  MAX_EQUIPPED_PETS,
  PETS,
  PET_BY_ID,
  rollPetFromEgg,
  type EggTierId,
} from '../data/petConfig';
import { getNextRebirthCost, getRebirthMultiplier } from '../data/tycoonConfig';
import type { LeaderboardEntry } from '../entities/LobbyBotManager';
import type { AdManager } from '../sdk/AdManager';
import type { GameStore } from '../state/GameStore';
import {
  claimDailyChest,
  DAILY_REWARD_SCHEDULE,
  getDailyChestStatus,
} from '../systems/DailyChestSystem';
import type { EconomySystem } from '../systems/EconomySystem';
import type { GadgetSystem } from '../systems/GadgetSystem';
import type { QuestSystem } from '../systems/QuestSystem';
import { formatCash } from './HudController';
import { createIcon, type IconName } from './icons';
import { buildLeaderboardElement } from './Leaderboard';

export type ShopTab = 'gadgets' | 'boosts' | 'cosmetics';

interface PanelOptions {
  title: string;
  icon: IconName;
  headerBg: string;
  onClose?: () => void;
}

export class ModalManager {
  private backdrop: HTMLDivElement;
  private activeModalId: string | null = null;
  private activeCloseHandler: (() => void) | null = null;
  private activeTimers: number[] = [];
  private boundKeyDown: (e: KeyboardEvent) => void;

  constructor(
    private root: HTMLElement,
    private store: GameStore,
    private economy: EconomySystem,
    private adManager: AdManager,
    private bus: EventBus,
    private gadgetSystem?: GadgetSystem,
    private questSystem?: QuestSystem
  ) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop hidden';
    this.root.appendChild(this.backdrop);

    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && this.isOpen()) {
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
    this.clearTimers();
  }

  isOpen(): boolean {
    return this.activeModalId !== null;
  }

  close(): void {
    if (!this.activeModalId) return;
    this.clearTimers();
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
    for (const id of this.activeTimers) {
      clearTimeout(id);
    }
    this.activeTimers = [];
  }

  private openPanel(
    modalId: string,
    opts: PanelOptions,
    render: (body: HTMLDivElement, footer: HTMLDivElement) => void
  ): void {
    const wasOpen = this.isOpen();
    this.clearTimers();
    this.activeModalId = modalId;
    this.activeCloseHandler = opts.onClose ?? null;
    this.backdrop.innerHTML = '';

    const panel = document.createElement('div');
    panel.className = 'sd-panel modal-panel sd-pop-in';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.className = 'sd-panel-header';
    header.style.setProperty('--panel-header-bg', opts.headerBg);

    const title = document.createElement('h2');
    title.className = 'sd-panel-title';
    title.append(createIcon(opts.icon), document.createTextNode(opts.title));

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
    if (footer.children.length > 0) {
      footer.classList.remove('hidden');
    }

    panel.append(header, body, footer);
    this.backdrop.appendChild(panel);
    this.backdrop.classList.remove('hidden');

    if (!wasOpen) {
      this.bus.emit('MODAL_OPENED', { modalId });
    }
  }

  openShopModal(initialTab: ShopTab = 'gadgets'): void {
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
            btn.classList.toggle('is-active', btn.getAttribute('data-tab') === activeTab);
          });
          content.innerHTML = '';

          if (activeTab === 'gadgets') {
            const grid = document.createElement('div');
            grid.className = 'modal-grid';
            for (const gadget of GADGETS) {
              const unlocked = this.store.state.unlockedGadgets.includes(gadget.id);
              const equipped = this.store.state.equippedGadget === gadget.id;
              const affordable = this.store.state.cash >= gadget.cost;

              const tile = document.createElement('div');
              tile.className = `modal-card-tile ${equipped ? 'is-equipped' : ''}`;
              tile.style.borderColor = gadget.badgeColor;

              const top = document.createElement('div');
              const badge = document.createElement('span');
              badge.className = 'modal-tile-rarity';
              badge.style.background = gadget.badgeColor;
              badge.textContent = `${gadget.cooldown}s CD`;

              const title = document.createElement('div');
              title.className = 'modal-tile-title';
              title.textContent = gadget.name;

              const meta = document.createElement('div');
              meta.className = 'modal-tile-meta';
              meta.textContent = gadget.description;
              top.append(badge, title, meta);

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
                  this.store.equipGadget(gadget.id);
                  renderTab();
                };
              } else {
                btn.className = `sd-btn ${affordable ? 'sd-btn--cash' : 'sd-btn--muted'} sd-btn--sm sd-btn--wide`;
                btn.disabled = !affordable;
                if (!affordable) btn.appendChild(createIcon('lock'));
                btn.appendChild(document.createTextNode(formatCash(gadget.cost)));
                btn.onclick = () => {
                  if (!this.store.spendCash(gadget.cost)) return;
                  this.store.unlockGadget(gadget.id);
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
            cashBoostCard.className = 'modal-card-tile';
            cashBoostCard.style.borderColor = 'var(--c-gold)';
            cashBoostCard.innerHTML = `
              <div>
                <span class="modal-tile-rarity" style="background: var(--c-gold)">3 MIN BOOST</span>
                <div class="modal-tile-title">2× Cash Multiplier</div>
                <div class="modal-tile-meta">Double all pedestal income for 3 minutes!</div>
              </div>
            `;
            const cashBoostBtn = document.createElement('button');
            cashBoostBtn.type = 'button';
            cashBoostBtn.className = 'sd-btn sd-btn--gold sd-btn--sm sd-btn--wide';
            cashBoostBtn.append(createIcon('bolt'), document.createTextNode('Watch Ad (2× Cash)'));
            cashBoostBtn.onclick = async () => {
              const ok = await this.adManager.showRewarded('shop_2x_cash');
              if (ok) {
                this.economy.activate2xCashBoost(180);
                this.close();
              }
            };
            cashBoostCard.appendChild(cashBoostBtn);

            const vipCard = document.createElement('div');
            vipCard.className = 'modal-card-tile';
            vipCard.style.borderColor = 'var(--c-purple)';
            vipCard.innerHTML = `
              <div>
                <span class="modal-tile-rarity" style="background: var(--c-purple)">VIP TRIAL</span>
                <div class="modal-tile-title">Ghost Cloak Trial</div>
                <div class="modal-tile-meta">Turn invisible and reset Warden alerts for 3 minutes!</div>
              </div>
            `;
            const vipBtn = document.createElement('button');
            vipBtn.type = 'button';
            vipBtn.className = 'sd-btn sd-btn--purple sd-btn--sm sd-btn--wide';
            vipBtn.append(createIcon('crown'), document.createTextNode('Watch Ad (VIP Cloak)'));
            vipBtn.onclick = async () => {
              const ok = await this.adManager.showRewarded('shop_vip_trial');
              if (ok) {
                this.gadgetSystem?.activateVipTrial('cloak', 180);
                this.close();
              }
            };
            vipCard.appendChild(vipBtn);

            grid.append(cashBoostCard, vipCard);
            content.appendChild(grid);
          } else {
            let cosFilter: CosmeticCategory = 'shirt';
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
                tile.className = `modal-card-tile ${equipped ? 'is-equipped' : ''}`;
                tile.style.borderColor = item.cssColor ?? 'var(--panel-stroke)';

                if (equipped) {
                  const badge = document.createElement('span');
                  badge.className = 'modal-tile-badge';
                  badge.appendChild(createIcon('check'));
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
                  btn.className = `sd-btn ${affordable ? 'sd-btn--cash' : 'sd-btn--muted'} sd-btn--sm sd-btn--wide`;
                  btn.disabled = !affordable;
                  if (!affordable) btn.appendChild(createIcon('lock'));
                  btn.appendChild(document.createTextNode(formatCash(item.cost)));
                  btn.onclick = () => {
                    if (!this.store.spendCash(item.cost)) return;
                    this.store.unlockCosmetic(item.id);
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

            // Ensure ALL_COSMETICS tree-shake sanity
            void ALL_COSMETICS;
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
                <span class="modal-tile-rarity" style="background: ${RARITY_COLORS[cfg.rarity]}">${cfg.rarity.toUpperCase()}</span>
                <div class="modal-silhouette-art">?</div>
                <div class="modal-tile-title">???</div>
                <div class="modal-tile-meta">Hatch Eggs in Home Plaza to discover</div>
              </div>
            `;
            grid.appendChild(tile);
            continue;
          }

          for (const pet of ownedInstances) {
            const mult = pet.isGolden ? GOLDEN_PET_MULTIPLIER : 1;
            const tile = document.createElement('div');
            tile.className = `modal-card-tile ${pet.equipped ? 'is-equipped' : ''}`;
            tile.style.borderColor = pet.isGolden ? 'var(--c-gold)' : RARITY_COLORS[cfg.rarity];

            if (pet.equipped) {
              const checkBadge = document.createElement('span');
              checkBadge.className = 'modal-tile-badge';
              checkBadge.title = 'Equipped';
              checkBadge.appendChild(createIcon('check'));
              tile.appendChild(checkBadge);
            }

            const top = document.createElement('div');
            const rarityPill = document.createElement('span');
            rarityPill.className = 'modal-tile-rarity';
            rarityPill.style.background = pet.isGolden ? 'var(--c-gold)' : RARITY_COLORS[cfg.rarity];
            rarityPill.textContent = `${pet.isGolden ? 'GOLDEN ' : ''}${cfg.rarity.toUpperCase()}`;

            const title = document.createElement('div');
            title.className = 'modal-tile-title';
            title.textContent = cfg.name;

            const nonGoldCopies = nonGoldCounts.get(cfg.id) ?? 0;
            const meta = document.createElement('div');
            meta.className = 'modal-tile-meta';
            meta.textContent = `+${Math.round(cfg.incomeBonus * mult * 100)}% Cash/s · +${Math.round(cfg.speedBonus * mult * 100)}% Speed${!pet.isGolden ? ` · Fuse ${Math.min(3, nonGoldCopies)}/3` : ''}`;
            top.append(rarityPill, title, meta);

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
          sub.textContent = `Cost: ${formatCash(egg.cost)} · Drop Chances:`;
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
                <div class="item-title" style="color:${RARITY_COLORS[pet.rarity]}">${pet.name}</div>
                <div class="item-meta">${pet.rarity.toUpperCase()} · +${Math.round(pet.incomeBonus * 100)}% Cash/s · +${Math.round(pet.speedBonus * 100)}% Speed</div>
              </div>
              <span class="pill-chance">${pct}%</span>
            `;
            list.appendChild(row);
          }
          body.appendChild(list);

          const affordable = this.store.state.cash >= egg.cost;
          const hatchBtn = document.createElement('button');
          hatchBtn.type = 'button';
          hatchBtn.className = `sd-btn ${affordable ? 'sd-btn--cash' : 'sd-btn--muted'} sd-btn--wide`;
          if (!affordable) hatchBtn.appendChild(createIcon('lock'));
          hatchBtn.appendChild(document.createTextNode(`Hatch ${egg.name} (${formatCash(egg.cost)})`));
          hatchBtn.disabled = !affordable;
          hatchBtn.onclick = () => {
            if (!this.store.spendCash(egg.cost)) return;
            const rolled = rollPetFromEgg(tier);
            const added = this.store.addPet(rolled.id, false);
            const isFirstHigh = isLegendaryOrHigher(rolled.rarity) && !this.store.firstHighPetCelebrated;
            if (isFirstHigh) this.store.firstHighPetCelebrated = true;

            this.economy.recalculateRate();
            this.bus.emit('EGG_HATCHED', {
              tier,
              petId: rolled.id,
              rarity: rolled.rarity,
              isFirstHighRarity: isFirstHigh,
            });

            runHatchSequence(rolled, added.equipped);
          };
          footer.classList.remove('hidden');
          footer.appendChild(hatchBtn);
        };

        const runHatchSequence = (
          rolled: ReturnType<typeof rollPetFromEgg>,
          autoEquipped: boolean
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

          const hint = document.createElement('p');
          hint.className = 'modal-sub';
          hint.textContent = 'Hatching... hold button to skip!';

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
            orb.appendChild(createIcon('paw'));

            const rarityEl = document.createElement('div');
            rarityEl.className = 'egg-pet-rarity';
            rarityEl.style.color = rarityColor;
            rarityEl.textContent = `${rolled.rarity.toUpperCase()} PET!`;

            const nameEl = document.createElement('div');
            nameEl.className = 'egg-pet-name';
            nameEl.textContent = rolled.name;

            const statusEl = document.createElement('div');
            statusEl.className = 'item-meta';
            statusEl.textContent = autoEquipped
              ? 'Auto-Equipped to your squad!'
              : 'Added to your Pet Index!';

            reveal.append(orb, rarityEl, nameEl, statusEl);
            stage.append(burst, reveal, flashNow);

            footer.innerHTML = '';
            const againBtn = document.createElement('button');
            againBtn.type = 'button';
            againBtn.className = 'sd-btn sd-btn--primary sd-btn--wide';
            againBtn.textContent = this.store.state.cash >= egg.cost ? 'Hatch Another!' : 'Back to Egg';
            againBtn.onclick = () => renderOddsView();
            footer.appendChild(againBtn);
          };

          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'sd-btn sd-btn--gold sd-btn--wide';
          skipBtn.textContent = 'Hold to Skip';

          let holdTimer: number | null = null;
          const startHold = () => {
            if (holdTimer !== null || revealed) return;
            holdTimer = window.setTimeout(() => showReveal(), 220);
            this.activeTimers.push(holdTimer);
          };
          const cancelHold = () => {
            if (holdTimer !== null) {
              clearTimeout(holdTimer);
              holdTimer = null;
            }
          };
          skipBtn.addEventListener('pointerdown', startHold);
          skipBtn.addEventListener('pointerup', cancelHold);
          skipBtn.addEventListener('pointerleave', cancelHold);
          skipBtn.addEventListener('click', () => showReveal());

          footer.appendChild(skipBtn);

          const wobbleTimer = window.setTimeout(() => {
            flash.classList.add('is-flashing');
            const revealTimer = window.setTimeout(() => showReveal(), 180);
            this.activeTimers.push(revealTimer);
          }, 1250);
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
    const totalCombos = RELICS.length * mutations.length;
    const discoveredSet = new Set(this.store.state.discoveredRelics);
    const pct = Math.round((discoveredSet.size / Math.max(1, totalCombos)) * 100);

    this.openPanel(
      'collection',
      { title: 'Collection Book', icon: 'book', headerBg: 'var(--c-primary)' },
      (body, footer) => {
        const sub = document.createElement('p');
        sub.className = 'modal-sub';
        sub.textContent = `Discovered ${discoveredSet.size} / ${totalCombos} relics & mutations (${pct}%)`;
        body.appendChild(sub);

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
          ? `Day ${status.nextStreak} ready! Claim +${formatCash(status.rewardCash)} bonus cash.`
          : `Today's reward claimed! Current streak: ${status.currentStreak} day(s). Come back tomorrow!`;
        body.appendChild(sub);

        const grid = document.createElement('div');
        grid.className = 'daily-days-grid';
        DAILY_REWARD_SCHEDULE.forEach((baseAmt, i) => {
          const dayNum = i + 1;
          const card = document.createElement('div');
          const isClaimed = status.canClaim ? dayNum < status.nextStreak : dayNum <= status.currentStreak;
          const isToday = status.canClaim && dayNum === Math.min(7, status.nextStreak);
          card.className = `daily-day-card${isClaimed ? ' is-claimed' : ''}${isToday ? ' is-today' : ''}`;
          card.innerHTML = `
            <div>DAY ${dayNum}</div>
            <div>${formatCash(baseAmt * getRebirthMultiplier(this.store.state.rebirths))}</div>
          `;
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
        sub.textContent = 'Reset your base → get permanent cash multiplier forever. Keeps all Pets and Unlocked Gadgets!';

        body.append(compare, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sd-btn ${affordable ? 'sd-btn--purple' : 'sd-btn--muted'} sd-btn--wide`;
        if (!affordable) btn.appendChild(createIcon('lock'));
        btn.appendChild(document.createTextNode(`Rebirth Now (${formatCash(cost)})`));
        btn.disabled = !affordable;
        btn.onclick = async () => {
          if (!this.economy.performRebirth()) return;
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

        row.append(claimBtn, doubleBtn);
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

  openSettingsModal(
    onToggleMute: () => void,
    onToggleQuality: () => void,
    onToggleReduceFlashing?: () => void
  ): void {
    this.openPanel(
      'settings',
      { title: 'Settings', icon: 'settings', headerBg: 'var(--c-muted)' },
      (body) => {
        const list = document.createElement('div');
        list.className = 'modal-list';

        const s = this.store.state.settings;

        const soundRow = document.createElement('div');
        soundRow.className = 'modal-item';
        soundRow.innerHTML = `
          <div>
            <div class="item-title">Sound Effects</div>
            <div class="item-meta">Vault chimes, footsteps, and alerts</div>
          </div>
        `;
        const soundBtn = document.createElement('button');
        soundBtn.type = 'button';
        soundBtn.className = `sd-btn sd-btn--sm ${s.muted ? 'sd-btn--muted' : 'sd-btn--cash'}`;
        soundBtn.append(
          createIcon(s.muted ? 'sound-off' : 'sound'),
          document.createTextNode(s.muted ? 'OFF' : 'ON')
        );
        soundBtn.onclick = () => {
          onToggleMute();
          this.openSettingsModal(onToggleMute, onToggleQuality, onToggleReduceFlashing);
        };
        soundRow.appendChild(soundBtn);

        const qualRow = document.createElement('div');
        qualRow.className = 'modal-item';
        qualRow.innerHTML = `
          <div>
            <div class="item-title">Graphics Quality</div>
            <div class="item-meta">High enables dynamic sun shadows</div>
          </div>
        `;
        const qualBtn = document.createElement('button');
        qualBtn.type = 'button';
        qualBtn.className = `sd-btn sd-btn--sm ${s.quality === 'high' ? 'sd-btn--primary' : 'sd-btn--muted'}`;
        qualBtn.textContent = s.quality === 'high' ? 'HIGH' : 'LOW';
        qualBtn.onclick = () => {
          onToggleQuality();
          this.openSettingsModal(onToggleMute, onToggleQuality, onToggleReduceFlashing);
        };
        qualRow.appendChild(qualBtn);

        const flashRow = document.createElement('div');
        flashRow.className = 'modal-item';
        flashRow.innerHTML = `
          <div>
            <div class="item-title">Reduce Flashing</div>
            <div class="item-meta">Steady glow & disables screen shake or sky flashes</div>
          </div>
        `;
        const flashBtn = document.createElement('button');
        flashBtn.type = 'button';
        flashBtn.className = `sd-btn sd-btn--sm ${s.reduceFlashing ? 'sd-btn--cash' : 'sd-btn--muted'}`;
        flashBtn.textContent = s.reduceFlashing ? 'ON' : 'OFF';
        flashBtn.onclick = () => {
          if (onToggleReduceFlashing) onToggleReduceFlashing();
          else this.store.setReduceFlashing(!s.reduceFlashing);
          this.openSettingsModal(onToggleMute, onToggleQuality, onToggleReduceFlashing);
        };
        flashRow.appendChild(flashBtn);

        const controlsRow = document.createElement('div');
        controlsRow.className = 'modal-item';
        controlsRow.innerHTML = `
          <div>
            <div class="item-title">Controls</div>
            <div class="item-meta">Move: WASD · Jump: Space · Gadget: E / Shift · Interact: F</div>
          </div>
        `;

        list.append(soundRow, qualRow, flashRow, controlsRow);
        body.appendChild(list);
      }
    );
  }
}
