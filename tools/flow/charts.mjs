/** Small multiples of the bench as PNG (SVG drawn by a plain headless page, no WebGL, no render slot). */
import { chromium } from 'playwright';
import path from 'node:path';

const INK = '#191919', SUB = '#666666', GRID = '#e6e6e3', SURF = '#ffffff', BAND = '#f1f1ee'; const HUE = ['#257de0', '#f47230'];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ticks = (a, b, n = 3) => { const raw = (b - a) / n; const p = Math.pow(10, Math.floor(Math.log10(raw))); const s = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw) ?? raw; const o = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) o.push(+v.toFixed(8)); return o; };

function panel(p, x, y, w, h, names) {
  const all = p.y.flat().filter(Number.isFinite); let lo = p.lo ?? Math.min(...all, p.zero ? 0 : Infinity), hi = p.hi ?? Math.max(...all, p.zero ? 0 : -Infinity); if (hi - lo < 1e-6) { hi += 1; lo -= p.lo === undefined ? 1 : 0; } const pad = (hi - lo) * 0.07; if (p.lo === undefined) lo -= pad; if (p.hi === undefined) hi += pad;
  const T0 = 0, T1 = Math.max(...p.t.map(t => t[t.length - 1])); const L = 40, B = 18, Tp = 24, R = 10; const X = t => x + L + ((t - T0) / (T1 - T0)) * (w - L - R), Y = v => y + Tp + (1 - (v - lo) / (hi - lo)) * (h - Tp - B); let s = `<text x="${x + L}" y="${y + 12}" font-size="11.5" font-weight="600" fill="${INK}">${esc(p.title)} <tspan font-weight="400" fill="${SUB}">${esc(p.unit)}</tspan></text>`;
  if (p.band) s += `<rect x="${X(0)}" width="${X(T1) - X(0)}" y="${Y(Math.min(p.band[1], hi))}" height="${Y(Math.max(p.band[0], lo)) - Y(Math.min(p.band[1], hi))}" fill="${BAND}"/>`;
  for (const v of ticks(lo, hi)) s += `<line x1="${X(0)}" x2="${X(T1)}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v === 0 && p.zero ? '#bdbdb8' : GRID}"/><text x="${x + L - 6}" y="${Y(v) + 3.5}" font-size="10" text-anchor="end" fill="${SUB}">${+v.toFixed(3)}</text>`;
  for (const t of ticks(0, T1, 5)) s += `<text x="${X(t)}" y="${y + h - 4}" font-size="10" text-anchor="middle" fill="${SUB}">${t}</text>`;
  [...p.y.keys()].reverse().forEach(i => { let d = '', pen = false; p.y[i].forEach((v, k) => { if (p.t[i][k] < 0 || !Number.isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(p.t[i][k]).toFixed(1)} ${Y(Math.min(hi, Math.max(lo, v))).toFixed(1)}`; pen = true; }); s += `<path d="${d}" fill="none" stroke="${HUE[i]}" stroke-width="${i ? 1.5 : 2}" stroke-linejoin="round" opacity="${i ? 0.75 : 1}"/>`; }); void names; return s;
}
export async function draw(cards, out, names) {
  const b = await chromium.launch(); const W = 1500, cols = 4, pw = (W - 40) / cols, ph = 176; const page = await b.newPage({ viewport: { width: W, height: 640 } });
  for (const c of cards) {
    const rows = Math.ceil(c.panels.length / cols), H = 74 + rows * ph; const legend = names.length > 1 ? names.map((n, i) => `<line x1="${W - 230 + i * 100}" x2="${W - 212 + i * 100}" y1="30" y2="30" stroke="${HUE[i]}" stroke-width="2.5"/><text x="${W - 206 + i * 100}" y="34" font-size="12" fill="${INK}">${n}</text>`).join('') : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="ui-sans-serif,Inter,Helvetica,Arial,sans-serif"><rect width="100%" height="100%" fill="${SURF}"/><text x="24" y="32" font-size="18" font-weight="650" fill="${INK}">${esc(c.title)}</text><text x="24" y="52" font-size="12.5" fill="${SUB}">${esc(c.note)}. Horizontal axis: seconds.</text>${legend}${c.panels.map((p, i) => panel(p, 14 + (i % cols) * pw, 66 + Math.floor(i / cols) * ph, pw - 12, ph - 12, names)).join('')}</svg>`;
    await page.setViewportSize({ width: W, height: H }); await page.setContent(`<style>body{margin:0}</style>${svg}`); await page.screenshot({ path: path.join(out, c.id + '.png') });
  }
  await b.close();
}
