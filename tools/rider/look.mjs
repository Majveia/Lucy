#!/usr/bin/env node
/**
 * Standard cameras on the rider, all in one boot (one render slot), placed relative to him.
 *   node tools/rider/look.mjs [realm] [--shots back,face,carve,air] [--size 640x360] [--acc 5] [--out shots/rider/r1] [--cols 2] [--dt 60]
 * Writes <out>-<shot>.png and the contact sheet <out>.png. `--list` prints the shots.
 */
import { spawnSync } from 'node:child_process'; import path from 'node:path';
const args = process.argv.slice(2); const realm = args[0] && !args[0].startsWith('--') ? args.shift() : 'test'; const o = {}; for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) o[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
const root = path.resolve(import.meta.dirname, '../..');
// input script, seconds simulated, camera [right, up, back] and target in the heading frame (h = head height), fov
const S = {
  play: { i: 'w:0-9', t: 3 },
  surge: { i: 'w:0-9 shift:0.8-9', t: 3.4 },
  back: { i: 'w:0-9', t: 3, c: [1.5, 1.55, 3.6], a: [0, 1.0, 0], f: 44 },
  behind: { i: 'w:0-9', t: 3, c: [0.15, 1.75, 2.5], a: [0, 1.25, 0], f: 46 },
  front: { i: 'w:0-9', t: 3, c: [2.0, 1.15, -2.7], a: [0, 0.95, 0], f: 44 },
  side: { i: 'w:0-9', t: 3, c: [3.6, 1.0, 0], a: [0, 0.95, 0], f: 42 },
  idle: { i: 'w:20-21', t: 3, c: [1.9, 1.25, -2.4], a: [0, 1.0, 0], f: 46 },
  idleback: { i: 'w:20-21', t: 3, c: [1.0, 1.7, 3.2], a: [0, 1.05, 0], f: 44 },
  bust: { i: 'w:20-21', t: 3, c: [0.95, 1.45, -1.55], a: [0, 1.28, 0], f: 40 },
  legs: { i: 'w:20-21', t: 3, c: [1.05, 0.62, -1.55], a: [0, 0.50, 0], f: 40 },
  shoulder: { i: 'w:20-21', t: 3, c: [0.25, 1.75, 1.75], a: [0, 1.25, 0], f: 40 },
  face: { i: 'w:20-21', t: 3, head: 1, c: [0.42, 0.02, -1.12], a: [0, 0.02, 0], f: 36 },
  nape: { i: 'w:0-9', t: 3, head: 1, c: [0.55, 0.30, 1.25], a: [0, 0.0, 0.05], f: 40 },
  carve: { i: 'w:0-9 d:1.6-9', t: 2.7, c: [2.3, 0.35, -2.5], a: [0.2, 0.75, 0], f: 50 },
  carveL: { i: 'w:0-9 a:1.6-9', t: 2.7, c: [-1.6, 1.5, 3.6], a: [-0.2, 0.8, 0], f: 48 },
  carveback: { i: 'w:0-9 d:1.6-9', t: 2.7, c: [0.2, 1.5, 4.0], a: [0.2, 0.8, 0], f: 48 },
  air: { i: 'w:0-9 space:2.2', t: 2.85, c: [3.9, 0.6, 0.6], a: [0, 0.95, 0.2], f: 46 },
  airback: { i: 'w:0-9 space:2.2', t: 2.85, c: [-0.9, 0.1, 4.2], a: [0, 0.95, 0], f: 48 },
  roll: { i: 'w:0-9 roll:2.4', t: 2.72, c: [2.6, 1.2, 3.2], a: [0, 0.7, 0], f: 52 },
  flip: { i: 'w:0-9 flip:2.4', t: 2.76, c: [3.4, 0.9, 1.6], a: [0, 0.6, 0], f: 52 },
  spin: { i: 'w:0-9 spin:2.4', t: 2.75, c: [2.2, 1.2, 3.2], a: [0, 0.9, 0], f: 50 },
  land: { i: 'w:0-9 space:1.4', t: 0, until: 'land', c: [3.0, 0.7, 1.6], a: [0, 0.75, 0], f: 48 },
  pulse: { i: 'w:0-9 pulse:2.75', t: 3, c: [1.7, 1.2, 3.3], a: [0, 1.15, 0], f: 48 },
  brake: { i: 'w:0-2.4 s:2.4-9', t: 3.0, c: [3.4, 0.9, -1.0], a: [0, 0.9, 0], f: 46 },
  deck: { i: 'w:20-21', t: 2.5, c: [0.95, 1.05, 1.25], a: [0, 0.02, -0.05], f: 46 },
  feet: { i: 'w:20-21', t: 2.5, c: [1.15, 0.38, -0.95], a: [0.05, 0.22, 0.05], f: 36 },
  lining: { i: 'w:0-9', t: 3, c: [-2.1, 0.75, -1.5], a: [-0.45, 0.85, 0.35], f: 42 },
  liningS: { i: 'w:0-9 shift:0.8-9', t: 3.4, c: [-2.3, 0.65, -0.6], a: [-0.3, 0.8, 0.7], f: 46 },
  wake: { i: 'w:0-9', t: 3, c: [1.9, 0.9, 0.9], a: [0.1, 0.0, 2.0], f: 52 },
  ground: { i: 'w:0-9', t: 3, c: [1.3, 1.9, 3.2], a: [0, -0.5, 0], f: 46 },
  under: { i: 'w:0-9 space:2.0', t: 2.7, c: [1.6, -1.2, 1.4], a: [0, 0.1, 0], f: 50 },
  hand: { i: 'w:20-21', t: 2.5, hand: 1, c: [0.30, 0.12, -0.42], a: [0, -0.06, 0], f: 36 },
};
if (o.list) { console.log(Object.keys(S).join(' ')); process.exit(0); }
const list = String(o.shots ?? 'play,back,idle,face,carve,air').split(','); for (const n of list) S[n] ??= S[n.split('.')[0]]; /* front.a, front.b: the same camera again, for --each to vary */ for (const n of list) if (!S[n]) { console.error('unknown shot ' + n); process.exit(1); }
const evalJs = `
  const S=${JSON.stringify(Object.fromEntries(list.map(n => [n, S[n]])))}; const E=L.engine, V3=THREE.Vector3; const spawn=ctx.realm.spawn; const D=1/${+(o.dt ?? 60)};
  let landed=false; ctx.events.on('land',()=>{landed=true;}); const post=${JSON.stringify(String(o.eval ?? ''))}; const once=${JSON.stringify(String(o.each ?? ''))};
  if(post) (new Function('L','ctx','THREE',post))(L,ctx,THREE);
  L.view=(n)=>{ const s=S[n]; ctx.rig.override=null; ctx.rig.yaw=spawn.yaw; ctx.rig.pitch=spawn.pitch; ctx.rig.axes(); ctx.player.teleport(spawn.position.clone(),spawn.yaw,spawn.speed,spawn.pitch); ctx.player.squash.x=ctx.player.squash.v=0; ctx.player.surge=ctx.player.carve=ctx.player.thrust=ctx.player.brake=0; ctx.player.flow=0; ctx.rider.teleport(); ctx.rig.snap(); L.input(s.i); ctx.input.st=0; /* the clock of the script keeps running from shot to shot */ landed=false;
    const base=ctx.realm; const n0=Math.round(s.t/D); for(let i=0;i<n0;i++) E.tick(D,false); if(s.until==='land'){ landed=false; for(let i=0;i<600&&!landed;i++) E.tick(D,false); for(let i=0;i<5;i++) E.tick(D,false); }
    if(once) (new Function('L','ctx','THREE','name',once))(L,ctx,THREE,n);
    if(s.c){ const p=ctx.player, F=p.fwd.clone().setY(0).normalize(), U=new V3(0,1,0), R=new V3().crossVectors(F,U); const rg=ctx.rider.rig; const B0=(ctx.rider.root?.position??p.body).clone(), O=B0.clone(); /* he rides lower than the point the player steers */ if(rg&&(s.head||s.hand)) O.copy(rg.X[s.head?5:27]).add(new V3(0,s.head?0.11:0,0)).applyQuaternion(p.quat).add(B0); const P=(a)=>O.clone().addScaledVector(R,a[0]).addScaledVector(U,a[1]).addScaledVector(F,-a[2]); E.applyView({pos:P(s.c).toArray(),target:P(s.a).toArray(),fov:s.f}); }
    const st=ctx.player; console.log('['+n+'] '+st.mode+' '+st.speed.toFixed(1)+' m/s bank '+st.bank.toFixed(2)+' ms '+(ctx.rider.ms||0).toFixed(2)); };`;
const out = path.resolve(root, String(o.out ?? 'shots/rider/look')); const run = spawnSync('node', ['tools/shot.mjs', realm, ...(o.port ? ['--port', String(o.port)] : []), '--view', list.join(','), '--t', '0', '--verbose', '--size', String(o.size ?? '640x360'), '--acc', String(o.acc ?? 5), '--q', String(o.q ?? 'high'), '--out', out + '.png', '--eval', evalJs, ...(o.debug ? ['--debug', String(o.debug)] : []), ...(o.params ? ['--params', String(o.params)] : [])], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
console.log((run.stdout + run.stderr).split('\n').filter(l => !/^\s*->/.test(l) && !/^\[(debug|info)\]/.test(l)).join('\n').slice(0, 9000));
const py = `import sys\nfrom PIL import Image\nout,cols=sys.argv[1],int(sys.argv[2]);n=sys.argv[3:]\nim=[Image.open(f'{out}-{k}.png').convert('RGB') for k in n];w,h=im[0].size;r=(len(im)+cols-1)//cols\ns=Image.new('RGB',(w*cols,h*r))\nfor i,a in enumerate(im): s.paste(a,((i%cols)*w,(i//cols)*h))\nif s.width>1920: s=s.resize((1920,round(s.height*1920/s.width)),Image.LANCZOS)\ns.save(out+'.png');print('sheet',out+'.png',s.size)`;
const pr = spawnSync('python3', ['-I', '-c', py, out, String(o.cols ?? (list.length <= 2 ? list.length : list.length <= 4 ? 2 : 3)), ...list], { encoding: 'utf8' }); console.log(pr.stdout + pr.stderr.slice(-600)); process.exit(run.status ?? 1);
