# LUCY · the bible

*A playable universe about the first one who looked up.*

Read this whole file before you write a line. It is the single source of truth for taste, contracts and etiquette.

---

## 1. What this is

3.2 million years ago in Hadar, Ethiopia, a small upright creature stood at the edge of a lake at night and looked up. We found her bones and called her **Lucy**, "light". Her own people call her **Dinkinesh**, "you are marvelous". She narrates. You are the light she saw moving across the sky that night, and you do not know it until the last minute.

You are a **rider**: a hooded surfer-saint of obsidian and gold on a blade of light, crossing a cosmos built out of everything that came after her first look upward. At the centre of it sleeps **the Eye**. Four songs wake it.

| realm | id | song | one-line vision |
|---|---|---|---|
| First Night | `night` | – | a lake, a tiny silhouette, more stars than anyone has seen, one of them moving |
| The Deep | `deep` | hub | open cosmos: a black hole asleep like a rose window, a ringed giant whose rings you surf, star-whales, four doors |
| The Nave | `nave` | organ + kick | an obsidian and gold cathedral, stained light; it wakes up as the greatest club that never existed |
| The Mirror Sea | `sea` | whale / cello | a night ocean under a drowned moon, cloud cathedrals, whales the size of weather |
| The Garden | `garden` | kora | living grass, a World Tree, gold leaf and murmurations |
| The Dust | `dunes` | drums | a sand sea at the end of the day, buried colossi, sand that dances |
| Inside the Eye | `eye` | all four | the climax: a cathedral made of time, then silence |

Arc: quiet opening → wonder → four awakenings, each a wave → the Eye → silence → one sentence that lands.

**The motif.** One figure runs through everything: concentric rings / a rose. Ripple on the lake → photon ring → rose window → halo behind the rider's head → gates → tree rings → Chladni figures in sand → iris → title. Hide it in your realm at three scales (hand, building, sky).

**The two halves.** The ancient and the futuristic, the sacred and the street, the cathedral and the club. When a frame is only pretty, add the other half: a bassline under the choir, a scuffed board under the halo, tag-like calligraphy in the gold leaf.

### Feeling board (evoke, never copy; no logos, characters or quotations)
Malick/Lubezki's natural light and breath · Kubrick's symmetry and nerve · Villeneuve with Deakins and Fraser: scale, haze, one hard key, silhouettes · Tarkovsky's water · Miyazaki's wind · Friedrich's lone figure from behind · Turner's sun · Klimt's gold · James Turrell's colour fields · Hokusai · Moebius's clean silences · El Anatsui's metal cloth · Lalibela's rock-cut churches, Ethiopian illuminated manuscripts and processional crosses · Journey, Abzû, Sky, Outer Wilds, Shadow of the Colossus, Rez/Tetris Effect for flow and synaesthesia.

---

## 2. Taste: the laws

1. **Black is a colour.** The target is a QD-OLED at 4K. Black means `0,0,0`, not grey haze. In `night`, `deep`, `nave`, `eye` at least a third of the frame sits below 2 % luminance. Light is an *event*.
2. **One motivated key light per frame.** Know where it comes from. Shape with rim and shadow, not with fill. Backlight almost everything: silhouettes, translucency, long shadows toward camera.
3. **Three values.** A frame must read as a 3-tone thumbnail at 160 px: dark foreground shape, mid layer, luminous far layer. Squint test always.
4. **Colour is rationed.** One dominant hue, gold as the thread between worlds, one small complementary spark. Saturation lives in emissive light and thin edges, not in big flat surfaces. Never rainbow soup.
5. **Scale needs a witness.** Every vista contains something of known size (the rider, a bird, a step, a door) next to something impossible.
6. **Three octaves of detail.** Silhouette (10–100 m), form (0.5–5 m), surface (mm–cm). When the camera is 1 m from a thing it must still have a story: wear on edges, dust in cavities, grain, seams. Never a smooth grey blob, never uniform noise.
7. **Nothing is still, nothing is busy.** Everything breathes at its own tempo (slow 7–12 s swells, medium 1–3 s, fast glints). Layer tempos; leave rests. Motion eases, overlaps, follows through.
8. **Everything answers.** The rider's song (`uPulse`), speed, light (`uRiderLight`, `l_riderGlow`) and the beat (`uBeat`, `uSpectrum`) visibly touch the world.
9. **Emergence over animation.** Prefer simulations and rules (flocking, advection, wave equations, reaction-diffusion, space colonisation, cymatics) to canned loops.
10. **Crisp.** Fine lines, sub-pixel stars, sharp specular glints that survive temporal AA. Fog must have a gradient and a reason. No milky haze over the whole frame.
11. **Restraint is swagger.** If an effect can be noticed as "an effect", halve it.

