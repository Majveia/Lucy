# The Mirror Sea: notes (src/realms/sea, tools/sea, public/sea)
1. State: landed, complete, tsc clean, harness clean. All ten brief views plus canyon, heart, bloom. Axis `a` runs from spawn (0) to the moon, `c` to its right (`layout.ts`): nave 236-460, rose 566, leaping swells 600-1000, canyon 1040-1600, storm wall 1500-1820, heart 2250.
2. `waves.ts`: 24 explicit swells + 4 FFT cascades; `ground()` uses the same swells plus the 56 strongest FFT bins at the engine's `uTime`, so CPU and pixels agree without readback.
3. `ocean.ts`: CDLOD patches to 45 km, LEADR style variance, moon as area light, planar mirror, whales seen through the surface, rose at the heart. `wake.ts`: two moving simulation windows in rest space (96 m, 960 m); leave marks with `wake.mark()`.
4. `sky.ts`: Hillaire air graded to blue hour, baked cloud panorama with one channel per light (moon, sky, dawn, 3 bolts, shafts). Rebake: `tools/sea/clouds.cpp` -> `pack.py`, `moon.cpp` -> `moonpack.py` (about 2 minutes at nice 15).
5. `whales.ts`: generator, spine texture skinning, choreography (0 mother, 1 companion, 2 leaper every 26 s, 3+ pod). `fx.ts`: stateless spray pools, pipes, birds, fish, mantas, snow, the drop. `temple.ts`: ribs, rose, stacks, colliders. `under.ts`: haze, storm wall, god rays, per pixel waterline.
6. Awakening is a pure function of `awaken`: drop falls .00-.055, glass front .055-.44, crown of whales .47-.80, pipes .50-.98, choir of light .60+, dawn .78+. Woken state is restored from `ctx.story.awakened`.
7. Audio cues used: whale, impact, ripple, thunder.
8. Known flaws: see the end of the last report; spark paths are fixed in space while the swell moves under them.
