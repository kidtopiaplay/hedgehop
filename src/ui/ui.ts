// The DOM layer: HUD, title, menus, end card, arrow pad (§3, §8, §10, §A). Frosted-glass
// pills in the site's Frutiger Aero style. The HUD has no words — a number and shapes — and
// every menu label sits beside an icon, so the game plays fully with the strings blanked.
//
// Keyboard: menus are real <button>s with visible focus; arrows move focus, Enter/Space
// activate, Esc goes back. Corner buttons are at least 48 px and never trigger a hop.

import { LOOK_ROWS } from '../sim/constants.js';
import { t, type StringKey } from '../i18n/index.js';
import { ICON, LOOK_ICONS } from './icons.js';

const LOOK_KEYS: StringKey[] = ['look.scarf', 'look.acorn', 'look.backpack', 'look.crown', 'look.explorer', 'look.golden'];

export function lookName(i: number): string {
  return i < 0 ? t('looks.none') : t(LOOK_KEYS[i]!);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

function button(cls: string, icon: string, label: string, aria?: string): HTMLButtonElement {
  const b = el('button', cls);
  b.type = 'button';
  b.innerHTML = `<span class="ico">${icon}</span>${label ? `<span class="lbl">${escapeHtml(label)}</span>` : ''}`;
  if (aria ?? label) b.setAttribute('aria-label', aria ?? label);
  return b;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export interface EndData {
  rows: number;
  berries: number;
  best: number;
  newBest: boolean;
  newLooks: number[];
}

export interface SettingsView {
  muted: boolean;
  music: boolean;
  pad: boolean;
  gentle: boolean;
}

export interface UiHandlers {
  pause(): void;
  resume(): void;
  restart(): void;
  home(): void;
  toggleMute(): void;
  setSetting(key: 'sound' | 'music' | 'pad' | 'gentle'): void;
  chooseLook(i: number): void;
  hop(dir: number): void;
  /** Any overlay closed. */
  overlayClosed(): void;
}

type Overlay = null | 'pause' | 'settings' | 'looks' | 'end';

export class Ui {
  readonly root: HTMLElement;
  readonly touch: HTMLElement;
  #hud: HTMLElement;
  #rows: HTMLElement;
  #rowNum: HTMLElement;
  #curls: HTMLElement;
  #meter: HTMLElement;
  #mute: HTMLButtonElement;
  #pauseBtn: HTMLButtonElement;
  #title: HTMLElement;
  #gear: HTMLButtonElement;
  #looksBtn: HTMLButtonElement;
  #pad: HTMLElement;
  #scrim: HTMLElement;
  #card: HTMLElement;
  #confetti: HTMLElement;
  #overlay: Overlay = null;
  #back: (() => void) | null = null;
  #settings: () => SettingsView;
  #looks: () => { unlocked: number[]; current: number };
  reduced = false;

  constructor(
    root: HTMLElement,
    readonly h: UiHandlers,
    settings: () => SettingsView,
    looks: () => { unlocked: number[]; current: number },
  ) {
    this.root = root;
    this.#settings = settings;
    this.#looks = looks;

    this.touch = el('div', 'touch');
    this.touch.setAttribute('role', 'application');
    this.touch.setAttribute('aria-label', t('aria.game'));
    this.touch.tabIndex = 0;
    root.append(this.touch);

    // HUD.
    this.#hud = el('div', 'hud hidden');
    this.#rows = el('div', 'pill rows');
    this.#rows.innerHTML = `<span class="ico">${ICON.paw}</span>`;
    this.#rowNum = el('span', 'num', '0');
    this.#rows.append(this.#rowNum);
    const status = el('div', 'pill status');
    this.#curls = el('div', 'curls');
    for (let i = 0; i < 3; i++) this.#curls.append(el('span', 'curl', ICON.curl));
    this.#meter = el('div', 'meter');
    for (let i = 0; i < 10; i++) this.#meter.append(el('span', 'pip'));
    status.append(this.#curls, this.#meter);
    const left = el('div', 'hud-left');
    left.append(this.#rows, status);
    this.#mute = button('round mute', ICON.soundOn, '', t('aria.mute'));
    this.#pauseBtn = button('round', ICON.pause, '', t('aria.pause'));
    const right = el('div', 'hud-right');
    right.append(this.#mute, this.#pauseBtn);
    this.#hud.append(left, right);
    root.append(this.#hud);

    // Title.
    this.#title = el('div', 'title');
    const pill = el('div', 'pill title-pill', '<span class="hedge">Hedgehop</span>');
    this.#looksBtn = button('round corner tl', ICON.hanger, '', t('aria.looks'));
    this.#gear = button('round corner tr', ICON.gear, '', t('aria.settings'));
    this.#title.append(this.#looksBtn, pill, this.#gear);
    root.append(this.#title);

    // Arrow pad (§10): four 72 px buttons along the bottom.
    this.#pad = el('div', 'pad hidden');
    const dirs: [number, StringKey, string][] = [
      [2, 'aria.left', 'l'],
      [1, 'aria.down', 'd'],
      [0, 'aria.up', 'u'],
      [3, 'aria.right', 'r'],
    ];
    for (const [d, key, cls] of dirs) {
      const b = button(`padbtn ${cls}`, ICON.arrow, '', t(key));
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.h.hop(d);
      });
      b.addEventListener('click', (e) => {
        // Keyboard activation (pointer already hopped on pointerdown).
        if ((e as MouseEvent).detail === 0) this.h.hop(d);
      });
      this.#pad.append(b);
    }
    root.append(this.#pad);

    this.#scrim = el('div', 'scrim hidden');
    this.#card = el('div', 'card');
    this.#card.setAttribute('role', 'dialog');
    this.#card.setAttribute('aria-modal', 'true');
    this.#scrim.append(this.#card);
    this.#confetti = el('div', 'confetti');
    root.append(this.#confetti, this.#scrim);

    for (const b of [this.#mute, this.#pauseBtn, this.#gear, this.#looksBtn]) {
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
    this.#mute.addEventListener('click', () => this.h.toggleMute());
    this.#pauseBtn.addEventListener('click', () => this.h.pause());
    this.#gear.addEventListener('click', () => this.openSettings(() => this.close()));
    this.#looksBtn.addEventListener('click', () => this.openLooks());

    this.#card.addEventListener('keydown', (e) => this.#menuKey(e));
  }

  get overlay(): Overlay {
    return this.#overlay;
  }

  showTitle(on: boolean): void {
    this.#title.classList.toggle('gone', !on);
    this.#hud.classList.toggle('hidden', on);
  }

  setPad(on: boolean): void {
    this.#pad.classList.toggle('hidden', !on);
  }

  setRows(n: number): void {
    this.#rowNum.textContent = String(n);
    this.#rows.setAttribute('aria-label', t('aria.rows', { n }));
  }

  setCurls(n: number): void {
    this.#curls.querySelectorAll('.curl').forEach((c, i) => {
      c.classList.toggle('lost', i >= n);
      c.classList.toggle('last', n === 1 && i === 0);
    });
    this.#curls.setAttribute('aria-label', t('aria.curls', { n }));
  }

  setMeter(n: number): void {
    this.#meter.querySelectorAll('.pip').forEach((p, i) => p.classList.toggle('on', i < n));
  }

  setMuted(m: boolean): void {
    this.#mute.querySelector('.ico')!.innerHTML = m ? ICON.soundOff : ICON.soundOn;
    this.#mute.setAttribute('aria-label', m ? t('aria.unmute') : t('aria.mute'));
    this.#mute.setAttribute('aria-pressed', String(m));
  }

  /** Little pop on the paw pill when a blanket is reached. */
  celebrate(): void {
    this.#rows.classList.remove('pop');
    void this.#rows.offsetWidth;
    this.#rows.classList.add('pop');
  }

  // ---- overlays -------------------------------------------------------------------------

  #open(kind: Overlay, title: string, titleIcon: string, back: (() => void) | null): HTMLElement {
    this.#overlay = kind;
    this.#back = back;
    this.#card.innerHTML = '';
    this.#card.className = `card card-${kind}`;
    const head = el('h2', 'card-title', `<span class="ico">${titleIcon}</span><span>${escapeHtml(title)}</span>`);
    this.#card.setAttribute('aria-label', title || 'Hedgehop');
    this.#card.append(head);
    this.#scrim.classList.remove('hidden');
    this.root.classList.add('menu-open');
    return this.#card;
  }

  #focusFirst(sel = 'button'): void {
    const b = this.#card.querySelector<HTMLButtonElement>(sel);
    b?.focus({ preventScroll: true });
  }

  openPause(): void {
    const c = this.#open('pause', t('pause.title'), ICON.pause, () => this.h.resume());
    const list = el('div', 'menu');
    const items: [string, StringKey, () => void][] = [
      [ICON.play, 'pause.resume', () => this.h.resume()],
      [ICON.restart, 'pause.restart', () => this.h.restart()],
      [ICON.gear, 'pause.settings', () => this.openSettings(() => this.openPause())],
      [ICON.home, 'pause.home', () => this.h.home()],
    ];
    for (const [icon, key, fn] of items) {
      const b = button('menu-btn', icon, t(key));
      b.addEventListener('click', fn);
      list.append(b);
    }
    list.firstElementChild?.classList.add('primary');
    c.append(list);
    this.#focusFirst();
  }

  openSettings(back: () => void): void {
    const c = this.#open('settings', t('settings.title'), ICON.gear, back);
    const list = el('div', 'menu');
    const s = this.#settings();
    const rows: ['sound' | 'music' | 'pad' | 'gentle', string, StringKey, boolean, StringKey | null][] = [
      ['sound', ICON.soundOn, 'settings.sound', !s.muted, null],
      ['music', ICON.music, 'settings.music', s.music, null],
      ['pad', ICON.pad, 'settings.pad', s.pad, null],
      ['gentle', ICON.turtle, 'settings.gentle', s.gentle, 'settings.gentleHint'],
    ];
    for (const [key, icon, label, on, hint] of rows) {
      const b = button('menu-btn toggle', icon, t(label));
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(on));
      const state = el('span', `state ${on ? 'on' : ''}`, `<span class="knob"></span>`);
      state.setAttribute('aria-hidden', 'true');
      b.append(state);
      if (hint) {
        const hEl = el('span', 'hint', escapeHtml(t(hint)));
        b.querySelector('.lbl')?.append(hEl);
      }
      b.addEventListener('click', () => {
        this.h.setSetting(key);
        const now = this.#settings();
        const val = key === 'sound' ? !now.muted : now[key];
        b.setAttribute('aria-checked', String(val));
        state.classList.toggle('on', val);
      });
      list.append(b);
    }
    const backBtn = button('menu-btn back', ICON.back, t('common.back'));
    backBtn.addEventListener('click', () => back());
    list.append(backBtn);
    c.append(list);
    this.#focusFirst();
  }

  openLooks(): void {
    const c = this.#open('looks', t('looks.title'), ICON.hanger, () => this.close());
    const grid = el('div', 'looks');
    const { unlocked, current } = this.#looks();
    for (let i = -1; i < LOOK_ROWS.length; i++) {
      const locked = i >= 0 && !unlocked.includes(i);
      const b = el('button', `look ${locked ? 'locked' : ''} ${current === i ? 'chosen' : ''}`);
      b.type = 'button';
      const label = locked ? t('looks.locked', { n: LOOK_ROWS[i]! }) : lookName(i);
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(current === i));
      b.innerHTML = `<span class="look-art">${LOOK_ICONS[i + 1]}</span>${
        locked ? `<span class="badge">${LOOK_ROWS[i]}</span>` : ''
      }<span class="lbl">${escapeHtml(locked ? '' : lookName(i))}</span>`;
      if (locked) b.setAttribute('aria-disabled', 'true');
      b.addEventListener('click', () => {
        if (locked) return;
        this.h.chooseLook(i);
        grid.querySelectorAll('.look').forEach((x) => {
          x.classList.remove('chosen');
          x.setAttribute('aria-pressed', 'false');
        });
        b.classList.add('chosen');
        b.setAttribute('aria-pressed', 'true');
      });
      grid.append(b);
    }
    const backBtn = button('menu-btn back', ICON.back, t('common.back'));
    backBtn.addEventListener('click', () => this.close());
    c.append(grid, backBtn);
    this.#focusFirst('.look.chosen');
  }

  openEnd(d: EndData, again: () => void, home: () => void): void {
    const c = this.#open('end', t('end.title'), ICON.z, null);
    const stats = el('div', 'stats');
    stats.innerHTML = `
      <div class="stat"><span class="ico">${ICON.paw}</span><b>${d.rows}</b><span class="lbl">${escapeHtml(t('end.rows'))}</span></div>
      <div class="stat"><span class="ico">${ICON.berry}</span><b>${d.berries}</b><span class="lbl">${escapeHtml(t('end.berries'))}</span></div>`;
    c.append(stats);
    if (d.newBest) {
      c.append(el('div', 'best new', `<span class="ico">${ICON.pennant}</span><span>${escapeHtml(t('end.newBest'))}</span>`));
    } else {
      c.append(el('div', 'best', `<span class="ico">${ICON.pennant}</span><span>${escapeHtml(t('end.best', { n: d.best }))}</span>`));
    }
    for (const i of d.newLooks) {
      c.append(
        el('div', 'newlook', `<span class="look-art">${LOOK_ICONS[i + 1]}</span><span>${escapeHtml(t('end.newLook', { name: lookName(i) }))}</span>`),
      );
    }
    const row = el('div', 'end-actions');
    const a = button('menu-btn primary big', ICON.restart, t('end.again'));
    a.addEventListener('click', again);
    const hm = button('menu-btn small', ICON.home, t('end.home'));
    hm.addEventListener('click', home);
    row.append(a, hm);
    c.append(row);
    a.focus({ preventScroll: true });
    if (d.newBest && !this.reduced) this.#confettiBurst();
  }

  close(): void {
    this.#overlay = null;
    this.#back = null;
    this.#scrim.classList.add('hidden');
    this.root.classList.remove('menu-open');
    this.#card.innerHTML = '';
    this.#confetti.innerHTML = '';
    this.touch.focus({ preventScroll: true });
    this.h.overlayClosed();
  }

  /** Esc inside a menu. */
  back(): void {
    if (this.#back) this.#back();
  }

  #menuKey(e: KeyboardEvent): void {
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];
    if (keys.includes(e.key)) {
      const items = [...this.#card.querySelectorAll<HTMLButtonElement>('button')];
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
      const next = items[(i + (fwd ? 1 : -1) + items.length) % items.length];
      next?.focus();
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.back();
    }
  }

  #confettiBurst(): void {
    this.#confetti.innerHTML = '';
    const colors = ['#ff7aa8', '#ffd84a', '#ffffff', '#7fd1ae', '#ffa94d'];
    for (let i = 0; i < 28; i++) {
      const p = el('span', 'petal');
      p.style.left = `${(i * 37) % 100}%`;
      p.style.background = colors[i % colors.length]!;
      p.style.animationDelay = `${(i % 7) * 0.12}s`;
      p.style.animationDuration = `${2.4 + (i % 5) * 0.3}s`;
      this.#confetti.append(p);
    }
  }
}
