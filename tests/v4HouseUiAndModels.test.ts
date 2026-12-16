import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { meshName, roomTierCost, type HouseTiers } from '../src/data/baseTierConfig';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { EconomySystem } from '../src/systems/EconomySystem';
import { HudController } from '../src/ui/HudController';
import { ModalManager, triggerHouseFloorCelebration } from '../src/ui/ModalManager';

interface GltfJson {
  extensionsUsed?: string[];
  nodes?: Array<{ name?: string; mesh?: number }>;
  meshes?: Array<{ primitives: Array<{ indices?: number; attributes: Record<string, number> }> }>;
  accessors?: Array<{ count: number }>;
}

function parseGlbJson(relPath: string): GltfJson {
  const bytes = readFileSync(resolve(process.cwd(), relPath));
  const decoder = new TextDecoder('utf-8');
  expect(decoder.decode(bytes.subarray(0, 4))).toBe('glTF');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  return JSON.parse(decoder.decode(bytes.subarray(20, 20 + jsonLen))) as GltfJson;
}

describe('V4 AG-3 Vault-House GLB models (K3 contract & budgets)', () => {
  it('exports all 160 build_group_v4_base_f<floor>_r<room>_t<tier> Draco nodes within 12k tris and <= 4 draw calls/floor', () => {
    const gltf = parseGlbJson('public/assets/models/house_tiers.glb');
    expect(gltf.extensionsUsed).toContain('KHR_draco_mesh_compression');

    const byName = new Map<string, number>();
    for (const node of gltf.nodes ?? []) {
      if (node.name && typeof node.mesh === 'number') {
        byName.set(node.name, node.mesh);
      }
    }

    let f1F5Tier5Tris = 0;
    for (let floor = 1; floor <= 8; floor++) {
      for (let room = 0; room < 4; room++) {
        for (let tier = 1; tier <= 5; tier++) {
          const expected = meshName(floor, room, tier);
          const meshIdx = byName.get(expected);
          expect(meshIdx, `Missing GLB node ${expected}`).toBeDefined();
          const mesh = gltf.meshes?.[meshIdx!];
          expect(mesh?.primitives.length).toBe(1);

          if (floor <= 5 && tier === 5) {
            const prim = mesh!.primitives[0]!;
            const posAttr = prim.attributes.POSITION;
            const count =
              typeof prim.indices === 'number'
                ? (gltf.accessors?.[prim.indices]?.count ?? 0)
                : typeof posAttr === 'number'
                  ? (gltf.accessors?.[posAttr]?.count ?? 0)
                  : 0;
            f1F5Tier5Tris += count / 3;
          }
        }
      }
    }

    expect(f1F5Tier5Tris).toBeGreaterThan(1000);
    expect(f1F5Tier5Tris).toBeLessThanOrEqual(12_000);
  });
});

describe('V4 AG-2 Progression HUD, Vault Level & House Shop Modal', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders 3-line goal stack and Vault Level bar with milestone marker & tooltip without increasing primary HUD count', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const host = document.createElement('div');
    document.body.appendChild(host);

    const hud = new HudController(host, store, bus, {
      onOpenShop: () => {},
      onOpenPets: () => {},
      onOpenQuests: () => {},
      onOpenRebirth: () => {},
      onOpenSettings: () => {},
      onTriggerInteract: () => {},
    });

    const onSelectShort = vi.fn();
    hud.setGoalStack([
      { id: 'g1', tier: 'short', label: 'Display Hall Wood', progress: 0.75, costText: '$1.5K', affordable: false, onSelect: onSelectShort },
      { id: 'g2', tier: 'mid', label: 'Upper Deck F2', progress: 0.3, costText: '$20.0K' },
      { id: 'g3', tier: 'long', label: 'Rebirth 1', progress: 0.1, costText: '$250K' },
    ]);
    hud.setVaultLevel(7);

    const goalButtons = host.querySelectorAll('.hud-goal-line');
    expect(goalButtons.length).toBe(3);
    (goalButtons[0] as HTMLButtonElement).click();
    expect(onSelectShort).toHaveBeenCalledTimes(1);

    expect(host.querySelector('.hud-vault-lv')?.textContent).toBe('VAULT LV 7');
    expect(host.querySelector('.hud-vault-ms')?.textContent).toBe('Lv 10 · +5% income');
    expect((host.querySelector('.hud-vault-fill') as HTMLDivElement).style.width).toBe('40%');
    expect(host.querySelector('.hud-vault-tooltip')?.textContent).toContain('+5% relic income');
    expect(host.querySelectorAll('.hud-primary-item:not(.hidden)').length).toBeLessThanOrEqual(6);
  });

  it('renders House Shop floor tabs, Earn/Defend cards, Rebirth gates, purchases & celebration helper', async () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);

    const house: Record<string, number> = { f1_r0: 1, f1_r1: 1, f1_r2: 1 };
    const celebrateSpy = vi.fn();
    const neededCost = roomTierCost(1, 3, 1);

    modals.openHouseModal({
      getHouse: () => house as HouseTiers,
      initialFloor: 1,
      onBuyRoom: (floor, room) => {
        house[`f${floor}_r${room}`] = (house[`f${floor}_r${room}`] ?? 0) + 1;
        return true;
      },
      onCelebrateFloor: celebrateSpy,
    });

    expect(host.querySelectorAll('.house-floor-tab').length).toBeGreaterThanOrEqual(6);
    const earnTags = host.querySelectorAll('.house-role--earn');
    const defendTags = host.querySelectorAll('.house-role--defend');
    expect(earnTags.length).toBe(2);
    expect(defendTags.length).toBe(2);

    // Clicking with insufficient cash triggers shake + keeps room unbought.
    const lowBtn = host.querySelector('[data-room="1_3"] button') as HTMLButtonElement;
    lowBtn.click();
    expect(lowBtn.classList.contains('sd-btn--error-shake')).toBe(true);
    expect(house.f1_r3).toBeUndefined();

    // Grant exact K3 cost and reopen / click -> buys 4th room & celebrates Floor 1 completion.
    store.addCash(neededCost + 100);
    const room4Btn = host.querySelector('[data-room="1_3"] button') as HTMLButtonElement;
    room4Btn.click();
    await Promise.resolve();
    expect(house.f1_r3).toBe(1);
    expect(celebrateSpy).toHaveBeenCalledWith(1);

    // Selecting Floor 3 while rebirths === 0 displays "Rebirth 1" lock state.
    const f3Tab = host.querySelector('.house-floor-tab[data-floor="3"]') as HTMLButtonElement;
    f3Tab.click();
    expect(host.querySelector('.house-floor-lock-pill')?.textContent).toContain('Rebirth 1');

    // Verify floor celebration helper wires confetti + 1.5s camera pull-back.
    const burst = vi.fn();
    const cameraPullBack = vi.fn();
    triggerHouseFloorCelebration({ confetti: { burst }, cameraPullBack, origin: { x: 2, y: 1, z: -4 } });
    expect(cameraPullBack).toHaveBeenCalledWith(1.5, 5.5);
    expect(burst).toHaveBeenCalledWith(2, 1, -4, 85, 1.15);

    modals.dispose();
  });
});