Things that instantly fail review: default-looking three.js materials, visible tiling, z-fighting, aliasing or shimmer, uniform fog, over-bloom, grey blacks, floating objects without contact, primitives that read as primitives, symmetrical emptiness, everything centred at the same size, text or HUD clutter.

---

## 3. The shape of a realm

1. **Arrival** (0–8 s). From the spawn the hero landmark is already on screen, framed. The gameplay camera at the spawn must be a poster.
2. **The light-path** (`paths`). Sparks draw a line through three beats: intimate → exhilarating (drop, tunnel, wave, launch) → awe (the space opens). 60–150 s at cruise speed. The path is a leading line; build geometry around it.
3. **The Heart** (`heart`). Something to touch. When the rider comes within `radius` the story starts the awakening.
4. **The awakening.** `awaken` runs 0→1 over `awakenDuration` (12–20 s) with your `awakenShot()`. It must be the best thing in the realm and hit like a wave: anticipation (the world inhales, dims, goes still) → strike → bloom outward from the heart as a visible front → afterglow. Write *all* visuals as continuous functions of `uAwaken`/`this.awaken` so that any value 0..1 can be rendered.
5. **Afterglow** (`awaken = 1`, forever). The realm is transformed, dancing, and more fun to play in than before.
6. **Doors.** `gates`: one back to `deep` behind the spawn, one near the heart with `open: () => this.awaken > 0.95`.

Reward the hundredth look: hide at least three secrets (a detail only seen up close, one only seen from above, one that appears only if you stop and wait).

---

## 4. Engine: what you get

Stack: three.js r188, WebGL2 (`WebGLRenderer`), Vite, TypeScript (loose), GLSL. Units are metres and seconds; +Y up; the rider is about 2.1 m tall.

### Frame order (`src/core/pipeline.ts`)
opaque `realm.scene` into a G-buffer → linear depth → visibility-bitmask GTAO + one-bounce screen-space GI → stochastic SSR → lighting composite + your `aerial` (full res) → your `volume` (half res, temporally accumulated) → `realm.fx` (transparent/additive, depth-tested, unfogged) → temporal super-resolution (internal 0.5–1.0 scale → output) → motion blur → depth of field → bloom, streaks, halation → exposure → film curve with true black → P3/sRGB.

You never tone-map, gamma-encode, or fog inside a material. Output linear HDR radiance: mid grey 0.18, paper white ~1, lamps 3–30, sun disc hundreds.

### `Realm` (`src/core/types.ts`, read it)
```ts
// src/realms/<id>/index.ts   (default export; discovered automatically)
export default class Dunes extends Realm {
  readonly id = 'dunes';
  async build() { /* fill this.scene, this.fx, look, volume, aerial, physics, spawn, paths, gates, heart, views */ }
  update(dt, t) {}                       // dt may be 0 while a still accumulates; no allocations in here
  ground(p) { return { y, n, kind } }    // CPU height under a point; must match the pixels exactly
  collide(p, r, push) { ... }            // analytic push-out for solid things
  introShot() / awakenShot()             // CineShot; keyShot([...]) from src/play/camera.ts helps
}
```
`build()` runs behind the transition: call `await ctx.breathe()` about every 8 ms of work, stay under ~2.5 s in total on a fast desktop. Heavy bakes happen offline (`tools/<id>/`) and ship as files in `public/<id>/` (load with `ctx.base + '<id>/file'`; ≤ 8 MB per realm in all, compact formats).

