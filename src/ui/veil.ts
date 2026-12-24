import type { Ctx, RealmId } from '../core/types';
import { SONGS } from '../core/types';
import { clamp, damp } from '../core/math';
import { HANDS } from './glyphs';
import { PETAL, at, circle, crosses, leaf, path, petal, rays, ticks } from './halo';
import { disc } from './icons';
import { songs } from './hints';
import { haloOnGlass } from './flow';
import { el, svg } from './dom';
import type { Settings, QualityMode } from './settings';

const PLACE: Partial<Record<RealmId, [string, number, number]>> = { deep: ['the deep', 50, 50], nave: ['the nave', 18, 18], sea: ['the mirror sea', 82, 18], garden: ['the garden', 82, 82], dunes: ['the dust', 18, 82] };
/** six lights, clockwise from the top */
const LIGHTS = ['continue', 'photo', 'sound', 'travel', 'quality', 'controls'] as const; type Light = (typeof LIGHTS)[number]; const STEP = Math.PI / 3, DEG = 180 / Math.PI;
export interface VeilHost { settings: Settings; apply(): void; photo(): void; hold(on: boolean): void; canTravel(): boolean }

/**
 * Pause. The halo leaves her back, grows and becomes a rose window: six lights of glass with the world still behind them.
 * The rule of the astrolabe turns to whatever is under the cursor, the thumb or the stick.
 */
