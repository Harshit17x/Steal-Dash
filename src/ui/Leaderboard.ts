import type { LeaderboardEntry } from '../entities/LobbyBotManager';
import { formatCash } from './HudController';
import { createIcon } from './icons';

export function buildLeaderboardElement(
  entries: LeaderboardEntry[],
  playerRaidsEnabled: boolean,
  onTogglePlayerRaids: (next: boolean) => void
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'lb-wrap';

  const sub = document.createElement('p');
  sub.className = 'modal-sub';
  sub.textContent = 'Live arena income rankings — pass rivals to claim #1!';
  wrap.appendChild(sub);

  const list = document.createElement('div');
  list.className = 'modal-list';

  entries.forEach((entry, index) => {
    const rank = index + 1;
    const row = document.createElement('div');
    row.className = `modal-item lb-row${entry.isPlayer ? ' is-player' : ''}`;

    const left = document.createElement('div');
    left.className = 'lb-left';

    const rankBadge = document.createElement('span');
    rankBadge.className = `lb-rank${rank <= 3 ? ` is-top-${rank}` : ''}`;
    rankBadge.textContent = `#${rank}`;

    const nameWrap = document.createElement('div');
    nameWrap.className = 'lb-name-wrap';

    const nameRow = document.createElement('div');
    nameRow.className = 'item-title lb-name';
    if (entry.isVip) {
      const crown = createIcon('crown');
      crown.style.color = 'var(--c-gold)';
      nameRow.appendChild(crown);
    }
    nameRow.appendChild(document.createTextNode(entry.name));

    const meta = document.createElement('div');
    meta.className = 'item-meta';
    meta.textContent = entry.isPlayer ? 'Your Vault Empire' : entry.isVip ? 'VIP Rival' : 'Arena Rival';
    nameWrap.append(nameRow, meta);

    left.append(rankBadge, nameWrap);

    const rateBadge = document.createElement('span');
    rateBadge.className = 'lb-rate';
    rateBadge.textContent = `${formatCash(entry.cashPerSec)}/s`;

    row.append(left, rateBadge);
    list.appendChild(row);
  });

  wrap.appendChild(list);

  // Optional Rival Raid opt-in toggle (off by default so kids' AFK bases stay safe)
  const toggleRow = document.createElement('div');
  toggleRow.className = 'modal-item lb-raid-toggle';
  const toggleInfo = document.createElement('div');
  toggleInfo.innerHTML = `
    <div class="item-title">Allow Rival Base Raids</div>
    <div class="item-meta">Bots only raid other bots unless you opt in</div>
  `;
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = `sd-btn ${playerRaidsEnabled ? 'sd-btn--primary' : 'sd-btn--muted'}`;
  toggleBtn.textContent = playerRaidsEnabled ? 'ON' : 'OFF';
  toggleBtn.addEventListener('click', () => {
    onTogglePlayerRaids(!playerRaidsEnabled);
  });
  toggleRow.append(toggleInfo, toggleBtn);
  wrap.appendChild(toggleRow);

  return wrap;
}
