import type { EventBus } from '../core/EventBus';
import { rollPetFromEgg } from '../data/petConfig';
import { getRebirthMultiplier } from '../data/tycoonConfig';
import type { GameStore } from '../state/GameStore';

export const DAILY_REWARD_SCHEDULE = [100, 250, 500, 1000, 2000, 4000, 8000] as const;

export function dailyDiamonds(day: number) {
  return day >= 7 ? 5 : day >= 5 ? 3 : day >= 3 ? 1 : 0;
}

export function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function getPreviousUtcDayKey(now = Date.now()): string {
  return new Date(now - 86_400_000).toISOString().slice(0, 10);
}

export interface DailyChestStatus {
  canClaim: boolean;
  todayKey: string;
  currentStreak: number;
  nextStreak: number;
  rewardCash: number;
  rewardDiamonds: number;
  grantsDiamondEgg: boolean;
}

export function getDailyChestStatus(store: GameStore, now = Date.now()): DailyChestStatus {
  const todayKey = getUtcDayKey(now);
  const yesterdayKey = getPreviousUtcDayKey(now);
  const { lastClaimDay, streak } = store.state.dailyChest;

  const canClaim = lastClaimDay !== todayKey;
  let nextStreak = 1;
  if (!canClaim) {
    nextStreak = Math.max(1, streak);
  } else if (lastClaimDay === yesterdayKey) {
    nextStreak = Math.max(1, streak) + 1;
  }

  const tierIdx = Math.min(DAILY_REWARD_SCHEDULE.length - 1, Math.max(0, nextStreak - 1));
  const baseReward = DAILY_REWARD_SCHEDULE[tierIdx]!;
  const rewardCash = Math.round(baseReward * getRebirthMultiplier(store.state.rebirths));

  const rewardDiamonds = dailyDiamonds(nextStreak);
  const grantsDiamondEgg = nextStreak >= 7;

  return {
    canClaim,
    todayKey,
    currentStreak: streak,
    nextStreak,
    rewardCash,
    rewardDiamonds,
    grantsDiamondEgg,
  };
}

export function claimDailyChest(
  store: GameStore,
  bus: EventBus,
  now = Date.now()
): { claimed: boolean; streak: number; rewardCash: number; rewardDiamonds: number; diamondPetId?: string } {
  const status = getDailyChestStatus(store, now);
  if (!status.canClaim) {
    return { claimed: false, streak: status.currentStreak, rewardCash: 0, rewardDiamonds: 0 };
  }

  store.addCash(status.rewardCash);
  if (status.rewardDiamonds > 0) {
    store.addDiamonds(status.rewardDiamonds);
  }
  let diamondPetId: string | undefined;
  if (status.grantsDiamondEgg) {
    const rolled = rollPetFromEgg('mythic');
    store.addPet(rolled.id, 'diamond');
    diamondPetId = rolled.id;
  }
  store.setDailyChestClaimed(status.todayKey, status.nextStreak);
  bus.emit('SAVE_REQUESTED', { immediate: true });

  return {
    claimed: true,
    streak: status.nextStreak,
    rewardCash: status.rewardCash,
    rewardDiamonds: status.rewardDiamonds,
    diamondPetId,
  };
}
