/** the few helpers the interface needs instead of a framework */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: Element | null, text?: string): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent?.appendChild(e); return e; }
export function svg(vb: string, body: string, cls = '', parent?: Element | null): SVGSVGElement { const t = document.createElement('template'); t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${cls ? ` class="${cls}"` : ''} aria-hidden="true" focusable="false">${body}</svg>`; const s = t.content.firstElementChild as SVGSVGElement; parent?.appendChild(s); return s; }
/** a canvas in CSS pixels, sharp on every screen */
export function sheet(w: number, h: number, cls: string, parent: Element) { const c = el('canvas', cls, parent); const g = c.getContext('2d')!; const o = { c, g, w, h, size(nw: number, nh: number) { const d = Math.min(devicePixelRatio || 1, 3); o.w = nw; o.h = nh; c.width = Math.round(nw * d); c.height = Math.round(nh * d); c.style.width = nw + 'px'; c.style.height = nh + 'px'; g.setTransform(d, 0, 0, d, 0, 0); }, clear() { g.clearRect(0, 0, o.w, o.h); } }; o.size(w, h); return o; }
let probe: HTMLElement | null = null;
/** how far everything keeps from the edges: notch, home bar, and the room a thumb needs in any case (--it, --ir, --ib, --il in ui.css) */
export function edges() { probe ??= el('div', 'probe', document.getElementById('ui')); const c = getComputedStyle(probe), v = (s: string) => parseFloat(s) || 0; return { t: v(c.paddingTop), r: v(c.paddingRight), b: v(c.paddingBottom), l: v(c.paddingLeft) }; }
export const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
export const INK = '255,243,221', GOLD = '255,201,131';
