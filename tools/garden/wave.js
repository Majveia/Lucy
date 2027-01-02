// for tools/shot.mjs --eval: adds views w15 … w100, the awakening lived through from one place (the view `awakened`)
const R=ctx.realm, base={...R.views.awakened}; let at=0;
const go=k=>{ if(k<=at) return; const n=Math.max(1,Math.round((k-at)*18*20)); for(let i=1;i<=n;i++){ R.awaken=at+(k-at)*i/n; L.engine.tick(1/20,false);} at=k; };
for(const k of [15,35,45,55,60,65,75,100]) Object.defineProperty(R.views,'w'+k,{configurable:true,enumerable:true,get(){ L.engine.applyView({...base,awaken:at}); go(k/100); return {...base,awaken:k/100,t:0}; }});
