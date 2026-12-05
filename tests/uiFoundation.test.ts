import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIcon, iconHtml, injectIconSprite, type IconName } from '../src/ui/icons';
import { Toasts } from '../src/ui/Toasts';

function readText(relPath: string): string {
  const bytes = readFileSync(resolve(process.cwd(), relPath));
  return new TextDecoder('utf-8').decode(bytes);
}

describe('Phase 0 UI Foundation', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ships self-hosted Latin woff2 fonts within size budget', () => {
    const lilita = readFileSync(resolve(process.cwd(), 'public/assets/fonts/lilita-one-latin.woff2'));
    const fredoka = readFileSync(resolve(process.cwd(), 'public/assets/fonts/fredoka-latin.woff2'));
    expect(lilita.byteLength).toBeGreaterThan(0);
    expect(fredoka.byteLength).toBeGreaterThan(0);
    expect(lilita.byteLength + fredoka.byteLength).toBeLessThan(100 * 1024);

    const html = readText('index.html');
    expect(html).toContain('./assets/fonts/lilita-one-latin.woff2');
    expect(html).toContain('./assets/fonts/fredoka-latin.woff2');
    expect(html).not.toContain('fonts.googleapis.com');
  });

  it('splits CSS cleanly with tokens.css imported first', () => {
    const styles = ['tokens.css', 'components.css', 'loading.css', 'hud.css', 'modals.css'];
    for (const file of styles) {
      expect(readText(`src/styles/${file}`).length).toBeGreaterThan(0);
    }
    expect(() => readFileSync(resolve(process.cwd(), 'src/styles/main.css'))).toThrow();

    const mainTs = readText('src/main.ts');
    const tokenImportIdx = mainTs.indexOf("./styles/tokens.css'");
    const compImportIdx = mainTs.indexOf("./styles/components.css'");
    expect(tokenImportIdx).toBeGreaterThan(-1);
    expect(compImportIdx).toBeGreaterThan(tokenImportIdx);
  });

  it('injects inline SVG sprite with all required chunky glyphs', () => {
    injectIconSprite();
    injectIconSprite(); // idempotent
    const sprites = document.querySelectorAll('#sd-svg-sprite');
    expect(sprites.length).toBe(1);

    const required: IconName[] = [
      'coin',
      'paw',
      'gear',
      'star',
      'rebirth',
      'shop',
      'quest',
      'settings',
      'sound',
    ];
    for (const name of required) {
      expect(document.getElementById(`sd-icon-${name}`)).not.toBeNull();
    }

    const svg = createIcon('coin', 'test-cls');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('class')).toContain('sd-icon');
    expect(svg.getAttribute('class')).toContain('test-cls');
    expect(svg.querySelector('use')?.getAttribute('href')).toBe('#sd-icon-coin');

    expect(iconHtml('paw')).toContain('#sd-icon-paw');
  });

  it('stacks and auto-dismisses toasts cleanly', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const toasts = new Toasts(host);

    toasts.show('Pad unlocked!', { variant: 'success', icon: 'check' });
    expect(host.querySelectorAll('.sd-toast').length).toBe(1);
    expect(host.textContent).toContain('Pad unlocked!');

    for (let i = 0; i < 5; i++) {
      toasts.show(`Msg ${i}`);
    }
    // Capped at 4 visible toasts
    expect(host.querySelectorAll('.sd-toast').length).toBe(4);

    vi.advanceTimersByTime(3300);
    expect(host.querySelectorAll('.sd-toast').length).toBe(0);
  });
});
