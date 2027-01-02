// LUCY_SLOTS=2 node tools/shot.mjs dunes --with rider --size 960x540 --acc 1 --t 0.05 --out shots/dunes/cost.png --eval "$(cat tools/dunes/check/cost.js)"
// Honest cost of a frame: warm shaders first, then eight frames and a read-back that waits for them.
const out = []; for (const v of ['stride', 'edge', 'mother', 'court']) { const r = ctx.realm; L.view(v); await L.step(0.1, 1 / 30); await L.still(2); await L.grab(); const t = performance.now(); await L.still(8); await L.grab(); out.push(`${v} ${Math.round((performance.now() - t) / 8)} ms`); } console.warn('COST ' + out.join(', '));