export class Veil {
  open = false; private k = 0; private root: HTMLElement; private wheel: HTMLElement; private items = new Map<Light, { b: HTMLButtonElement; state: HTMLElement; i: number }>(); private panels = new Map<string, HTMLElement>(); private panel = ''; private sel = -1; private angle = 0; private rule!: SVGSVGElement; private gauge!: SVGSVGElement; private g = 0; private gGoal = 0; private corner: HTMLButtonElement; private map!: HTMLElement; private read!: HTMLElement; private hands!: HTMLElement; private heart!: HTMLElement; private sync: (() => void)[] = []; private ticks = 0; private bye = 0;
  constructor(parent: HTMLElement, private ctx: Ctx, private host: VeilHost) {
    const r = (this.root = el('div', 'veil', parent)); r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', 'Paused'); (r as any).inert = true; const dim = el('div', 'dim', r); dim.addEventListener('click', () => this.back());
    const w = (this.wheel = el('nav', 'wheel', r)); w.setAttribute('aria-label', 'Menu');
    svg('-140 -140 280 280', `<path d="${ticks(120)}" class="cut"/><path d="${crosses}" class="crown"/><path d="${rays}" class="crown"/>`, 'trace calendar', w); // what turns is a layer of its own: nothing is drawn again while it moves
    svg('-140 -140 280 280', `<path d="${circle(100)}" class="ring"/><path d="${circle(91.4)}" class="thin"/>${[0, 1, 2, 3, 4, 5].map(i => `<path d="${circle(5.2, (i + 0.5) * STEP, 84.2)}" class="thin"/><path d="${circle(1.7, (i + 0.5) * STEP, 84.2)}" class="bead"/>`).join('')}`, 'trace', w);
    this.gauge = svg('-140 -140 280 280', `<path d="${ticks(120)}"/>`, 'trace gauge', w);
    LIGHTS.forEach((t, i) => this.light(t, i));
    svg('-140 -140 280 280', `<path d="${circle(21.5)}" class="ring"/>`, 'trace', w); this.rule = svg('-140 -140 280 280', `<path d="${ticks(120, -9, 9)}" class="lit"/><path d="M${at(100, -0.47).join(' ')}A100 100 0 0 1 ${at(100, 0.47).join(' ')}" class="lit arc"/><path d="M0-21.500 2.400-25.500 0-33-2.400-25.500Z" class="hand"/>`, 'trace rule', w);
    const hub = el('button', 'hub', w); hub.type = 'button'; hub.tabIndex = -1; hub.setAttribute('aria-label', 'continue'); this.heart = el('i', '', hub); hub.addEventListener('click', () => this.close(true));
    const wrap = el('div', 'panels', r); const sec = (t: string) => { const s = el('section', 'panel ' + t, wrap); s.setAttribute('aria-label', t); (s as any).inert = true; el('h2', '', s, t); this.panels.set(t, s); return s; };
    this.sound(sec('sound')); this.quality(sec('quality')); this.controls(sec('controls')); this.travel(sec('travel'));
    this.corner = el('button', 'corner', r); this.corner.type = 'button'; svg('-34 -34 68 68', disc('back', 24), 'key', this.corner); el('span', '', this.corner, 'play'); el('kbd', '', this.corner, 'esc'); this.corner.addEventListener('click', () => this.back(true));
    const share = document.createElement('claude-share'); share.hidden = true; const sb = el('button', '', share, 'share'); sb.type = 'button'; r.appendChild(share); addEventListener('resize', () => this.layout()); this.layout();
  }
  /** one light: glass cut to the shape of the petal, its lead, a word and how things stand */
  private light(t: Light, i: number) {
    const a = i * STEP, p = petal(a), q = petal(a, 2.3), xs = p.map(v => v[0]), ys = p.map(v => v[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0; const b = el('button', 'petal', this.wheel); b.type = 'button'; const R = (v: number) => `calc(var(--R)*${(v / 100).toFixed(4)})`; Object.assign(b.style, { left: R(x0), top: R(y0), width: R(w), height: R(h), transformOrigin: `${R(-x0)} ${R(-y0)}` }); b.style.setProperty('--i', String(i));
    const cut = `polygon(${p.map(v => `${(((v[0] - x0) / w) * 100).toFixed(2)}% ${(((v[1] - y0) / h) * 100).toFixed(2)}%`).join(',')})`, gl = el('i', 'glass', b); gl.style.clipPath = cut; const [cx, cy] = at(PETAL.mid, a); gl.style.setProperty('--gx', `${((-x0 / w) * 100).toFixed(1)}%`); gl.style.setProperty('--gy', `${((-y0 / h) * 100).toFixed(1)}%`);
    svg(`${x0} ${y0} ${w} ${h}`, `<path d="${path(p)}"/><path d="${path(q)}" class="thin"/>`, 'lead', b); const s = el('span', 'say', b); s.style.left = `${(((cx - x0) / w) * 100).toFixed(2)}%`; s.style.top = `${(((cy - y0) / h) * 100).toFixed(2)}%`; el('b', '', s, t); const state = el('em', '', s);
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.point(i); }); b.addEventListener('pointerleave', () => { if (this.panel) this.point(this.items.get(this.panel as Light)!.i); }); b.addEventListener('focus', () => this.point(i));
    b.addEventListener('click', () => { if (t === 'continue') this.close(true); else if (t === 'photo') { this.close(false, false); this.host.photo(); } else { b.focus({ preventScroll: true }); this.show(this.panel === t ? '' : t); } }); if (this.isPanel(t)) b.setAttribute('aria-expanded', 'false'); this.items.set(t, { b, state, i });
  }
  private isPanel(t: string) { return t !== 'continue' && t !== 'photo'; }
  /** turn the rule to a light, the short way round */
  private point(i: number, quick = false) { if (i === this.sel) return; this.sel = i; for (const v of this.items.values()) v.b.classList.toggle('sel', v.i === i); const want = i * STEP * DEG; let d = (want - this.angle) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; this.angle += d; this.rule.style.transition = quick ? 'none' : ''; this.rule.style.transform = `rotate(${this.angle}deg)`; }
  private layout() {
    const W = innerWidth, H = innerHeight, tall = H > W * 1.05, S = this.root.style, px = (k: string, v: number) => S.setProperty(k, v.toFixed(1) + 'px'); const R = tall ? Math.min((W / 2 - 13) / 1.24, H * 0.25, 260) : Math.min((H / 2 - (H < 460 ? 9 : H * 0.042)) / 1.26, W * 0.23, 300), T = R * 1.25; px('--R', R); this.root.classList.toggle('tall', tall);
    if (tall) { const s = clamp((H * 0.36) / (2 * T), 0.6, 0.86); px('--x', W / 2); px('--y', H * 0.47); px('--px', W / 2); px('--py', 64 + T * s); S.setProperty('--ps', s.toFixed(3)); px('--pl', W * 0.075); px('--pt', 64 + 2 * T * s + 14); px('--pw', W * 0.85); } else { const gap = Math.min(56, W * 0.034), pw = Math.min(440, W - 2 * T - gap - 74), x = Math.max(T + 26, (W - (2 * T + gap + pw)) / 2 + T); px('--x', W / 2); px('--y', H / 2); px('--px', x); px('--py', H / 2); S.setProperty('--ps', '1'); px('--pl', x + T + gap); px('--pt', H / 2); px('--pw', pw); }
  }
  // ------------------------------------------------------------------ pieces
  private slider(p: Element, label: string, min: number, max: number, get: () => number, set: (v: number) => void, say = (v: number) => `${Math.round(v * 100)}`) {
    const l = el('label', 'row slide', p); el('span', 'name', l, label); const i = el('input', '', l); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = '0.01'; const o = el('output', '', l), part = () => (get() - min) / (max - min), show = () => { this.gGoal = part(); }; const paint = () => { const v = get(); i.value = String(v); i.style.setProperty('--v', String(part())); o.textContent = say(v); }; i.addEventListener('input', () => { set(+i.value); paint(); show(); this.states(); this.host.apply(); }); for (const k of ['pointerenter', 'focus'] as const) i.addEventListener(k, show); this.sync.push(paint);
  }
  private toggle(p: Element, label: string, get: () => boolean, set: (v: boolean) => void, cls = '') { const b = el('button', 'row flip ' + cls, p); b.type = 'button'; b.setAttribute('role', 'switch'); el('span', 'name', b, label); const w = el('em', '', b); el('i', '', b); const paint = () => { b.setAttribute('aria-checked', String(get())); w.textContent = get() ? 'on' : 'off'; }; b.addEventListener('click', () => { set(!get()); paint(); this.tick(); this.host.apply(); }); this.sync.push(paint); }
  private tick() { try { this.ctx.audio.play('ui', { gain: 0.6 }); } catch { /* silent */ } }
  private sound(p: Element) { const s = this.host.settings; this.slider(p, 'everything', 0, 1, () => s.master, v => (s.master = v)); this.slider(p, 'music', 0, 1, () => s.music, v => (s.music = v)); this.toggle(p, 'her words, written', () => s.captions, v => (s.captions = v)); }
  private quality(p: Element) {
    const s = this.host.settings, g = el('div', 'choice', p); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'quality'); const all: [QualityMode, string][] = [['auto', 'as smooth as this machine allows'], ['light', 'fewer pixels, cool and quiet'], ['balanced', 'steady, a little softer'], ['full', 'every pixel, whatever it costs']];
    const paint = () => bs.forEach((b, i) => b.setAttribute('aria-checked', String(all[i][0] === s.quality))); const bs = all.map(([m, why]) => { const b = el('button', 'row pick', g); b.type = 'button'; b.setAttribute('role', 'radio'); el('i', '', b); el('span', 'name', b, m); el('em', '', b, why); b.addEventListener('click', () => { s.quality = m; this.tick(); this.host.apply(); paint(); this.states(); this.gGoal = this.gaugeOf('quality'); }); return b; }); this.sync.push(paint); this.read = el('p', 'read', p);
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
    if (this.panel === t) return; const old = this.panels.get(this.panel); if (old) { old.classList.remove('on'); (old as any).inert = true; } const last = this.items.get(this.panel as Light); last?.b.setAttribute('aria-expanded', 'false'); this.panel = t; this.root.classList.toggle('deep', !!t); this.tick(); this.corner.querySelector('span')!.textContent = t ? 'back' : 'play'; this.corner.setAttribute('aria-label', t ? 'back to the menu' : 'back to the world'); this.gGoal = this.gaugeOf(t); const p = this.panels.get(t);
    if (p) { const it = this.items.get(t as Light)!; it.b.setAttribute('aria-expanded', 'true'); this.point(it.i); if (t === 'travel') this.drawMap(); p.classList.add('on'); p.scrollTop = 0; (p as any).inert = false; if (this.root.classList.contains('kb')) this.list(p)[0]?.focus({ preventScroll: true }); } else if (last && this.open) last.b.focus({ preventScroll: true });
  }
  enter() {
    if (this.open) return; this.open = true; const { ctx } = this, i = ctx.input; i.blocked = true; i.letGo(); i.releaseLock(); this.host.hold(true); this.tick(); for (const f of this.sync) f(); const d = i.device; this.hands.textContent = ''; for (const [a, b] of HANDS[d]) { const q = el('div', '', this.hands); el('dt', '', q, a); el('dd', '', q, b); } this.states();
    const A = ctx.story.awakened; this.heart.textContent = ''; svg('-100 -100 200 200', songs(SONGS.map(s => A.has(s)), []).replace(/<path[^>]*class="thin"\/>/, ''), 'mark', this.heart);
    // it starts exactly where the halo on her back is, and as large
    const h = haloOnGlass(ctx), S = this.root.style, W = innerWidth, H = innerHeight, seen = h.z > 0.5 && h.x > 0 && h.x < W && h.y > 0 && h.y < H; const R = parseFloat(S.getPropertyValue('--R')); S.setProperty('--fx', (seen ? h.x : W / 2).toFixed(1) + 'px'); S.setProperty('--fy', (seen ? h.y : H * 0.42).toFixed(1) + 'px'); S.setProperty('--fs', clamp(h.r / R, 0.05, 0.5).toFixed(3));
    this.sel = -1; this.angle = -150; this.rule.style.transition = 'none'; this.rule.style.transform = 'rotate(-150deg)'; this.g = this.gGoal = 0; this.root.classList.remove('deep', 'kb', 'off'); this.bye = 0; (this.root as any).inert = false; void this.root.offsetWidth; this.root.classList.add('on'); this.point(0); this.items.get('continue')!.b.focus({ preventScroll: true }); if (d === 'pad') this.root.classList.add('kb');
  }
  /** `click`: this comes from a pointer, so the page may lock it again. `free`: hand time and input back */
  close(click = false, free = true) {
    if (!this.open) return; this.open = false; this.show(''); this.root.classList.remove('on', 'kb'); this.root.classList.add('off'); this.bye = 0.5; (this.root as any).inert = true; (document.activeElement as HTMLElement)?.blur?.(); if (!free) return; const i = this.ctx.input; i.blocked = false; this.host.hold(false); if (click && i.device === 'mouse') i.requestLock(); this.tick();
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
    const i = this.ctx.input; if (this.bye > 0 && (this.bye -= dt) <= 0) this.root.classList.remove('off'); this.k += ((this.open ? (this.panel ? 0.2 : 0.1) : 0) - this.k) * damp(dt, 0.15); if (this.k < 0.0008) this.k = 0; this.ctx.rig.veil = this.k; if (!this.open) return; const N = i.nav, f = document.activeElement as HTMLInputElement;
    if (Math.abs(this.gGoal - this.g) > 0.001) { this.g += (this.gGoal - this.g) * damp(dt, 0.09); this.gauge.style.setProperty('--g', this.g.toFixed(4)); }
    if (!this.panel) { const l = Math.hypot(N.lx, N.ly); if (l > 0.5) { this.root.classList.add('kb'); const q = Math.round(Math.atan2(N.lx, -N.ly) / STEP); const t = (q + 6) % 6; if (t !== this.sel) { this.pick(t); this.tick(); } } else if (N.x || N.y) { this.root.classList.add('kb'); this.toward(N.x, N.y); } }
    else if (N.y) { this.root.classList.add('kb'); this.step(N.y); } else if (N.x) { this.root.classList.add('kb'); if (f?.tagName === 'INPUT') { if (i.device === 'pad') { f.value = String(clamp(+f.value + N.x * 0.05 * (+f.max - +f.min), +f.min, +f.max)); f.dispatchEvent(new Event('input')); } } else if (this.panel === 'travel') this.step(N.x); else if (N.x < 0) this.show(''); } if (N.ok) f?.click?.();
    if (this.panel === 'quality' && (this.ticks += dt) > 0.4) { this.ticks = 0; const P = this.ctx.pipeline, e = (window as any).__LUCY__?.engine; this.read.textContent = `${P.w} × ${P.h}${e ? `, ${Math.min(240, Math.round(e.fps))} frames a second` : ''}`; }
  }
}
