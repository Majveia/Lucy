import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Look } from '../core/post-types';
import { clamp, damp, lerp } from '../core/math';
import { INK, edges, el, sheet, svg } from './dom';
import { leaf, mini, rim } from './halo';
import { disc, exit, type Icon } from './icons';
import type { Ring } from './ring';
import { saveSettings, type Settings } from './settings';

const RAD = Math.PI / 180, SHUT = 132; const mmOf = (fov: number) => 12 / Math.tan((fov * RAD) / 2), fovOf = (mm: number) => (2 * Math.atan(12 / mm)) / RAD; const lg = Math.log2;
interface Film { name: string; ev?: number; contrast?: number; sat?: number; gain?: [number, number, number]; lift?: [number, number, number]; gamma?: [number, number, number]; grain?: number; vignette?: number; bloom?: number; halation?: number }
/** how the light is kept: multiplied over whatever the world already looks like */
const FILMS: Film[] = [
  { name: 'as it is' }, { name: 'ember', gain: [1.09, 1, 0.86], contrast: 1.05, sat: 0.98, halation: 0.25, bloom: 1.25, vignette: 0.06 }, { name: 'silver', sat: 0, contrast: 1.16, grain: 0.03, vignette: 0.1 }, { name: 'night walk', gain: [0.86, 0.97, 1.13], sat: 0.84, contrast: 1.08, ev: -0.25, vignette: 0.08 },
  { name: 'old paper', sat: 0.66, contrast: 0.9, lift: [0.016, 0.012, 0.007], gain: [1.04, 1, 0.9], grain: 0.035, vignette: 0.12 }, { name: 'rose water', gain: [1.06, 0.95, 1.02], gamma: [1.05, 0.98, 1.03], sat: 0.94, contrast: 0.97, bloom: 1.35 }, { name: 'deep colour', sat: 1.3, contrast: 1.09 },
];
interface Dial { id: string; min: number; max: number; px: number; tick: number; major: number; step: number; /** engraved values */ marks: [number, string][]; stops?: string[]; get(): number; set(u: number): void; say(u: number): string; snap?: number }
export interface PhotoHost { settings: Settings; hold(on: boolean): void; label(): string; /** back to the open menu; `menuOpen`: it stands there and holds the world itself */ menu(): void; menuOpen(): boolean }

/**
 * Time stands still and the lens is free. Two minutes in here should end with a picture somebody wants to show.
 * The scale at the lower edge is the menu's own ring (ring.ts), rolled down; here are the values that go on it.
 */
