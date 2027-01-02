# Order: speed and sharpness, round 1

You are the rendering engineer of LUCY. You take over SPEED for exactly one round. Begin with `docs/ROUND.md` (binding), `docs/BIBLE.md` (sections on engine, budgets), `docs/briefs/pipeline.md` (point 6 above all), then `src/core/quality.ts`, `src/core/pipeline.ts`, `src/core/engine.ts`.

**Why now.** The page is public, and the user plays on a laptop with an RTX 3060, others on phones. Every world has gone through five to eight rounds of beauty and nobody has added up the bill. The dynamic resolution (`quality.ts`) turns every millisecond we waste into softness: speed IS sharpness here. There is no graphics card in this machine, so you work with the software renderer as a scale (relative cost per pass and per draw), with counts (texture reads per pixel, overdraw, triangles, draw calls, passes, bytes) and with your knowledge of how an RTX 3060 and a recent phone differ from a CPU.

## The one goal
60 frames per second on a laptop RTX 3060 at 2560x1440 output with an internal scale of at least 0.67 in every world, film and tunnel; a recent phone at 40 and more with 0.6. And no hitch: no shader compiled, no texture uploaded, no geometry built inside a visible frame.

## Work, in this order
1. **The bill.** A tool `tools/core/bill.mjs`: for the played frame of every world (deep, nave, sea, garden, dunes, eye at 22 and 98 s, between, night at 49 s) the cost of every pass and of the ten dearest draws, in the software renderer at 960x540 with everything else switched off one by one, plus draw calls, triangles, passes and estimated texture reads. Output one table. This table decides everything else.
2. **The ten dearest things**, wherever they are (also in the worlds: you may edit any shader for speed, see etiquette). Typical gold: full-screen passes that run where their result is thrown away; marches with a fixed number of steps where the far ones see nothing; noise read four times that could be read once; half or quarter resolution with a depth-aware upsample for everything soft (mist, shafts, glow, bodies of dust); early-out by stencil or depth; front-to-back order for big shells; geometry far away at a coarser level; shadow cascades updated in turns. Aim: a third off the total, no visible change. Proof per item: difference image (mean and maximum over the picture) and the cost before and after.
3. **Hitches.** List what is compiled and uploaded after the gate has opened (`renderer.info`, program count per frame over a flight through two worlds and back); warm it up behind the tunnel or the film (`compileAsync`, textures in slices per frame).
4. **The controller.** It must settle within two seconds after entering a world, never pump, and prefer the steady picture over the last frame per second. Tiers: check the names of laptop cards, integrated graphics and phones.
5. **A yardstick for real machines.** With `EXT_disjoint_timer_query_webgl2` where it exists: a self-running measurement, started by the key `B` while the menu is open (and by `?bench`): it flies through all worlds by itself in about 70 seconds and then shows one small table on the glass (world, frames per second, slowest one per cent, internal scale, the three dearest passes) with the name of the card, and a button that copies it as text. Then a user can send us the truth with two clicks. Without the extension: frame times only. It must never run by itself.

## Rules
Nothing may look different: compare each change with `tools/shot.mjs` before and after (same seed, same time). Worlds are also being worked on by others: for changes inside `src/realms/<world>`, `src/play`, `src/rider`, `src/story` take the smallest possible edit, one place at a time, and say in your report exactly which. Files you own: `src/core/**`, `tools/core/**`, `docs/notes/speed.md`.

**Leave behind:** the bill before and after as a table in `docs/notes/speed.md`, what you did not dare, what only a real card can tell. Report under 250 words.