### Materials
- Built-in three.js materials (`MeshStandardMaterial`, `MeshPhysicalMaterial`) work as usual and write the G-buffer automatically. Extend them with **`surface(mat, U, hooks)`** (`src/core/gbuffer.ts`): GLSL snippets for `albedo` (`diffuseColor.rgb`), `roughMetal` (`roughnessFactor`, `metalnessFactor`), `normal` (view-space `normal`; `l_toView(worldN)`), `emissive` (`totalEmissiveRadiance`), `indirect`, `output`, `vertexTransform` (`transformed`), `vertexNormal`, plus `vWPos`, `vWNrm`, every shared uniform and the noise library.
- Hand-written lit surfaces: **`gbufferMaterial(U, {vertex, fragment, uniforms})`** and finish with `lucyOut(color, ambientFraction, normalW, albedo, rough, metal)` (`ambientFraction` = share of `color` that is indirect light; that share receives AO). Emissive-only: `lucyOut(c, 0., n, vec3(0), 1., 0.)`.
- Background: **`skyDome(U, 'vec3 sky(vec3 rd, vec2 uv){...}')`**.
- Transparent and additive things go into `this.fx` with **`fxMaterial(U, {vertex, fragment, blend:'add'|'premul'|'alpha'})`**.
- Moving rigid objects: `const mt = new MotionTracker(obj); markMoving(mat, mt.motion, U);` and `mt.update()` each frame, otherwise TAA and motion blur smear them. Vertex-animated things (grass, water, whales) may write their own velocity into `gNrmVel.zw` (previous minus current screen uv; see `lucyExtraVel`) when it matters.

### Light
- `makeSun(ctx, {...})` cascaded sun (2 blended cascades, `reach` metres). Set `U.uSunDir`, `U.uSunCol` as well.
- `sunShadowUniforms(sun)` + `SUN_SHADOW_GLSL` → `l_sunShadow(worldPos)` inside volumetrics: real light shafts.
- `Atmosphere` (`src/core/atmosphere.ts`): Hillaire sky LUTs, sun colour, aerial perspective.
- `EnvBaker` / `envFromScene`: image-based light from a GLSL function or a scene → `scene.environment`.
- `PlanarMirror`: true reflections for a horizontal plane (use for one surface at most).
- The rider always carries one `PointLight`. Never add or remove lights at runtime (it recompiles every material): create them up front, animate intensity. ≤ 6 lights per realm, ≤ 1 shadowed sun + 1 shadowed spot.
- IBL without occlusion looks fake: give interiors baked light, give exteriors bent-normal or sky-occlusion tricks.

### GLSL library (`src/core/glsl.ts`)
`l_n3(p)` perlin-worley + worley octaves (3D), `l_n2(p,lod)` fbm/ridged/worley/white (2D), `l_fbm3`, `l_curl`, `l_blue(px,frame)` blue noise, hashes `l_hash*`, `l_kelvin(T)`, `l_spectrum(t)`, `l_hg`, `l_hgDual`, `l_basis`, `l_smin`, `l_thinFilm`, `l_brdf`, `l_envBRDF`, `l_pulse(p,speed,width)`, `l_riderGlow(p,n)`, SDF primitives (`#include <lucy_sdf>`).
Shared uniforms: `uTime uDt uCam uPlayer uPlayerVel uFlow uAwaken uBeat uSpectrum uSunDir uSunCol uWind uRiderLight uRes uInvViewProj …`