export class Photo {
  open = false; need = 96; private leaving = false; private root: HTMLElement; private hud: HTMLElement; private words: HTMLElement; private tape: HTMLElement; private value: HTMLElement; private wide = 1; private fromMenu = false; private shutter: HTMLButtonElement; private eye: ReturnType<typeof sheet>; private glow = 0; private down01 = 0; private drawn = ''; private p = 0; private lines: SVGSVGElement; private spot: HTMLElement; private print: HTMLElement; private blink: HTMLElement;
  private T = { yaw: 0, pitch: 0, dist: 5, fov: 45, roll: 0, x: 0, y: 0, focus: 5, ap: 3, ev: 0 }; private C = { ...this.T, dof: 0 }; private first = { ...this.T }; private film = 0; private guide = 0; private bare = false; private follow = true; private spotAt: THREE.Vector3 | null = null;
  private dials: Dial[]; private cur = 0; private shown = 0; private n = 0; private quiet = 0; private want: { res: (b: Blob) => void; rej: (e: any) => void; t: number } | null = null; private shooting = false; private url = ''; private fingers = new Map<number, { x: number; y: number; sx: number; sy: number; far: number; t: number; on: 'view' | 'tape'; btn: number }>(); private keep: any = null; private dl: any = null; private framed = false; private slow = 0;
  constructor(parent: HTMLElement, private ctx: Ctx, private host: PhotoHost, private ring: Ring) {
    const r = (this.root = el('div', 'photo', parent)); r.setAttribute('role', 'application'); r.setAttribute('aria-label', 'Photo mode. Drag to move around, use the ring below, press space to take the picture.'); (r as any).inert = true; this.blink = el('div', 'blink', r); this.lines = svg('0 0 100 100', '', 'guides', r); this.spot = el('i', 'spot', r); svg('-120 -120 240 240', mini(100), '', this.spot); const h = (this.hud = el('div', 'hud', r));
    // a button keeps its name until it has been used three times
    const known = host.settings.known, icon = (label: string, ic: Icon, cls: string, word: string, f: () => void) => { const b = el('button', 'round ' + cls, h); let used = 0; b.type = 'button'; b.setAttribute('aria-label', label); svg('-34 -34 68 68', disc(ic, ic === 'rider' ? 33 : 28), 'key', b); el('span', 'soft', b, word); b.classList.toggle('known', known.includes(cls)); b.addEventListener('click', () => { f(); if (++used === 3 && !known.includes(cls)) { known.push(cls); if (!ctx.shot) saveSettings(host.settings); } }); return b; };
    const out = el('button', 'corner', h); out.type = 'button'; out.setAttribute('aria-label', 'leave photo mode'); svg('-34 -34 68 68', exit(), 'key', out); out.addEventListener('click', () => this.close(true));
    icon('guides', 'thirds', 'guide', 'guides', () => this.guides((this.guide + 1) % 3)); icon('hide or show the rider', 'rider', 'body', 'rider', () => this.hide(!this.bare));
    this.tape = el('div', 'tape', h); this.value = el('output', 'value', h); this.tape.setAttribute('role', 'slider'); this.tape.tabIndex = 0; this.words = el('div', 'names', h); this.words.setAttribute('role', 'tablist');
    const T = this.T, near = (v: number[]) => v.map(m => [lg(m), m >= 1000 ? `${m / 1000}k` : m < 1 ? String(m).slice(1) : String(m)] as [number, string]); this.dials = [
      { id: 'focus', min: lg(0.35), max: lg(4000), px: 52, tick: 0.25, major: 4, step: 0.125, marks: [...near([0.5, 1, 2, 5, 10, 20, 50, 100, 300, 1000]), [lg(4000), '∞']], get: () => lg(T.focus), set: u => { T.focus = 2 ** u; this.follow = false; this.spotAt = null; }, say: u => { const m = 2 ** u; return m > 3900 ? '∞' : m < 10 ? `${m.toFixed(1)} m` : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`; } },
      { id: 'aperture', min: 0, max: 7, px: 50, tick: 0.25, major: 4, step: 0.5, marks: [0, 1, 2, 3, 4, 5, 6].map(u => [u, (1.2 * 2 ** (u * 0.5)).toFixed(1)] as [number, string]), get: () => T.ap, set: u => { T.ap = u; }, say: u => (u > 6.9 ? 'all sharp' : `f ${(1.2 * 2 ** (u * 0.5)).toFixed(1)}`) },
      { id: 'lens', min: lg(12), max: lg(240), px: 84, tick: 0.125, major: 8, step: 0.0625, marks: near([14, 18, 24, 35, 50, 85, 135, 200]), get: () => lg(mmOf(T.fov)), set: u => { T.fov = fovOf(2 ** u); }, say: u => `${Math.round(2 ** u)} mm` },
      { id: 'light', min: -3, max: 3, px: 54, tick: 1 / 6, major: 6, step: 1 / 3, marks: [-3, -2, -1, 0, 1, 2, 3].map(u => [u, u > 0 ? `+${u}` : u < 0 ? `−${-u}` : '0'] as [number, string]), get: () => T.ev, set: u => { T.ev = u; }, say: u => (Math.abs(u) < 0.04 ? 'as metered' : `${u > 0 ? '+' : '−'}${Math.abs(u).toFixed(1)}`), snap: 0 },
      { id: 'tilt', min: -45, max: 45, px: 8, tick: 1, major: 10, step: 0.5, marks: [-40, -30, -20, -10, 0, 10, 20, 30, 40].map(u => [u, `${Math.abs(u)}`] as [number, string]), get: () => -T.roll / RAD, set: u => { T.roll = -u * RAD; }, say: u => (Math.abs(u) < 0.3 ? 'level' : `${u > 0 ? '' : '−'}${Math.abs(u).toFixed(1)}°`), snap: 0 },
      { id: 'film', min: 0, max: FILMS.length - 1, px: 96, tick: 0.125, major: 8, step: 1, marks: [], stops: FILMS.map(f => f.name), get: () => this.film, set: u => { this.film = Math.round(u); }, say: u => FILMS[Math.round(u)].name },
    ];
    const half = [el('div', 'half', this.words), el('i', 'gap', this.words), el('div', 'half', this.words)]; this.dials.forEach((d, i) => { const b = el('button', 'name', half[i < 3 ? 0 : 2]); b.type = 'button'; b.setAttribute('role', 'tab'); el('span', '', b, d.id); b.addEventListener('click', () => this.pick(i)); });
    // the shutter is the middle of the same ring: the bead goes round once while the picture settles, then the middle fills with light
    const s = (this.shutter = el('button', 'shutter', h)); s.type = 'button'; s.setAttribute('aria-label', 'take the picture'); this.eye = sheet(SHUT, SHUT, '', s); s.addEventListener('click', () => void this.shoot());
    this.print = el('div', 'print', r); this.pick(0); addEventListener('resize', () => this.open && this.layout()); try { this.framed = window.self !== window.top; } catch { this.framed = true; }
    // the host page may offer downloads; asking can take a while, so it is asked long before anyone presses the shutter
    try { const c = (window as any).claude; if (c?.use) Promise.resolve(c.use('downloads')).then((d: any) => { this.dl = d?.save ? d : null; }, () => {}); } catch { /* not offered */ }
    addEventListener('pointermove', e => this.move(e)); const up = (e: PointerEvent) => this.up(e); addEventListener('pointerup', up); addEventListener('pointercancel', up); r.addEventListener('wheel', e => { e.preventDefault(); if (!this.open) return; if (e.ctrlKey || !e.shiftKey) this.T.dist = clamp(this.T.dist * Math.exp(clamp(e.deltaY, -90, 90) * (e.ctrlKey ? 0.008 : 0.0016)), 0.5, 600); else this.T.fov = clamp(this.T.fov * Math.exp((e.deltaY || e.deltaX) * 0.0012), fovOf(240), fovOf(12)); }, { passive: false }); for (const k of ['touchstart', 'touchmove', 'contextmenu']) r.addEventListener(k, e => { if (!(e.target as HTMLElement).closest('.sheet')) e.preventDefault(); }, { passive: false });
  }
  // ------------------------------------------------------------------ in and out
  /** open, and not already on its way out */
  get on() { return this.open && !this.leaving; }
  /** `menu`: the ring comes from the open menu, and goes back there */
  enter(menu = false) {
    const { ctx } = this; if (this.on || !ctx.realm) return; this.fromMenu = menu; const again = this.open; this.open = true; this.leaving = false; const i = ctx.input, p = ctx.player, F = ctx.rig.photo; this.host.hold(true); i.blocked = true;
    // turned round half way: nothing starts again, it only comes back
    if (again) { this.root.classList.add('on'); this.ring.foot.classList.add('on'); (this.root as any).inert = false; this.ring.go('photo'); i.letGo(); i.releaseLock(); return; }
    i.letGo(); i.releaseLock(); const piv = new THREE.Vector3().copy(p.body).addScaledVector(p.up, 1.05); ctx.rig.photoFrom(piv); const T = this.T; Object.assign(T, { yaw: F.yaw, pitch: F.pitch, dist: F.dist, fov: F.fov, roll: Math.abs(F.roll) < 0.02 ? 0 : F.roll, x: F.x, y: F.y, focus: F.dist, ap: 4, ev: 0 }); Object.assign(this.C, T, { dof: 0, roll: F.roll }); this.film = 0; this.follow = true; this.spotAt = null; this.n = 0; this.p = -1; this.bare = false; this.root.querySelector('.body')?.setAttribute('aria-pressed', 'true'); this.guides(0); this.pick(0, true); this.layout(); /* the picture makes room for the scale: the lens tilts until he stands above it, not behind it */ const foot = (0.5 - piv.copy(p.body).project(ctx.camera).y * 0.5) * innerHeight, over = clamp(foot + 16 - this.ring.at.photo.top, 0, innerHeight * 0.17); if (p.visible && over > 1) { const k = (over / innerHeight) * 2 * Math.tan((T.fov * RAD) / 2); T.y -= k * T.dist; T.pitch -= Math.atan(k); } this.first = { ...T };
    const q = ctx.quality; this.keep = { dynamic: q.dynamic, scale: q.scale }; if (!ctx.shot) q.dynamic = false; this.slow = 0; this.root.classList.add('on'); this.ring.foot.classList.add('on'); this.ring.go('photo'); (this.root as any).inert = false; this.quiet = 0; ctx.audio.play('ui');
  }
  /** the lens glides home before time goes on; the ring goes back where it came from */
  close(click = false, menu = this.fromMenu) {
    if (!this.on) return; const i = this.ctx.input; this.leaving = true; this.root.classList.remove('on'); this.ring.foot.classList.remove('on'); this.ring.quiet = false; (this.root as any).inert = true; this.ctx.pipeline.accumulate = 0; if (this.bare) this.hide(false); this.want?.rej('left'); this.want = null; this.fingers.clear(); (document.activeElement as HTMLElement)?.blur?.();
    if (menu) { this.host.menu(); return; } this.ring.go('rest'); i.blocked = false; if (click && i.device === 'mouse') i.requestLock(); i.blocked = true; this.ctx.audio.play('ui');
  }
  private done() { const { ctx } = this; this.open = this.leaving = false; ctx.rig.photo.on = false; ctx.rig.photo.k = 0; const q = ctx.quality; if (this.keep && !ctx.shot) { q.dynamic = this.keep.dynamic; if (q.scale !== this.keep.scale) { q.scale = this.keep.scale; dispatchEvent(new Event('resize')); } } this.keep = null; if (this.host.menuOpen()) return; ctx.input.blocked = false; ctx.input.letGo(); this.host.hold(false); }
  private hide(v: boolean) { this.bare = v; this.ctx.rider.setVisible(!v); this.root.querySelector('.body')?.setAttribute('aria-pressed', String(!v)); this.n = 0; }
  private guides(n: number) {
    this.guide = n; const W = innerWidth, H = innerHeight; this.lines.setAttribute('viewBox', `0 0 ${W} ${H}`); this.root.querySelector('.guide')?.setAttribute('aria-pressed', String(n > 0)); let s = ''; if (n === 1) s = `<path d="M${W / 3} 0V${H}M${(W * 2) / 3} 0V${H}M0 ${H / 3}H${W}M0 ${(H * 2) / 3}H${W}"/>`;
    if (n === 2) { const R = Math.min(W, H) * 0.46; s = `<g transform="translate(${W / 2} ${H / 2})">${[0, 1, 2, 3].map(i => `<path d="${leaf(R, (i * Math.PI) / 2)}"/>`).join('')}<circle r="${R}"/><path class="dim" d="M0 ${-H / 2}V${H / 2}M${-W / 2} 0H${W / 2}"/></g>`; } this.lines.innerHTML = s;
  }
  private pick(i: number, still = false) { const side = still ? 0 : Math.sign(i - this.cur); this.cur = i; const d = this.dials[i]; this.shown = d.get(); [...this.words.querySelectorAll('button')].forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); }); this.tape.setAttribute('aria-label', d.id); this.ring.engrave({ ...d, px: d.px * this.wide }, side); }
  /** the ring has sunk until only its upper edge looks over the lower edge of the picture. Below it the numbers pass under the bead, then one line: the six names, and between them what the bead says */
  private layout() {
    const W = innerWidth, H = innerHeight, tall = H > W, e = edges(), phone = Math.min(W, H) < 520, px = (k: string, v: number) => this.root.style.setProperty(k, v.toFixed(1) + 'px'); this.root.classList.toggle('tall', tall); this.ring.foot.classList.toggle('tall', tall); this.wide = phone ? 1 : 1.2;
    const row = tall ? H - e.b - 112 : H - Math.max(phone ? 28 : 34, e.sb + 14), top = tall ? row - 90 : row - (phone ? 46 : 58), R = tall ? Math.max(W * 1.35, 520) : phone ? W * 1.06 : clamp(W * 0.86, 640, 1250), up = H - top; this.ring.place('photo', W / 2, top, R); this.ring.deep = phone && !tall ? 27.5 : 31; this.ring.reach = Math.min(W / 2 - 26, Math.sqrt(2 * R * (tall ? 26 : phone ? 7.5 : 12)));
    px('--top', top); px('--row', row); px('--val', tall ? row - 32 : row); px('--span', Math.min(W - e.l - e.r, 2 * R * Math.sin(Math.acos(1 - Math.min(up, 60) / R)))); this.guides(this.guide); this.pick(this.cur, true);
  }

  // ------------------------------------------------------------------ hands
  /** every pointer lands here first; true = it is ours. Everything on the wheel turns the wheel */
  down(e: PointerEvent) {
    if (this.leaving) return true; const t = e.target as HTMLElement; if (t.closest?.('.sheet,.thumb')) return true; if (t.closest?.('button')) return true; const G = this.ring.at.photo, on = Math.hypot(e.clientX - G.x, e.clientY - G.top - G.r) < G.r + 26 ? 'tape' : 'view'; this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, far: 0, t: performance.now(), on, btn: e.button }); return true;
  }
  private move(e: PointerEvent) {
    if (!this.open || this.leaving) return; const f = this.fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; const T = this.T; if (f.on === 'tape') { f.x = e.clientX; f.y = e.clientY; f.far += Math.abs(dx); const d = this.dials[this.cur]; this.turn(d, this.raw - dx / (d.px * this.wide)); return; }
    const all = [...this.fingers.values()].filter(q => q.on === 'view'); const scale = (2 * Math.tan((T.fov * RAD) / 2)) / innerHeight; f.far = Math.max(f.far, Math.hypot(e.clientX - f.sx, e.clientY - f.sy));
    if (all.length >= 2) { const [a, b] = all, d0 = Math.hypot(a.x - b.x, a.y - b.y), an0 = Math.atan2(a.y - b.y, a.x - b.x); f.x = e.clientX; f.y = e.clientY; const d1 = Math.hypot(a.x - b.x, a.y - b.y); let da = Math.atan2(a.y - b.y, a.x - b.x) - an0; da = Math.atan2(Math.sin(da), Math.cos(da)); T.dist = clamp((T.dist * d0) / Math.max(d1, 1), 0.5, 600); T.roll = clamp(T.roll + da, -0.8, 0.8); const s = T.dist * scale * 0.5; T.x -= dx * s; T.y += dy * s; }
    else { f.x = e.clientX; f.y = e.clientY; if (f.btn === 2 || f.btn === 1 || e.shiftKey) { const s = Math.max(T.dist, 1.5) * scale; T.x -= dx * s; T.y += dy * s; } else { const k = 0.0042 * Math.min(1.2, T.fov / 42); T.yaw -= dx * k; T.pitch = clamp(T.pitch - dy * k, -1.5, 1.5); } }
    if (f.far > 5) this.quiet = 0.35;
  }
  private up(e: PointerEvent) { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (!this.open || this.leaving || e.type === 'pointercancel') return; const tap = performance.now() - f.t < 320 && f.far < 7; if (f.on === 'tape') { this.raw = this.dials[this.cur].get(); return; } if (tap && f.btn !== 2) this.focusAt(f.x, f.y); }
  private raw = 0;
  private turn(d: Dial, u: number) { this.raw = clamp(u, d.min, d.max); let v = this.raw; if (d.snap !== undefined && Math.abs(v - d.snap) * d.px * this.wide < 7) v = d.snap; d.set(d.stops ? Math.round(v) : v); }
  /** touch the picture: whatever is there becomes sharp */
  private focusAt(x: number, y: number) {
    const { ctx } = this, P = ctx.pipeline as any, r = ctx.renderer, gl = r.getContext() as WebGL2RenderingContext, rt = P.lin as THREE.WebGLRenderTarget; let z = 0; try { const b = new Float32Array(4), old = r.getRenderTarget(); r.setRenderTarget(rt); gl.readPixels(clamp(Math.round((x / innerWidth) * rt.width), 0, rt.width - 1), clamp(Math.round((1 - y / innerHeight) * rt.height), 0, rt.height - 1), 1, 1, gl.RGBA, gl.FLOAT, b); r.setRenderTarget(old); z = b[0]; } catch { return; } if (!(z > 0.05)) return; z = Math.min(z, 4000);
    const c = ctx.camera, dir = new THREE.Vector3((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(c).sub(c.position).normalize(); const fw = c.getWorldDirection(new THREE.Vector3()); this.spotAt = z < 3900 ? c.position.clone().addScaledVector(dir, z / Math.max(dir.dot(fw), 0.1)) : null; this.follow = false; this.T.focus = z; if (this.T.ap > 6.9) this.T.ap = 3; if (this.cur !== 0) this.pick(0); this.raw = lg(z); this.spot.animate([{ transform: `translate3d(${x - 32}px,${y - 32}px,0) scale(1.5)`, opacity: 0 }, { transform: `translate3d(${x - 32}px,${y - 32}px,0) scale(1)`, opacity: 1, offset: 0.3 }, { transform: `translate3d(${x - 32}px,${y - 32}px,0) scale(.86)`, opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  key(e: KeyboardEvent) {
    const c = e.code; if (this.leaving) return true; if (c === 'Space' || c === 'Enter') { const b = document.activeElement as HTMLElement; if (b?.tagName === 'BUTTON' && this.root.contains(b) && c === 'Enter') return true; e.preventDefault(); if (!e.repeat) void this.shoot(); return true; } if (c.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return true;
    if (c === 'KeyG') this.guides((this.guide + 1) % 3); if (c === 'KeyH') this.hide(!this.bare); if (c === 'KeyR') { Object.assign(this.T, this.first); this.film = 0; this.follow = true; this.spotAt = null; } const n = +c.replace(/^(Digit|Numpad)/, ''); if (n >= 1 && n <= this.dials.length) this.pick(n - 1); return true;
  }
  // ------------------------------------------------------------------ frame
  update(dt: number) {
    if (!this.open) return; const { ctx } = this, T = this.T, C = this.C, F = ctx.rig.photo, i = ctx.input;
    if (this.leaving) { F.k = Math.max(0, F.k - dt / 0.62); if (F.k <= 0) this.done(); this.grade(1 - Math.min(1, F.k)); return; }
    // keys and pad
    const N = i.nav, h = (...k: string[]) => (i.held(...k) ? 1 : 0), pan = Math.max(T.dist, 1.5) * Math.tan((T.fov * RAD) / 2) * 1.3 * dt; const px = h('KeyD') - h('KeyA') + N.lx, py = h('KeyW') - h('KeyS') - N.ly, ro = h('KeyQ') - h('KeyE') + (N.lb ? 1 : 0) - (N.rb ? 1 : 0), dz = N.lt - N.rt; if (px || py) { T.x += px * pan; T.y += py * pan; } if (ro) T.roll = clamp(T.roll + ro * 0.5 * dt, -0.8, 0.8); if (dz) T.dist = clamp(T.dist * Math.exp(dz * 1.2 * dt), 0.5, 600); if (N.rx || N.ry) { T.yaw -= N.rx * 1.6 * dt; T.pitch = clamp(T.pitch - N.ry * 1.2 * dt, -1.5, 1.5); }
    const d = this.dials[this.cur]; if (N.y && i.device === 'pad') this.pick((this.cur + N.y + this.dials.length) % this.dials.length); else if (N.y) this.pick((this.cur - N.y + this.dials.length) % this.dials.length); if (N.x) this.turn(d, (d.stops ? Math.round(d.get()) : d.get()) + N.x * d.step); if (N.ok) void this.shoot(); if (N.back) this.close();
    const far = 60 + T.dist * 2; T.x = clamp(T.x, -far, far); T.y = clamp(T.y, -far, far);
    // focus stays on the rider, or on the thing that was touched, wherever the lens goes
    const cam = ctx.camera, fw = cam.getWorldDirection(_f); if (this.follow) T.focus = Math.max(0.35, _p.copy(F.pivot).sub(cam.position).dot(fw)); else if (this.spotAt) T.focus = Math.max(0.35, _p.copy(this.spotAt).sub(cam.position).dot(fw));
    const k = damp(dt, 0.075); let move = this.fingers.size > 0 && this.quiet > 0 ? 1 : 0; const go = (key: 'yaw' | 'pitch' | 'dist' | 'fov' | 'roll' | 'x' | 'y', eps: number) => { const e = T[key] - C[key]; if (Math.abs(e) < eps) { C[key] = T[key]; return; } C[key] += e * k; move = 1; }; const s = Math.max(T.dist, 1) * 1e-4; go('yaw', 1e-4); go('pitch', 1e-4); go('dist', s); go('fov', 0.004); go('roll', 1e-4); go('x', s); go('y', s);
    const want = T.ap > 6.9 ? 0 : 2.4 * 0.62 ** T.ap; if (Math.abs(want - C.dof) > 0.004) { C.dof += (want - C.dof) * damp(dt, 0.12); move = Math.max(move, 0.5); } else C.dof = want; const lf = lg(T.focus) - lg(C.focus); if (Math.abs(lf) > 0.004) { C.focus = 2 ** (lg(C.focus) + lf * damp(dt, 0.11)); move = Math.max(move, 0.5); } else C.focus = T.focus; C.ev += (T.ev - C.ev) * damp(dt, 0.06);
    F.yaw = C.yaw; F.pitch = C.pitch; F.dist = C.dist; F.fov = C.fov; F.roll = C.roll; F.x = C.x; F.y = C.y; F.focus = C.focus; F.dof = C.dof; F.k = Math.min(1, F.k + dt / 0.35); this.grade(0);
    // the picture settles while the hands are still; depth of field is applied afterwards, so it may change without losing a sample
    const P = ctx.pipeline, q = ctx.quality; if (move >= 1) { this.n = 0; P.accumulate = 0; } else { if (this.n === 2 && !ctx.shot && q.scale < q.maxScale - 0.02) { q.scale = q.maxScale; dispatchEvent(new Event('resize')); } P.accumulate = this.need; this.n++; } if (move >= 1 && !ctx.shot && this.keep && q.scale > this.keep.scale) { this.slow = this.slow * 0.9 + dt * 0.1; if (this.slow > 0.05) { q.scale = this.keep.scale; this.slow = 0; dispatchEvent(new Event('resize')); } }
    const g = clamp(this.n / this.need); if (Math.abs(g - this.p) > 0.004) this.p = g; this.shutter.classList.toggle('ready', g >= 1); this.look(dt, g);
    if (this.want) { this.want.t += dt; if (g >= 1 || (this.want.t > 6 && this.n > 8)) { const w = this.want; this.want = null; i.after(() => { try { (ctx.renderer.domElement as HTMLCanvasElement).toBlob(b => (b ? w.res(b) : w.rej('empty')), 'image/png'); } catch (e) { w.rej(e); } }); } }
    this.quiet = Math.max(0, this.quiet - dt); const hush = this.quiet > 0 && [...this.fingers.values()].some(f => f.on === 'view'); this.hud.classList.toggle('quiet', hush); this.ring.quiet = hush; this.ring.foot.classList.toggle('quiet', hush); this.feed(dt);
  }
  /** swap the world's look for one frame; it is handed back as soon as the frame is drawn */
  private grade(out: number) {
    const r = this.ctx.realm!, S = r.look, f = FILMS[this.film], k = 1 - out; if ((S as any).__photo) return; const m = (v: number | undefined, d = 1) => lerp(d, v ?? d, k); const mul = (a: number[], b?: number[]) => a.map((v, i) => v * m(b?.[i])) as [number, number, number];
    const L: Look = { ...S, exposure: S.exposure * 2 ** ((this.C.ev + (f.ev ?? 0)) * k), contrast: S.contrast * m(f.contrast), saturation: S.saturation * m(f.sat), gain: mul(S.gain, f.gain), gamma: mul(S.gamma, f.gamma), lift: S.lift.map((v, i) => v + (f.lift?.[i] ?? 0) * k) as any, grain: S.grain + (f.grain ?? 0) * k, vignette: S.vignette + (f.vignette ?? 0) * k, bloom: S.bloom * m(f.bloom), halation: S.halation + (f.halation ?? 0) * k, motionBlur: 0, letterbox: S.letterbox * out, dof: { ...S.dof, amount: S.dof.amount * out } }; (L as any).__photo = true;
    r.look = L; this.ctx.input.after(() => { if (r.look === L) r.look = S; });
  }
  /** the shutter: ring, engraving and bead as everywhere, and a middle to press */
  private look(dt: number, g: number) {
    const on = this.shutter.matches('.press,:active') ? 1 : 0, hot = this.shutter.matches(':hover') ? 1 : 0; this.down01 += (on - this.down01) * damp(dt, on ? 0.02 : 0.09); this.glow += ((g >= 1 ? 0.9 + 0.1 * hot : 0.2 + 0.36 * g + 0.2 * hot) - this.glow) * damp(dt, 0.08); const q = Math.max(0, g), key = [q, this.glow, this.down01].map(v => v.toFixed(2)).join(); if (key === this.drawn) return; this.drawn = key;
    const { g: c, w } = this.eye, o = w / 2; this.eye.clear(); rim(c, o, o, { r: 38, a: q * Math.PI * 2, fill: q < 1 ? q : 0, plate: 0.46 }); c.beginPath(); c.arc(o, o, 26.5 * (1 - 0.14 * this.down01), 0, Math.PI * 2); c.fillStyle = `rgba(${INK},${this.glow.toFixed(3)})`; c.fill();
  }
  /** what the ring shows: the value glides, the words between the names say it */
  private feed(dt: number) {
    const d = this.dials[this.cur], u = d.get(); if (!this.fingers.size) this.raw = u; const aim = [...this.fingers.values()].some(f => f.on === 'tape') ? this.raw : u; this.shown += (aim - this.shown) * damp(dt, 0.045); this.ring.value = this.shown; const say = d.say(u);
    if (this.value.textContent !== say) { this.value.textContent = say; this.tape.setAttribute('aria-valuetext', say); }
  }
  // ------------------------------------------------------------------ keeping it
  async shoot() {
    if (this.shooting || !this.open || this.leaving) return; this.shooting = true; const { ctx } = this; const shot = new Promise<Blob>((res, rej) => { this.want = { res, rej, t: 0 }; }); shot.catch(() => {}); this.shutter.classList.add('press'); const name = `lucy-${this.host.label().replace(/[^a-z]+/gi, '-').toLowerCase()}.png`; let how = '';
    // the clipboard only listens inside the click itself, so it gets the promise of a picture
    const copy = () => { const C = (window as any).ClipboardItem; if (!C || !navigator.clipboard?.write) return Promise.reject('no clipboard'); return navigator.clipboard.write([new C({ 'image/png': shot })]); }; const early = !this.dl && this.framed ? copy().then(() => true, () => false) : null;
    try {
      const blob = await shot; ctx.audio.play('photo'); ctx.events.emit('photo', {}); this.blink.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.25 }, { opacity: 0 }], { duration: 260 });
      if (this.dl) { try { await this.dl.save({ filename: name, data: blob }); how = 'kept'; } catch { how = ''; } } else if (!this.framed) { try { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); how = 'kept'; } catch { how = ''; } }
      if (!how && (await (early ?? copy().then(() => true, () => false)))) how = 'copied. paste it anywhere'; this.show(blob, how);
    } catch (e) { if (e !== 'left') console.warn('[photo]', e); } finally { this.shooting = false; this.shutter.classList.remove('press'); }
  }
  private show(blob: Blob, how: string) {
    if (this.url) URL.revokeObjectURL(this.url); this.url = URL.createObjectURL(blob); const P = this.print; P.textContent = ''; const b = el('button', 'thumb', P); b.type = 'button'; b.setAttribute('aria-label', 'open the picture'); const im = el('img', '', b); im.src = this.url; im.alt = ''; el('span', 'how', P, how || 'press and hold to keep it'); P.classList.add('on'); const t = setTimeout(() => P.classList.remove('on'), 5200);
    const full = () => { clearTimeout(t); P.classList.remove('on'); const s = el('div', 'sheet', this.root); const big = el('img', '', s); big.src = this.url; big.alt = 'your picture'; el('p', '', s, 'press and hold to keep it'); const x = el('button', '', s, 'back'); x.type = 'button'; x.addEventListener('click', () => { s.classList.remove('on'); setTimeout(() => s.remove(), 500); }); void s.offsetWidth; s.classList.add('on'); }; b.addEventListener('click', full); if (!how) full();
  }
}
const _f = new THREE.Vector3(), _p = new THREE.Vector3();
