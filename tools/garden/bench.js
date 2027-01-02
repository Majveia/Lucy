// for tools/shot.mjs --eval: settled cost of a frame, view by view; the card is made to finish before the clock is read
const gl=L.engine.r.getContext(), px=new Uint8Array(4), sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px), nap=()=>new Promise(r=>setTimeout(r,0)); const out=[];
const run=async(name)=>{ L.engine.pipeline.accumulate=0; for(let i=0;i<3;i++){ L.engine.tick(0,true); sync(); await nap(); } const T=[]; for(let i=0;i<7;i++){ const t=performance.now(); L.engine.tick(0,true); sync(); T.push(performance.now()-t); await nap(); } T.sort((a,b)=>a-b); out.push(name+' '+T[1].toFixed(0)+'/'+T[3].toFixed(0)); };
for(const v of (globalThis.BENCH??['tree','pool','awakened'])){ L.view(v); await L.step(0.2,1/30); L.view(v); await run(v); }
console.warn('BENCH min2/median ms: '+out.join('  '));