House rules for GLSL: `textureLod`/`texelFetch` inside loops and branches, constant loop bounds, no `dFdx` in non-uniform control flow, no `sin()` hashes, no uninitialised variables, `highp` everywhere. Guard `pow`/`sqrt`/`normalize` against zero and negatives: one NaN pixel becomes a black square through bloom.

### Player, camera, events
`ctx.player` (pos, vel, speed, speed01, mode `fly|ride|air|dive`, bank, carve, surge, flow, trick, accel…), `ctx.rig` (camera; `kick`, `play(shot)`), `ctx.events.on('pulse'|'spark'|'land'|'trick'|'awakenStart'…)`, `ctx.audio.play(name,{pos})`, `ctx.hitStop(ms)`. Per-realm feel lives in `physics` (`gravity` 0 = free flight, otherwise surf + glide). You may change `physics` every frame.

### Budgets (tier `high`: a mid-range desktop GPU at 60 fps; use `ctx.quality.level` 0–4 and `.density`)
| | high | mobile |
|---|---|---|
| draw calls (main + shadow) | 250 + 200 | 100 + 60 |
| triangles | 3 M | 500 k |
| surface shader texture fetches | ≤ 20 | ≤ 8 |
| volume march | ≤ 48 steps × 3 fetches | ≤ 20 × 2 |
| textures | 300 MB | 90 MB |
| JS per frame | ≤ 3 ms | ≤ 4 ms |

GPU particles over CPU particles. Instancing over meshes. LOD by distance. The software renderer here is roughly 50–100× slower than a mid-range GPU; `960x540` at ≤ 1500 ms/frame in the harness is a healthy sign.

---

## 5. How you work

**Files.** Only touch files you own (your brief names them). Never edit `src/core/**` or another owner's folder; if the engine needs something, work around it locally and mention it in your report. Never run git commands that write (no add, commit, stash, checkout, reset): the lead commits. Leave the dev server alone (`tools/serve.sh` starts it if it is down; port 5173, no HMR, every page load is fresh). Put helper scripts in `tools/<your area>/`, captures in `shots/<your area>/`.

**No downloads of art.** Everything is made here: procedural, simulated, or baked by your own tools. No third-party assets, no copyrighted characters, logos or text.

**See it.** You are blind until you render. The harness runs the real game:
```
node tools/shot.mjs <realm> --size 960x540 --acc 8                      # gameplay camera at the spawn
node tools/shot.mjs <realm> --view wide,heart --size 1280x720           # your named views (this.views)
node tools/shot.mjs <realm> --cam x,y,z,tx,ty,tz,fov --t 6              # any camera, after 6 s of realm time
node tools/shot.mjs <realm> --input "w:0-6 shift:2-5 d:3-4 space:4.5" --seq 6 --every 0.8   # contact sheet of play
node tools/shot.mjs <realm> --awaken 0.5 --view heart --debug normal    # buffers: normal albedo depth ao gi ambient vel lit vol volT ssr
```
Then **open the PNG with the Read tool and look hard.** Only two captures run at once on this machine and about ten people share it: iterate at 960x540 with `--acc 6..8`, batch several views in one call, use 1280x720 for critique, 1920x1080 only for final judgement. Keep any single command under about two minutes; run heavier CPU work with `nice -n 15` and at most 2 threads.

**Loop.** build → capture → look → name the worst thing in the frame → fix it → capture again. Composition and light first, materials second, detail third, polish last. Judge the frame, not the feature list.

**Then face a critic.** When you believe it is great, get a *separate* critic (see `docs/CRITIC.md`): spawn a fresh sub-agent with the Agent tool, give it that file's prompt verbatim plus image paths, never your opinions or your technique list. Use `tools/ab.mjs` for blind old-versus-new pairs. Fix what it names. Repeat until it is honestly wowed. Keep your accepted best captures in `shots/best/<area>/`.

**Finish** with: `npx tsc --noEmit` clean for your files, zero shader/GL/console errors in the harness, views registered, and a short report (what exists, what the critic said last, known weaknesses, engine requests). Honest reporting beats a victory lap.
