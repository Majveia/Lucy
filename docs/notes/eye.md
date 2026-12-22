# Inside the Eye
1. One number drives everything: `EyeRealm.time` (`src/realms/eye/time.ts`: 112 bpm, 50 ms lead, one rib per beat, all section times in `T`). `seek(s)` scrubs; position, speed, lens, light and every shader follow from it, so stills and play agree.
2. Cues: `eye.enter` 0, `eye.build {seconds:17.14}` 81.48, `eye.drop` 98.62, `eye.silence` 141.0, `done` 145.0. The clock waits for the engine's `realm` event, so shader warm-up never eats the ring.
3. Parts: `sky.ts` ring, birth of the night, rose of four songs, stars; `arch.ts` ribs, walls and floor of the four songs; `panes.ts` + `drawings.ts` 17 drawings written stroke by stroke; `iris.ts` gate and giant iris; `lights.ts` people, garlands, galaxy, last star.
4. The nave stays straight in shader space (`vW`) and is squeezed on screen (`eNarrow`, `eSq`) from 82.5 s on while its windows go out: gold ribs in black, then the void.
5. The eye shuts from 96.85 to 97.55 s, the fall holds its breath (`breath(t)` in `speedAt`), light presses out from under black lids (`uIP`), and it tears open in the last 0.17 s. `lens(t)` draws in with the walls and flies open after the drop. The lids have a mesh of their own (`eyeLids`).
6. Drop to 107.6 s: a conformal, endless rose (windows, waves, leaves, sounding plates), one song's colour running outward per bar; people light up near before far (`uIg`), infinity last.
7. Tools: `node tools/eye/flight.mjs --from 0 --to 145 --every 5 --label` (contact sheet), `node tools/eye/journey.mjs` (from the Deep through black, with input, into the epilogue, checks invalid numbers and GL errors), `node tools/eye/draw.mjs` (drawings).
8. Borrowed from other owners and given back on `exit()`: the rider's wake is cut to under two metres (`riderTrail`, `uTr.w`), otherwise it runs through the lens; `fxStreaks` sits on layer 31 in the black and after the drop, so that black is black and still is still.
9. The last star is drawn in CSS pixels with the breathing of `LoneStar`, so the epilogue takes over without a jump.
10. To raise: an independent critic, a real GPU at 1440p, the sea floor up close, mobile tier on a phone.
