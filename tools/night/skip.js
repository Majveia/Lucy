/* both skips and the handover, stepped by hand in the harness (the real page under software rendering eats the machine's memory):
   node tools/night/film.mjs intro --at 3 --size 160x90 --acc 1 --eval "$(cat tools/night/skip.js)" */
(async () => {
  const S = L.ctx.story, E = L.engine, log = [], wait = ms => new Promise(r => setTimeout(r, ms)), id = () => L.ctx.realm && L.ctx.realm.id; await S.seek('intro', 5, true);
  const run = async (ok, max) => { let n = 0; while (!ok() && n < max) { E.tick(1 / 30, n % 12 === 0); if (n % 4 === 0) await wait(3); n++; } return n; };
  await run(() => S.film.t > 6, 200); let a = S.film.t; S.skip(); let n = await run(() => S.film.t > 50, 20000); log.push(`first skip: ${a.toFixed(2)} -> ${S.film.t.toFixed(2)} s in ${id()}, ${n} steps, ring ${L.ctx.realm.film.ring.i.toFixed(2)} star ${L.ctx.realm.film.ring.star.toFixed(2)}`);
  await run(() => S.film.t > 58.5, 400); a = S.film.t; S.skip(); n = await run(() => id() === 'deep' && !E.hold, 20000); log.push(`second skip: ${a.toFixed(2)} -> ${S.film ? S.film.t.toFixed(2) : 'over'} s in ${id()}, ${n} steps, steering ${!!(S.film && S.film.steering)}`);
  n = await run(() => !S.film || S.film.over, 600); log.push(`end: ${S.film ? S.film.t.toFixed(2) : 'over'} in ${id()}, own lens ${!!L.ctx.rig.override}, frozen ${L.ctx.player.frozen}, controls ${L.ctx.input.enabled}, speed ${L.ctx.player.vel.length().toFixed(0)}, field ${L.ctx.camera.fov.toFixed(1)}`); return log;
})()
