import { GOLD, INK } from './dom';
import { LINE } from './halo';
/** One family: a 24 unit box, round ends, and the line of the flower (LINE) at every size. `soft`: a little quieter, `full`: a filled shape */
type Part = [string, ('soft' | 'full')?];
export const ICON = {
  /** a note on a rising wave of light */
  sing: [['M9.700 17.600V5.200c.300 2.600 5.300 2.900 5.300 7.100'], ['M4.922 18.472a2.500 2 -18 1 0 4.756 -1.545a2.500 2 -18 1 0 -4.756 1.545Z', 'full'], ['M18.200 7.300a7.600 7.600 0 0 1 0 9.400', 'soft']],
  leap: [['M12 16.200V4.300M7 9.200l5-5 5 5'], ['M5 20.400c4.500-1.800 9.500-1.800 14 0', 'soft']],
  guides: [['M6.400 4H17.600A2.400 2.400 0 0 1 20 6.400V17.600A2.400 2.400 0 0 1 17.600 20H6.400A2.400 2.400 0 0 1 4 17.600V6.400A2.400 2.400 0 0 1 6.400 4Z'], ['M9.330 4v16M14.670 4v16M4 9.330h16M4 14.670h16', 'soft']],
  /** the rider from behind: hood, halo, and the mantle that streams from his left shoulder */
  rider: [['M9.800 5.700a4.500 4.500 0 1 1 9 0a4.500 4.500 0 1 1 -9 0Z', 'soft'], ['M14.300 3.500c1.300 0 2 1.100 2 2.300 0 .800-.300 1.300-.700 1.700 1.500.500 2.300 1.500 2.500 3.200l.500 3.600-1.500.200-.600-2.700-.300 2.600.900 5.400h-1.900l-1.100-4.600-1.300 4.300h-1.900l1.200-4.500c-1.500 2.800-4.600 4.800-9.800 4.700 3.800-1.900 5.400-4.500 6.700-7.400 1-2.300 2.200-4.100 4-4.800-.400-.400-.700-.900-.700-1.700 0-1.200.700-2.300 2-2.300z', 'full'], ['M8.200 21.600c3.600.700 7.800.500 12-.500']],
} as Record<string, Part[]>;
const cut = new Map<string, Path2D>();
/** `gild` 0..1: it is being used */
export function icon(g: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, al = 1, gild = 0) {
  const k = size / 24, ink = gild > 0.5 ? GOLD : INK; g.save(); g.translate(x - size / 2, y - size / 2); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
  for (const [d, how] of ICON[name]) { let p = cut.get(d); if (!p) cut.set(d, (p = new Path2D(d))); const o = al * (how === 'soft' ? 0.8 : 1); g.strokeStyle = `rgba(0,0,0,${(0.34 * o).toFixed(3)})`; g.lineWidth = (LINE + 1.9) / k; g.stroke(p); if (how === 'full') { g.fillStyle = `rgba(${ink},${o.toFixed(3)})`; g.fill(p); } g.strokeStyle = `rgba(${ink},${o.toFixed(3)})`; g.lineWidth = (how === 'full' ? 0.5 : LINE) / k; g.stroke(p); } g.restore();
}
