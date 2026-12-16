import { createIcon } from './icons';
import { SUN_KEYS, type KeyId } from '../data/sunKeys';

/** A live, paused overhead view. The follow camera stays where the player left it. */
export function islandMapButton(host: HTMLElement, onView: (zone: KeyId | null) => void) {
  const map = document.createElement('button');
  map.title = 'Island map';
  map.setAttribute('aria-label', map.title);
  map.append(createIcon('map'));

  const atlas = document.createElement('div');
  atlas.className = 'title-atlas hidden';
  atlas.setAttribute('role', 'dialog');
  atlas.setAttribute('aria-label', 'Island map');
  const tabs = SUN_KEYS.map(key => {
    const tab = document.createElement('button');
    tab.className = 'sd-btn sd-btn--sm sd-btn--muted';
    tab.textContent = key.name;
    tab.onclick = () => {
      for (const button of tabs) button.setAttribute('aria-pressed', String(button === tab));
      onView(key.id);
    };
    return tab;
  });

  const back = document.createElement('button');
  back.className = 'sd-btn sd-btn--cash sd-btn--sm';
  back.textContent = 'Resume';
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape' || event.code === 'Escape') back.click();
  }
  back.onclick = () => {
    window.removeEventListener('keydown', escape);
    atlas.classList.add('hidden');
    onView(null);
    map.focus({ preventScroll: true });
  };
  atlas.append(...tabs, back);
  host.appendChild(atlas);
  map.onclick = () => {
    atlas.classList.remove('hidden');
    window.addEventListener('keydown', escape);
    tabs[0]!.click();
    tabs[0]!.focus();
  };
  return map;
}
