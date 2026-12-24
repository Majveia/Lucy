# First Night, the opening film, the epilogue

1. **One circle, one centre.** The first star stands in the middle of the picture and stays there while the lens turns (`Intro.night`, `centre`). It becomes the light between her face and hand, the glint in her eye, the drop, the ring round her feet, the pole of the turning sky, the eclipse behind the name, the sun he flies out of.
2. **Everything is a function of time.** `await ctx.story.seek('intro'|'epilogue', s, play?)`; contact sheet: `node tools/night/film.mjs intro --at 7,17,28 --size 480x270 --out x.png [--each prefix]`. Beats live in `T` (src/story/intro.ts); voice and score are cut to them, so move pictures, not `T`.
3. **State, not effects.** `src/realms/night/state.ts` lists all a film can ask of the night: arch, hole, turn, wander, lamp, halo, gem, drops, her pose. `r.film = null` gives the night back to itself.
4. **Sky** (`sky.ts`): stars are points with a flux; whoever looks passes the footprint of its pixel, so they stay crisp in still water, in ripples, in a drop, in an eye. Galaxy: `tools/night/galaxy.cpp`, then a grade with dust lanes.
5. **Water** (`water.ts`): rings are the stationary-phase solution for capillary-gravity waves, tabulated; the planar mirror needs the lens at least 2 cm above the lake.
6. **Her** (`tools/night/her.cpp` writes `public/night/her.bin`): sculpture, weights, hair, nails. `figure.ts` poses arms by direction; hair count follows the lens (`lod`).
7. **Title** (`title.ts`): whole it is one exact drawing; cracked it becomes needles limited in pixels.
8. **Handover:** control starts at `T.cross`, inside the engine's own light; the film waits for `engine.hold`, so nobody flies behind a frozen picture.
9. Skip: tap twice or hold; before the drop it jumps to the name, after it to free flight.
10. Known: hair costs about 1 M triangles in close-ups (scaled by tier); the ripples alias below 540p.
