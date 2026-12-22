import type { Engine } from './engine';

/** One quiet line of facts about the machine, for tests on real hardware. Toggle with the key left of 1. */
export function installStats(engine: Engine, on = true) {
  const d = document.createElement('div'); d.id = 'stats'; d.style.cssText = 'position:fixed;left:calc(12px + env(safe-area-inset-left));bottom:calc(10px + env(safe-area-inset-bottom));z-index:70;font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#cbbd9f;opacity:.62;pointer-events:none;white-space:pre;text-shadow:0 0 3px #000'; document.body.appendChild(d);
  let show = on; d.hidden = !show; addEventListener('keydown', e => { if (e.code === 'Backquote') { show = !show; d.hidden = !show; } });
  const gpu = String(engine.gpuInfo).replace(/^ANGLE \((.*)\)$/, '$1').split(',').map(s => s.trim()).filter(s => s && !/^(Google|NVIDIA|AMD|Intel|Apple|Qualcomm|ARM)$/i.test(s)).join(', ').replace(/\s*\(0x[0-9a-f]+\)|Direct3D.*$/gi, '').slice(0, 60);
  const times: number[] = []; let last = performance.now(), drawn = 0; const loop = (t: number) => { requestAnimationFrame(loop); times.push(t - last); last = t; while (times.length > 180 || (times.length > 20 && times.reduce((a, b) => a + b, 0) > 4000)) times.shift(); if (!show || t - drawn < 500) return; drawn = t; const s = [...times].sort((a, b) => a - b), mean = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length), bad = s[Math.floor(s.length * 0.95)] || 16; const p = engine.pipeline, q = engine.quality as any, i = engine.r.info.render; d.textContent = `${(1000 / mean).toFixed(0)} fps (slowest 5 %: ${bad.toFixed(0)} ms)  ${engine.canvas.width}×${engine.canvas.height} from ${p.w}×${p.h}  ${q.tier}  ${i.calls} draws  ${(i.triangles / 1e6).toFixed(2)} M tris\n${gpu}`; }; requestAnimationFrame(loop);
}
