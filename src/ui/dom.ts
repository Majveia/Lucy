/** the few helpers the interface needs instead of a framework */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: Element | null, text?: string): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent?.appendChild(e); return e; }
export function svg(vb: string, body: string, cls = '', parent?: Element | null): SVGSVGElement { const t = document.createElement('template'); t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${cls ? ` class="${cls}"` : ''} aria-hidden="true" focusable="false">${body}</svg>`; const s = t.content.firstElementChild as SVGSVGElement; parent?.appendChild(s); return s; }
/**
 * The glass in its own units. Up to 1600 x 900 one unit is one CSS pixel; on a wall of 3840 x 2160 everything grows with the picture, so that a word there is as
 * large to the eye as on a desk. Whoever needs a width, a height or a place under a finger asks here and never the window.
 */
export const V = { w: 1280, h: 720, s: 1 };
function measure() {
  const W = innerWidth || 1280, H = innerHeight || 720, s = Math.max(1, Math.round(Math.min(3, W / 1600, H / 900) * 40) / 40); V.s = s; V.w = W / s; V.h = H / s; const u = document.getElementById('ui')?.style; if (!u) return;
  u.setProperty('--vw', (V.w / 100).toFixed(3) + 'px'); u.setProperty('--vh', (V.h / 100).toFixed(3) + 'px'); u.transform = s > 1 ? `scale(${s})` : ''; u.width = s > 1 ? V.w.toFixed(1) + 'px' : ''; u.height = s > 1 ? V.h.toFixed(1) + 'px' : ''; u.right = u.bottom = s > 1 ? 'auto' : '';
}
measure(); addEventListener('resize', measure); /* first of all listeners: everybody else lays out with these numbers */
/* a phone that has just been turned still tells its old size for a moment */
addEventListener('orientationchange', () => { for (const t of [150, 450, 900]) setTimeout(() => { if (Math.abs(innerWidth - V.w * V.s) > 1 || Math.abs(innerHeight - V.h * V.s) > 1) dispatchEvent(new Event('resize')); }, t); });
/** once the root is there */
export const glass = () => measure();
/** a canvas in units of the glass, sharp on every screen */
export function sheet(w: number, h: number, cls: string, parent: Element) { const c = el('canvas', cls, parent); const g = c.getContext('2d')!; const o = { c, g, w, h, size(nw: number, nh: number) { const d = Math.min((devicePixelRatio || 1) * V.s, 3); o.w = nw; o.h = nh; c.width = Math.round(nw * d); c.height = Math.round(nh * d); c.style.width = nw + 'px'; c.style.height = nh + 'px'; g.setTransform(d, 0, 0, d, 0, 0); }, clear() { g.clearRect(0, 0, o.w, o.h); } }; o.size(w, h); return o; }
let probe: HTMLElement | null = null;
/** how far everything keeps from the edges: notch, home bar, and the room a thumb needs in any case (--it, --ir, --ib, --il in ui.css) */
export function edges() { probe ??= el('div', 'probe', document.getElementById('ui')); const c = getComputedStyle(probe), v = (s: string) => parseFloat(s) || 0; return { t: v(c.paddingTop), r: v(c.paddingRight), b: v(c.paddingBottom), l: v(c.paddingLeft), /** notch and home bar alone */ st: v(c.marginTop), sr: v(c.marginRight), sb: v(c.marginBottom), sl: v(c.marginLeft) }; }
export const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
export const INK = '255,243,221', GOLD = '255,201,131';
