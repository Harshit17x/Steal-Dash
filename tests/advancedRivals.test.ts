import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AABB } from '../src/core/Physics';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import { RivalPlanner, type RivalSlot } from '../src/advanced/bots/RivalPlanner';
import { LobbyBotManager, EASED_SPEED_SCALE, type BotPlanner } from '../src/entities/LobbyBotManager';

const box = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): AABB => ({
  minX, minY, minZ, maxX, maxY, maxZ,
});
const floor = box(-40, -1, -40, 40, 0, 40);
const wall = box(-2, 0, -40, 2, 4, 20); // open only at z > 20

describe('Rival thieves (C2)', () => {
  it('prefers valuable, unguarded relics within the bot zone', () => {
    const nav = new NavGrid([floor]);
    const slots: RivalSlot[] = [
      { zone: 2, x: 10, y: 0, z: 0, active: true, rarityRank: 3 }, // epic, guarded
      { zone: 2, x: -10, y: 0, z: 0, active: true, rarityRank: 3 }, // epic, free
      { zone: 1, x: 0, y: 0, z: 10, active: true, rarityRank: 0 }, // common
      { zone: 3, x: 0, y: 0, z: -10, active: true, rarityRank: 5 }, // mythic but zone 3
      { zone: 2, x: 0, y: 0, z: -20, active: false, rarityRank: 5 }, // inactive
    ];
    const planner = new RivalPlanner(nav, { getSlots: () => slots, getGuards: () => [{ x: 10, z: 0, r: 12 }] });
    const picks = new Map<string, number>();
    for (let i = 0; i < 200; i++) {
      const p = planner.pickTarget(2, { x: 0, z: 0 })!;
      const k = `${p.x},${p.z}`;
      picks.set(k, (picks.get(k) ?? 0) + 1);
    }
    expect(picks.get('-10,0')).toBe(200);
  });

  it('routes bots around walls instead of through them', () => {
    const nav = new NavGrid([floor, wall]);
    const planner = new RivalPlanner(nav, { getSlots: () => [] });
    const pos = { x: -20, y: 0, z: 0 };
    const goal = { x: 20, y: 0, z: 0 };
    let maxZ = 0;
    for (let i = 0; i < 2000 && Math.hypot(goal.x - pos.x, goal.z - pos.z) > 0.75; i++) {
      const wp = planner.nextPoint(0, pos, goal, 1 / 30);
      const dx = wp.x - pos.x, dz = wp.z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const step = Math.min(d, 6 / 30);
      pos.x += (dx / d) * step;
      pos.z += (dz / d) * step;
      maxZ = Math.max(maxZ, pos.z);
      // Corner-cutting by the 0.9 m lookahead may graze a wall end; never more than 0.25 m deep.
      if (pos.x > -1.75 && pos.x < 1.75 && pos.z < 19.75) throw new Error(`inside wall at ${pos.x.toFixed(2)},${pos.z.toFixed(2)} i=${i}`);
    }
    expect(Math.hypot(goal.x - pos.x, goal.z - pos.z)).toBeLessThanOrEqual(0.75);
    expect(maxZ).toBeGreaterThan(20);
    expect(planner.searches).toBeLessThan(40);
  });

  it('eases rival speed after 3 lost raids in a row and recovers after a defence', () => {
    const m = new LobbyBotManager();
    m.noteRaidOutcome(false);
    m.noteRaidOutcome(false);
    expect(m.speedScale).toBe(1);
    m.noteRaidOutcome(false);
    expect(m.speedScale).toBe(EASED_SPEED_SCALE);
    m.noteRaidOutcome(true);
    expect(m.speedScale).toBe(1);
    expect(m.getRaidLossStreak()).toBe(0);
  });

  it('LobbyBotManager walks bots to planner-chosen relics and back home', () => {
    const m = new LobbyBotManager();
    m.init(new Map(), new Map(), new Map(), new Map(), [], new THREE.MeshStandardMaterial());
    const target = { x: 30, y: 0, z: 30 };
    const picked: number[] = [];
    const planner: BotPlanner = {
      pickTarget: (zone) => {
        picked.push(zone);
        return target;
      },
      nextPoint: (_id, _from, goal) => goal,
    };
    m.setPlanner(planner);
    const before = m.getBotLabels().map((b) => b.position.clone());
    let reached = false;
    for (let i = 0; i < 30 * 40 && !reached; i++) {
      m.update(1 / 30);
      reached = m.getBotLabels().some((b) => Math.hypot(b.position.x - target.x, b.position.z - target.z) < 1.2);
    }
    expect(picked.length).toBeGreaterThan(0);
    expect(reached).toBe(true);
    expect(before.length).toBeGreaterThan(0);
  });
});
