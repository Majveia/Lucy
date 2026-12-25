import type { Ctx, RealmId } from '../core/types';
import { clamp, damp } from '../core/math';
import { HANDS } from './glyphs';
import { PETAL, at, leaf, petal } from './halo';
import { exit } from './icons';
import type { Ring } from './ring';
import { edges, el, svg } from './dom';
import type { Settings, QualityMode } from './settings';

const PLACE: Partial<Record<RealmId, [string, number, number]>> = { deep: ['the deep', 50, 50], nave: ['the nave', 18, 18], sea: ['the mirror sea', 82, 18], garden: ['the garden', 82, 82], dunes: ['the dust', 18, 82] };
/** six lights, clockwise from the top */
const LIGHTS = ['continue', 'photo', 'sound', 'travel', 'quality', 'controls'] as const; type Light = (typeof LIGHTS)[number]; const STEP = Math.PI / 3;
export interface VeilHost { settings: Settings; apply(): void; photo(): void; hold(on: boolean): void; canTravel(): boolean }

/**
 * Pause. The instrument (ring.ts) comes out of its corner and its hand deals out six petals with the world still behind them.
 * Here are only the words on them, the glass under the finger and the pages; what turns and shines is the ring.
 */
export class Veil {
  open = false; private k = 0; private root: HTMLElement; private wheel: HTMLElement; private items = new Map<Light, { b: HTMLButtonElement; state: HTMLElement; say: HTMLElement; i: number; x: number; y: number; was: string }>(); private panels = new Map<string, HTMLElement>(); private panel = ''; private sel = -1; private corner: HTMLButtonElement; private map!: HTMLElement; private read!: HTMLElement; private hands!: HTMLElement; private sync: (() => void)[] = []; private ticks = 0;
  constructor(parent: HTMLElement, private ctx: Ctx, private host: VeilHost, private ring: Ring) {
    const r = (this.root = el('div', 'veil', parent)); r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', 'Paused'); (r as any).inert = true; ring.dim.addEventListener('click', () => this.open && this.back());
    const w = (this.wheel = el('nav', 'wheel', r)); w.setAttribute('aria-label', 'Menu'); LIGHTS.forEach((t, i) => this.light(t, i));
    const hub = el('button', 'hub', w); hub.type = 'button'; hub.tabIndex = -1; hub.setAttribute('aria-label', 'continue'); hub.addEventListener('click', () => this.close(true));
    const wrap = el('div', 'panels', r); const sec = (t: string) => { const s = el('section', 'panel ' + t, wrap); s.setAttribute('aria-label', t); (s as any).inert = true; el('h2', '', s, t); this.panels.set(t, s); return s; };
    this.sound(sec('sound')); this.quality(sec('quality')); this.controls(sec('controls')); this.travel(sec('travel'));
    this.corner = el('button', 'corner', r); this.corner.type = 'button'; svg('-34 -34 68 68', exit(), 'key', this.corner); /* a key goes back one step, a cross closes everything */ this.corner.addEventListener('click', () => (this.ctx.input.device === 'mouse' ? this.back(true) : this.close(true)));
    const share = document.createElement('claude-share'); share.hidden = true; const sb = el('button', '', share, 'share'); sb.type = 'button'; r.appendChild(share); addEventListener('resize', () => this.layout()); this.layout();
  }
  /** one petal: the glass that is touched, a word and how things stand */
  private light(t: Light, i: number) {
    const p = petal(i * STEP), xs = p.map(v => v[0]), ys = p.map(v => v[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0; const b = el('button', 'petal', this.wheel); b.type = 'button'; const R = (v: number) => `calc(var(--r)*${(v / 100).toFixed(4)})`; Object.assign(b.style, { left: R(x0), top: R(y0), width: R(w), height: R(h) });
    el('i', 'glass', b).style.clipPath = `polygon(${p.map(v => `${(((v[0] - x0) / w) * 100).toFixed(2)}% ${(((v[1] - y0) / h) * 100).toFixed(2)}%`).join(',')})`; const say = el('span', 'say', b); el('b', '', say, t); const state = el('em', '', say);
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.point(i); }); b.addEventListener('pointerleave', () => { if (this.panel) this.point(this.items.get(this.panel as Light)!.i); }); b.addEventListener('focus', () => this.point(i));
    b.addEventListener('click', () => { if (t === 'continue') this.close(true); else if (t === 'photo') { this.point(i); this.close(false, false); this.host.photo(); } else { b.focus({ preventScroll: true }); this.show(this.panel === t ? '' : t); } }); if (this.isPanel(t)) b.setAttribute('aria-expanded', 'false'); this.items.set(t, { b, state, say, i, x: x0, y: y0, was: '' });
  }
  private isPanel(t: string) { return t !== 'continue' && t !== 'photo'; }
  /** turn the hand to a petal, the short way round */
  private point(i: number) { if (i === this.sel) return; this.sel = i; for (const v of this.items.values()) v.b.classList.toggle('sel', v.i === i); this.ring.select(i); }
  private layout() {
    const W = innerWidth, H = innerHeight, tall = H > W * 1.05, e = edges(), px = (k: string, v: number) => this.root.style.setProperty(k, v.toFixed(1) + 'px'); const R = Math.min(Math.min(W, H) < 520 ? 155 : 190, (H - 78) / 2, (W - e.l - e.r) / 2 - 14), y = tall ? H * 0.47 : Math.min(H / 2, H - 49 - R); this.root.classList.toggle('tall', tall); this.ring.dim.classList.toggle('tall', tall); px('--R', R); this.ring.place('menu', W / 2, y - R, R);
    if (tall) { const r = R * clamp((H * 0.36) / (2 * R + 32), 0.6, 0.86), top = e.t + 22; this.ring.place('page', W / 2, top, r); px('--pl', Math.max(e.l, W * 0.075)); px('--pt', top + 2 * r + 26); px('--pw', Math.min(W * 0.85, W - 2 * e.l)); }
    else { const T = R + 18, gap = clamp(W * 0.045, 28, 72), pw = Math.min(440, W - 2 * T - gap - e.l - Math.max(e.r, e.sr + 74)) /* clear of the way out in the corner */, x = Math.max(T + e.l, (W - (2 * T + gap + pw)) / 2 + T); this.ring.place('page', x, y - R, R); px('--pl', x + T + gap); px('--pt', y); px('--pw', pw); } this.seat();
  }
  /** the glass to touch stands where the rose is going to be, not where it is just now: nobody has to wait for it */
  private seat() { const p = this.ring.at[this.panel ? 'page' : 'menu'], d = this.ring.dim.style; this.wheel.style.transform = `translate3d(${p.x}px,${p.top + p.r}px,0)`; this.wheel.style.setProperty('--r', p.r + 'px'); d.setProperty('--x', p.x + 'px'); d.setProperty('--y', p.top + p.r + 'px'); d.setProperty('--R', p.r + 'px'); }
  private words() { const p = this.ring.at[this.panel ? 'page' : 'menu']; for (const v of this.items.values()) { const q = this.ring.petal(v.i), o = q.k * (this.panel && v.i !== this.sel ? 0.66 : 1), t = `translate3d(${(q.x - p.x - (v.x * p.r) / 100).toFixed(1)}px,${(q.y - p.top - p.r - (v.y * p.r) / 100).toFixed(1)}px,0) translate(-50%,-50%) scale(${q.s.toFixed(3)})`; if (t + o === v.was) continue; v.was = t + o; v.say.style.transform = t; v.say.style.opacity = o.toFixed(3); } }
  // ------------------------------------------------------------------ pieces
  private slider(p: Element, label: string, min: number, max: number, get: () => number, set: (v: number) => void, say = (v: number) => `${Math.round(v * 100)}`) {
    const l = el('label', 'row slide', p); el('span', 'name', l, label); const i = el('input', '', l); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = '0.01'; const o = el('output', '', l), part = () => (get() - min) / (max - min), show = () => { this.ring.gauge = part(); }; const paint = () => { const v = get(); i.value = String(v); i.style.setProperty('--v', String(part())); o.textContent = say(v); }; i.addEventListener('input', () => { set(+i.value); paint(); show(); this.states(); this.host.apply(); }); for (const k of ['pointerenter', 'focus'] as const) i.addEventListener(k, show); this.sync.push(paint);
  }
  private toggle(p: Element, label: string, get: () => boolean, set: (v: boolean) => void, cls = '') { const b = el('button', 'row flip ' + cls, p); b.type = 'button'; b.setAttribute('role', 'switch'); el('span', 'name', b, label); const w = el('em', '', b); el('i', '', b); const paint = () => { b.setAttribute('aria-checked', String(get())); w.textContent = get() ? 'on' : 'off'; }; b.addEventListener('click', () => { set(!get()); paint(); this.tick(); this.host.apply(); }); this.sync.push(paint); }
  private tick() { try { this.ctx.audio.play('ui', { gain: 0.6 }); } catch { /* silent */ } }
  private sound(p: Element) { const s = this.host.settings; this.slider(p, 'everything', 0, 1, () => s.master, v => (s.master = v)); this.slider(p, 'music', 0, 1, () => s.music, v => (s.music = v)); this.toggle(p, 'her words, written', () => s.captions, v => (s.captions = v)); }
  private quality(p: Element) {
    const s = this.host.settings, g = el('div', 'choice', p); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'quality'); const all: [QualityMode, string][] = [['auto', 'as smooth as this machine allows'], ['light', 'fewer pixels, cool and quiet'], ['balanced', 'steady, a little softer'], ['full', 'every pixel, whatever it costs']];
    const paint = () => bs.forEach((b, i) => b.setAttribute('aria-checked', String(all[i][0] === s.quality))); const bs = all.map(([m, why]) => { const b = el('button', 'row pick', g); b.type = 'button'; b.setAttribute('role', 'radio'); el('i', '', b); el('span', 'name', b, m); el('em', '', b, why); b.addEventListener('click', () => { s.quality = m; this.tick(); this.host.apply(); paint(); this.states(); this.ring.gauge = this.gaugeOf('quality'); }); return b; }); this.sync.push(paint); this.read = el('p', 'read', p);
  }
  private controls(p: Element) { const s = this.host.settings; this.hands = el('dl', 'hands', p); const o = el('div', 'opts', p); this.slider(o, 'sensitivity', 0.3, 2.5, () => s.sens, v => (s.sens = v), v => v.toFixed(1)); this.toggle(o, 'invert up and down', () => s.invertY, v => (s.invertY = v)); this.toggle(o, 'left-handed', () => s.lefty, v => (s.lefty = v), 'touch'); this.toggle(o, 'vibration', () => s.haptics, v => (s.haptics = v), 'feel'); }
  private travel(p: Element) { this.map = el('div', 'map', p); el('p', 'note', p, ''); }
  private drawMap() {
    const m = this.map; m.textContent = ''; const s = this.host.settings, here = this.ctx.realm?.id, ok = this.host.canTravel(); const ids = Object.keys(PLACE) as RealmId[]; const awake = this.ctx.story.awakened as Set<string>, known = (id: RealmId) => id === here || s.seen.includes(id) || awake.has(id); // the way between the worlds is the same rose with four leaves: one for every song, the Eye where they meet
    const leaves = (['nave', 'sea', 'garden', 'dunes'] as RealmId[]).map((id, i) => `<path d="${leaf(90, ((i * 2 - 1) * Math.PI) / 4)}" class="${awake.has(id) ? 'awake' : known(id) ? '' : 'dim'}" pathLength="1" style="--d:${i * 90}ms"/>`).join('');
    svg('-100 -100 200 200', leaves, 'web', m); let n = 0;
    for (const id of ids) { const [name, x, y] = PLACE[id]!; const k = known(id); const b = el('button', `star${k ? '' : ' unknown'}${id === here ? ' here' : ''}${awake.has(id) ? ' awake' : ''}${id === 'deep' ? ' eye' : y < 50 ? ' up' : ''}`, m); b.type = 'button'; b.style.left = x + '%'; b.style.top = y + '%'; b.style.setProperty('--d', `${n++ * 70}ms`); el('i', '', b); el('span', '', b, k ? name : ''); b.disabled = !k || id === here || !ok; b.setAttribute('aria-label', k ? (id === here ? `${name}, you are here` : `travel to ${name}`) : 'a place you have not seen'); b.addEventListener('click', () => { this.close(true); void this.ctx.travel(id); }); }
    (this.panels.get('travel')!.querySelector('.note') as HTMLElement).textContent = !ok ? 'Not now. She is speaking.' : ids.filter(id => id !== 'deep' && known(id)).length ? '' : 'Places appear here once you have been there.';
  }
  /** how things stand, under each word */
  private states() {
    const s = this.host.settings, d = this.ctx.input.device, A = this.ctx.story.awakened as Set<string>; const say: Record<Light, string> = { continue: '', photo: '', sound: s.master < 0.01 ? 'off' : s.master > 0.99 ? 'on' : `${Math.round(s.master * 100)}`, quality: s.quality, controls: d === 'touch' ? 'touch' : d === 'pad' ? 'gamepad' : 'keyboard', travel: PLACE[this.ctx.realm?.id as RealmId]?.[0].replace(/^the /, '') ?? '' }; void A;
    for (const [t, v] of this.items) { v.state.textContent = say[t]; v.b.setAttribute('aria-label', say[t] ? `${t}, ${say[t]}` : t); }
  }
  private gaugeOf(t: string) { const s = this.host.settings; return t === 'sound' ? s.master : t === 'quality' ? { light: 0.25, balanced: 0.5, auto: 0.75, full: 1 }[s.quality] : t === 'controls' ? (s.sens - 0.3) / 2.2 : t === 'travel' ? (this.ctx.story.awakened as Set<string>).size / 4 : 0; }
  // ------------------------------------------------------------------ behaviour
  private show(t: string) {
    if (this.panel === t) return; const old = this.panels.get(this.panel); if (old) { old.classList.remove('on'); (old as any).inert = true; } const last = this.items.get(this.panel as Light); last?.b.setAttribute('aria-expanded', 'false'); this.panel = t; this.root.classList.toggle('deep', !!t); this.ring.dim.classList.toggle('deep', !!t); if (this.open) { this.ring.go(t ? 'page' : 'menu'); this.tick(); } this.seat(); this.corner.setAttribute('aria-label', t && this.ctx.input.device === 'mouse' ? 'back to the menu' : 'back to the world'); this.ring.gauge = this.gaugeOf(t); const p = this.panels.get(t);
    if (p) { const it = this.items.get(t as Light)!; it.b.setAttribute('aria-expanded', 'true'); this.point(it.i); if (t === 'travel') this.drawMap(); p.classList.add('on'); p.scrollTop = 0; (p as any).inert = false; if (this.root.classList.contains('kb')) this.list(p)[0]?.focus({ preventScroll: true }); } else if (last && this.open) last.b.focus({ preventScroll: true });
  }
  /** `back`: the way back from a photo, so the hand stays on that petal */
  enter(back = false) {
    if (this.open) return; this.open = true; const { ctx } = this, i = ctx.input; i.blocked = true; i.letGo(); i.releaseLock(); this.host.hold(true); this.tick(); for (const f of this.sync) f(); const d = i.device; this.hands.textContent = ''; for (const [a, b] of HANDS[d]) { const q = el('div', '', this.hands); el('dt', '', q, a); el('dd', '', q, b); } this.states();
    this.sel = -1; this.ring.gauge = 0; this.root.classList.remove('kb'); (this.root as any).inert = false; this.root.classList.add('on'); this.ring.dim.classList.add('on'); this.ring.go('menu'); this.seat(); this.point(back ? 1 : 0); this.items.get(back ? 'photo' : 'continue')!.b.focus({ preventScroll: true }); if (d === 'pad') this.root.classList.add('kb');
  }
  /** `click`: this comes from a pointer, so the page may lock it again. `free`: hand time and input back */
  close(click = false, free = true) {
    if (!this.open) return; this.open = false; this.show(''); this.root.classList.remove('on', 'kb'); this.ring.dim.classList.remove('on'); (this.root as any).inert = true; if (free) this.ring.go('rest'); (document.activeElement as HTMLElement)?.blur?.(); if (!free) return; const i = this.ctx.input; i.blocked = false; this.host.hold(false); if (click && i.device === 'mouse') i.requestLock(); this.tick();
  }
  back(click = false) { if (this.panel) this.show(''); else this.close(click); }
  private list(p: Element) { return [...p.querySelectorAll<HTMLElement>('button,input')].filter(e => !(e as any).disabled && !e.closest('[inert]') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); }
  private step(d: number) { const deep = this.panels.get(this.panel); if (!deep) return; const L = this.list(deep); if (!L.length) return; const c = L.indexOf(document.activeElement as HTMLElement); L[c < 0 ? 0 : (c + d + L.length) % L.length].focus({ preventScroll: true }); }
  /** the light that lies in this direction, seen from the chosen one */
  private toward(x: number, y: number) { const [sx, sy] = at(PETAL.mid, Math.max(0, this.sel) * STEP); let best = -1, s = 0.35; for (const v of this.items.values()) { if (v.i === this.sel) continue; const [px, py] = at(PETAL.mid, v.i * STEP), dx = px - sx, dy = py - sy, l = Math.hypot(dx, dy), q = (dx * x + dy * y) / l - l * 0.0012; if (q > s) { s = q; best = v.i; } } if (best >= 0) this.pick(best); }
  private pick(i: number) { this.point(i); this.items.get(LIGHTS[i])!.b.focus({ preventScroll: true }); }
  /** true: this key belongs to the menu */
  key(e: KeyboardEvent) { if (e.code === 'Tab' || e.code.startsWith('Arrow') || e.code === 'Enter' || e.code === 'Space') this.root.classList.add('kb'); const range = (e.target as HTMLElement)?.tagName === 'INPUT'; if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || (e.code.startsWith('Arrow') && !range)) e.preventDefault(); return true; }
  update(dt: number) {
    const i = this.ctx.input; if (this.open || !this.ring.still) this.words(); this.k += ((this.open ? (this.panel ? 0.2 : 0.1) : 0) - this.k) * damp(dt, 0.15); if (this.k < 0.0008) this.k = 0; this.ctx.rig.veil = this.k; if (!this.open) return; const N = i.nav, f = document.activeElement as HTMLInputElement;
    if (!this.panel) { const l = Math.hypot(N.lx, N.ly); if (l > 0.5) { this.root.classList.add('kb'); const q = Math.round(Math.atan2(N.lx, -N.ly) / STEP); const t = (q + 6) % 6; if (t !== this.sel) { this.pick(t); this.tick(); } } else if (N.x || N.y) { this.root.classList.add('kb'); this.toward(N.x, N.y); } }
    else if (N.y) { this.root.classList.add('kb'); this.step(N.y); } else if (N.x) { this.root.classList.add('kb'); if (f?.tagName === 'INPUT') { if (i.device === 'pad') { f.value = String(clamp(+f.value + N.x * 0.05 * (+f.max - +f.min), +f.min, +f.max)); f.dispatchEvent(new Event('input')); } } else if (this.panel === 'travel') this.step(N.x); else if (N.x < 0) this.show(''); } if (N.ok) f?.click?.();
    if (this.panel === 'quality' && (this.ticks += dt) > 0.4) { this.ticks = 0; const P = this.ctx.pipeline, e = (window as any).__LUCY__?.engine; this.read.textContent = `${P.w} × ${P.h}${e ? `, ${Math.min(240, Math.round(e.fps))} frames a second` : ''}`; }
  }
}
