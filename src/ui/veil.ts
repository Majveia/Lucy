import type { Ctx, RealmId } from '../core/types';
import { SONGS } from '../core/types';
import { clamp, damp } from '../core/math';
import { HANDS, rose } from './glyphs';
import { el, svg } from './dom';
import type { Settings, QualityMode } from './settings';

const PLACE: Partial<Record<RealmId, [string, number, number]>> = { deep: ['the deep', 50, 50], nave: ['the nave', 18, 18], sea: ['the mirror sea', 82, 18], garden: ['the garden', 82, 82], dunes: ['the dust', 18, 82] };
export interface VeilHost { settings: Settings; apply(): void; photo(): void; hold(on: boolean): void; canTravel(): boolean }

/** Pause: the lens lets go of the world, six words remain. */
export class Veil {
  open = false; private k = 0; private root: HTMLElement; private words: HTMLElement; private panels = new Map<string, HTMLElement>(); private item = new Map<string, HTMLButtonElement>(); private panel = ''; private map!: HTMLElement; private read!: HTMLElement; private hands!: HTMLElement; private petals!: HTMLElement; private sync: (() => void)[] = []; private ticks = 0;
  constructor(parent: HTMLElement, private ctx: Ctx, private host: VeilHost) {
    const r = (this.root = el('div', 'veil', parent)); r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', 'Paused'); (r as any).inert = true; const dim = el('div', 'dim', r); dim.addEventListener('click', () => (this.panel ? this.show('') : this.close()));
    this.petals = el('div', 'petals', r); const stage = el('div', 'stage', r); this.words = el('nav', 'words', stage); this.words.setAttribute('aria-label', 'Menu');
    const word = (t: string, f: () => void) => { const b = el('button', 'word', this.words); b.type = 'button'; el('span', '', b, t); b.addEventListener('click', f); this.item.set(t, b); return b; };
    word('continue', () => this.close(true)); word('photo', () => { this.close(false, false); this.host.photo(); }); for (const t of ['sound', 'quality', 'controls', 'travel']) { const b = word(t, () => { b.focus({ preventScroll: true }); this.show(this.panel === t ? '' : t); }); b.setAttribute('aria-expanded', 'false'); }
    const wrap = el('div', 'panels', stage); const sec = (t: string) => { const s = el('section', 'panel ' + t, wrap); s.setAttribute('aria-label', t); (s as any).inert = true; const h = el('button', 'back', s); h.type = 'button'; h.setAttribute('aria-label', `${t}, back to the menu`); el('span', '', h, t); h.addEventListener('click', () => this.show('')); this.panels.set(t, s); return s; };
    this.sound(sec('sound')); this.quality(sec('quality')); this.controls(sec('controls')); this.travel(sec('travel'));
    const share = document.createElement('claude-share'); share.hidden = true; const sb = el('button', '', share, 'share'); sb.type = 'button'; r.appendChild(share);
  }
  // ------------------------------------------------------------------ pieces
  private slider(p: Element, label: string, min: number, max: number, get: () => number, set: (v: number) => void, say = (v: number) => `${Math.round(v * 100)}`) {
    const l = el('label', 'row slide', p); el('span', 'name', l, label); const i = el('input', '', l); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = '0.01'; const o = el('output', '', l); const paint = () => { const v = get(); i.value = String(v); i.style.setProperty('--v', String((v - min) / (max - min))); o.textContent = say(v); }; i.addEventListener('input', () => { set(+i.value); paint(); this.host.apply(); }); this.sync.push(paint);
  }
  private toggle(p: Element, label: string, get: () => boolean, set: (v: boolean) => void, cls = '') { const b = el('button', 'row flip ' + cls, p); b.type = 'button'; b.setAttribute('role', 'switch'); el('span', 'name', b, label); el('i', '', b); const paint = () => b.setAttribute('aria-checked', String(get())); b.addEventListener('click', () => { set(!get()); paint(); this.tick(); this.host.apply(); }); this.sync.push(paint); }
  private tick() { try { this.ctx.audio.play('ui', { gain: 0.6 }); } catch { /* silent */ } }
  private sound(p: Element) { const s = this.host.settings; this.slider(p, 'everything', 0, 1, () => s.master, v => (s.master = v)); this.slider(p, 'music', 0, 1, () => s.music, v => (s.music = v)); this.toggle(p, 'her words, written', () => s.captions, v => (s.captions = v)); }
  private quality(p: Element) {
    const s = this.host.settings, g = el('div', 'choice', p); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'quality'); const all: [QualityMode, string][] = [['auto', 'as smooth as this machine allows'], ['light', 'fewer pixels, cool and quiet'], ['balanced', 'steady, a little softer'], ['full', 'every pixel, whatever it costs']]; const note = el('p', 'note', p); const bs = all.map(([m]) => { const b = el('button', 'pick', g, m); b.type = 'button'; b.setAttribute('role', 'radio'); b.addEventListener('click', () => { s.quality = m; this.tick(); this.host.apply(); paint(); }); return b; });
    const paint = () => { bs.forEach((b, i) => b.setAttribute('aria-checked', String(all[i][0] === s.quality))); note.textContent = all.find(a => a[0] === s.quality)![1]; }; this.sync.push(paint); this.read = el('p', 'read', p);
  }
  private controls(p: Element) { const s = this.host.settings; this.hands = el('dl', 'hands', p); const o = el('div', 'opts', p); this.slider(o, 'sensitivity', 0.3, 2.5, () => s.sens, v => (s.sens = v), v => v.toFixed(1)); this.toggle(o, 'invert up and down', () => s.invertY, v => (s.invertY = v)); this.toggle(o, 'left-handed', () => s.lefty, v => (s.lefty = v), 'touch'); this.toggle(o, 'vibration', () => s.haptics, v => (s.haptics = v), 'feel'); }
  private travel(p: Element) { this.map = el('div', 'map', p); el('p', 'note', p, ''); }
  private drawMap() {
    const m = this.map; m.textContent = ''; const s = this.host.settings, here = this.ctx.realm?.id, ok = this.host.canTravel(); const ids = Object.keys(PLACE) as RealmId[]; const known = (id: RealmId) => id === here || s.seen.includes(id) || (this.ctx.story.awakened as Set<string>).has(id); const awake = this.ctx.story.awakened as Set<string>; // the way between the worlds is the rose itself: one petal for every song, the Eye where they meet
    const lines = (['nave', 'sea', 'garden', 'dunes'] as RealmId[]).map((id, i) => { let d = ''; for (let k = 0; k <= 40; k++) { const t = (k / 40 - 0.5) * (Math.PI / 2), r = 45.25 * Math.cos(2 * t), a = t + ((i * 2 - 3) * Math.PI) / 4; d += `${k ? 'L' : 'M'}${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`; } return `<path d="${d}Z" class="${awake.has(id) ? 'awake' : known(id) ? '' : 'dim'}" pathLength="1" style="--d:${i * 90}ms"/>`; }).join('');
    svg('0 0 100 100', `<defs><radialGradient id="rg" gradientUnits="userSpaceOnUse" cx="50" cy="50" r="46"><stop offset="0" stop-color="#ffc983" stop-opacity="0"/><stop offset="1" stop-color="#ffc983" stop-opacity=".2"/></radialGradient></defs>${lines}`, 'web', m); let n = 0;
    for (const id of ids) { const [name, x, y] = PLACE[id]!; const k = known(id); const b = el('button', `star${k ? '' : ' unknown'}${id === here ? ' here' : ''}${(this.ctx.story.awakened as Set<string>).has(id) ? ' awake' : ''}${id === 'deep' ? ' eye' : y < 50 ? ' up' : ''}`, m); b.type = 'button'; b.style.left = x + '%'; b.style.top = y + '%'; b.style.setProperty('--d', `${n++ * 70}ms`); el('i', '', b); el('span', '', b, k ? name : ''); b.disabled = !k || id === here || !ok; b.setAttribute('aria-label', k ? (id === here ? `${name}, you are here` : `travel to ${name}`) : 'a place you have not seen'); b.addEventListener('click', () => { this.close(true); void this.ctx.travel(id); }); }
    (this.panels.get('travel')!.querySelector('.note') as HTMLElement).textContent = !ok ? 'not now. she is speaking.' : ids.filter(id => id !== 'deep' && known(id)).length ? '' : 'places appear here once you have been there.';
  }
  // ------------------------------------------------------------------ behaviour
  private show(t: string) {
    if (this.panel === t) return; const old = this.panels.get(this.panel); if (old) { old.classList.remove('on'); (old as any).inert = true; } this.item.get(this.panel)?.setAttribute('aria-expanded', 'false'); const from = this.panel; this.panel = t; this.root.classList.toggle('deep', !!t); this.tick(); for (const [n, b] of this.item) b.classList.toggle('sel', n === t); const p = this.panels.get(t);
    if (p) { this.item.get(t)?.setAttribute('aria-expanded', 'true'); if (t === 'travel') this.drawMap(); p.classList.add('on'); (p as any).inert = false; if (this.root.classList.contains('kb')) this.list(p)[0]?.focus({ preventScroll: true }); } else if (from) this.item.get(from)?.focus({ preventScroll: true });
  }
  enter() {
    if (this.open) return; this.open = true; const { ctx } = this, i = ctx.input; i.blocked = true; i.letGo(); i.releaseLock(); this.host.hold(true); this.tick(); for (const f of this.sync) f(); const d = i.device; this.hands.textContent = ''; for (const [a, b] of HANDS[d]) { const q = el('div', '', this.hands); el('dt', '', q, a); el('dd', '', q, b); } this.root.dataset.device = d; const A = ctx.story.awakened; this.petals.textContent = ''; svg('14 2 36 36', rose(SONGS.map(s => A.has(s)), []), 'glyph rose', this.petals);
    (this.root as any).inert = false; this.root.classList.remove('deep', 'kb'); this.root.classList.add('on'); this.item.get('continue')!.focus({ preventScroll: true }); if (d === 'pad') this.root.classList.add('kb');
  }
  /** `click`: this comes from a pointer, so the page may lock it again. `free`: hand time and input back */
  close(click = false, free = true) {
    if (!this.open) return; this.open = false; this.show(''); this.root.classList.remove('on', 'kb'); (this.root as any).inert = true; (document.activeElement as HTMLElement)?.blur?.(); if (!free) return; const i = this.ctx.input; i.blocked = false; this.host.hold(false); if (click && i.device === 'mouse') i.requestLock(); this.tick();
  }
  back() { if (this.panel) this.show(''); else this.close(); }
  private list(p?: Element) { return [...(p ?? this.root).querySelectorAll<HTMLElement>('button,input')].filter(e => !(e as any).disabled && !e.closest('[inert]') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); }
  private step(d: number) { const deep = this.panels.get(this.panel); const L = deep ? this.list(deep) : this.list(this.words); if (!L.length) return; const c = L.indexOf(document.activeElement as HTMLElement); L[c < 0 ? 0 : (c + d + L.length) % L.length].focus({ preventScroll: true }); }
  /** true: this key belongs to the menu */
  key(e: KeyboardEvent) { if (e.code === 'Tab' || e.code.startsWith('Arrow') || e.code === 'Enter' || e.code === 'Space') this.root.classList.add('kb'); const range = (e.target as HTMLElement)?.tagName === 'INPUT'; if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || (e.code.startsWith('Arrow') && !range)) e.preventDefault(); return true; }
  update(dt: number) {
    const i = this.ctx.input; this.k += ((this.open ? 1 : 0) - this.k) * damp(dt, this.open ? 0.16 : 0.13); if (this.k < 0.001) this.k = 0; this.ctx.rig.veil = this.k; if (!this.open) return; const N = i.nav, f = document.activeElement as HTMLInputElement;
    if (N.y) { this.root.classList.add('kb'); this.step(N.y); } else if (N.x) { this.root.classList.add('kb'); if (f?.tagName === 'INPUT') { if (i.device === 'pad') { f.value = String(clamp(+f.value + N.x * 0.05 * (+f.max - +f.min), +f.min, +f.max)); f.dispatchEvent(new Event('input')); } } else if (!this.panel && N.x > 0 && f?.getAttribute('aria-expanded') === 'false') f.click(); else if (this.panel === 'travel' || this.panel === 'quality') this.step(N.x); else if (this.panel && N.x < 0) this.show(''); } if (N.ok) f?.click?.();
    if (this.panel === 'quality' && (this.ticks += dt) > 0.4) { this.ticks = 0; const P = this.ctx.pipeline, e = (window as any).__LUCY__?.engine; this.read.textContent = `${P.w} × ${P.h}${e ? `, ${Math.min(240, Math.round(e.fps))} frames a second` : ''}`; }
  }
}
