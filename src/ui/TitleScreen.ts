import { formatCash } from './HudController';
import { createIcon, iconHtml } from './icons';

export interface TitleScreenOptions {
  offlineAmount: number;
  savedCash: number;
  vaultStatusText?: string;
  hasSave: boolean;
  muted: boolean;
  onPlay: (claim2xOffline: boolean) => void | Promise<void>;
  /** Show the "2× Ad" offline button (off for the no-ads launch). */
  adsEnabled?: boolean;
  onOpenSettings: () => void;
  onMapView?: (zone: 'hub' | 'z1' | 'z2' | 'z3' | null) => void;
  onToggleSound: () => boolean;
}

export class TitleScreen {
  private container: HTMLDivElement;
  private soundBtn: HTMLButtonElement;
  private playBtn: HTMLButtonElement;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;
  private visible = true;
  private launching = false;

  constructor(private root: HTMLElement, private opts: TitleScreenOptions) {
    this.container = document.createElement('div');
    this.container.className = 'title-screen sd-pop-in';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-label', 'Steal & Dash Title Screen');

    // Hero logo + goal tagline
    const hero = document.createElement('div');
    hero.className = 'title-hero';
    hero.innerHTML = `
      <div class="sd-logo" aria-label="Steal and Dash">
        ${iconHtml('art-gem', 'title-logo-gem')}
        <span class="sd-logo-top">STEAL</span>
        <span class="sd-logo-bottom">&amp; DASH</span>
        ${iconHtml('art-shoe', 'title-logo-shoe')}
      </div>
      <p class="title-tagline">Dash into the vault, grab glowing relics, and outrun the Giant Warden!</p>
    `;

    // Play card
    const card = document.createElement('div');
    card.className = 'title-play-card';

    if (opts.offlineAmount > 0) {
      const banner = document.createElement('div');
      banner.className = 'title-welcome-banner';

      const textWrap = document.createElement('div');
      textWrap.className = 'title-welcome-text';
      const coinIcon = createIcon('art-cash');
      const msg = document.createElement('span');
      msg.textContent = `Welcome back! +${formatCash(opts.offlineAmount)} earned while away`;
      textWrap.append(coinIcon, msg);

      const doubleBtn = document.createElement('button');
      doubleBtn.type = 'button';
      doubleBtn.className = 'sd-btn sd-btn--gold sd-btn--sm';
      doubleBtn.textContent = '2× Ad';
      doubleBtn.addEventListener('click', () => {
        void this.triggerPlay(true);
      });

      if (opts.adsEnabled) banner.append(textWrap, doubleBtn);
      else banner.append(textWrap);
      card.appendChild(banner);
    } else if (opts.hasSave) {
      const banner = document.createElement('div');
      banner.className = 'title-welcome-banner';
      const textWrap = document.createElement('div');
      textWrap.className = 'title-welcome-text';
      const starIcon = createIcon('art-star');
      const msg = document.createElement('span');
      msg.textContent = `Welcome back! Vault cash: ${formatCash(opts.savedCash)}`;
      textWrap.append(starIcon, msg);
      banner.appendChild(textWrap);
      card.appendChild(banner);
    }

    if (opts.vaultStatusText) {
      const capNote = document.createElement('div');
      capNote.className = 'modal-sub title-vault-cap';
      capNote.style.textAlign = 'center';
      capNote.style.margin = '2px 0 4px';
      capNote.textContent = opts.vaultStatusText;
      card.appendChild(capNote);
    }

    this.playBtn = document.createElement('button');
    this.playBtn.type = 'button';
    this.playBtn.className = 'sd-btn sd-btn--cash title-play-btn';
    this.playBtn.append(createIcon('play'), document.createTextNode('PLAY'));
    this.playBtn.addEventListener('click', () => {
      void this.triggerPlay(false);
    });

    const subRow = document.createElement('div');
    subRow.className = 'title-sub-actions';

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'sd-btn sd-btn--primary sd-btn--sm';
    settingsBtn.append(createIcon('art-cog'), document.createTextNode('Settings'));
    settingsBtn.addEventListener('click', () => opts.onOpenSettings());

    this.soundBtn = document.createElement('button');
    this.soundBtn.type = 'button';
    this.soundBtn.className = 'sd-btn sd-btn--muted sd-btn--sm';
    this.renderSoundBtn(opts.muted);
    this.soundBtn.addEventListener('click', () => {
      const nextMuted = opts.onToggleSound();
      this.renderSoundBtn(nextMuted);
    });

    subRow.append(settingsBtn, this.soundBtn);
    card.append(this.playBtn, subRow);
    this.container.append(hero, card);
    const atlas = document.createElement('div');
    atlas.className = 'title-atlas hidden';
    const map = document.createElement('button');
    map.className = 'sd-btn sd-btn--gold sd-btn--sm';
    map.textContent = 'Map';
    const showAtlas = (open: boolean) => {
      hero.classList.toggle('hidden', open);
      card.classList.toggle('hidden', open);
      atlas.classList.toggle('hidden', !open);
      this.container.classList.toggle('viewing-map', open);
      if (!open) {
        opts.onMapView?.(null);
        map.focus();
      }
    };
    if (opts.onMapView) {
      const tabs = [['hub', 'Home Plaza'], ['z1', 'Gold Bank'], ['z2', 'Laser Hall'], ['z3', 'Deep Vault']] as const;
      for (const [zone, label] of tabs) {
        const btn = document.createElement('button');
        btn.className = 'sd-btn sd-btn--sm sd-btn--muted';
        btn.textContent = label;
        btn.onclick = () => {
          for (const tab of atlas.querySelectorAll('button:not(:last-child)')) tab.setAttribute('aria-pressed', String(tab === btn));
          atlas.dataset.zone = zone;
          atlas.dataset.title = label;
          opts.onMapView?.(zone);
        };
        atlas.append(btn);
      }
      const back = document.createElement('button');
      back.className = 'sd-btn sd-btn--cash sd-btn--sm';
      back.textContent = 'Back';
      back.onclick = () => showAtlas(false);
      atlas.append(back);
      map.onclick = () => {
        showAtlas(true);
        const home = atlas.querySelector('button')!;
        home.click();
        home.focus();
      };
      subRow.prepend(map);
      this.container.append(atlas);
    }
    this.root.appendChild(this.container);

    this.keyListener = (e: KeyboardEvent) => {
      if (!this.visible || this.launching) return;
      if (e.code === 'Escape' && !atlas.classList.contains('hidden')) showAtlas(false);
      if (e.code === 'Enter' && atlas.classList.contains('hidden') && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        void this.triggerPlay(false);
      }
    };
    window.addEventListener('keydown', this.keyListener);
  }

  private renderSoundBtn(muted: boolean): void {
    this.soundBtn.innerHTML = '';
    this.soundBtn.append(
      createIcon(muted ? 'sound-off' : 'sound'),
      document.createTextNode(muted ? 'Sound: OFF' : 'Sound: ON')
    );
  }

  private async triggerPlay(doubleOffline: boolean): Promise<void> {
    if (!this.visible || this.launching) return;
    this.launching = true;
    this.playBtn.disabled = true;
    try {
      await this.opts.onPlay(doubleOffline);
    } finally {
      this.launching = false;
      this.playBtn.disabled = false;
    }
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.container.classList.add('hidden');
    if (this.keyListener) {
      window.removeEventListener('keydown', this.keyListener);
      this.keyListener = null;
    }
  }

  dispose(): void {
    this.hide();
    this.container.remove();
  }
}
