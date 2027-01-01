# Order: opening film and epilogue, round 8

You are the director of LUCY. You take over THE OPENING FILM AND THE ENDING for exactly one round (round 8). Begin with `docs/ROUND.md` (binding), `docs/BIBLE.md`, `docs/briefs/night-story.md`, `docs/notes/night.md`, `docs/notes/audio.md`, `docs/critics/film-7.md` and `docs/critics/audio-3.md`.

**State.** Film round 7 (ONE CIRCLE that never moves) is committed and on the user's page: as a whole preferred blind 7.3 to 6.3. The score has one theme of eight notes, D A F G D F A (B); the eighth is heard nowhere before the black hole (`shots/audio/theme.png`). In the epilogue (`src/story/epilogue.ts`) the player is the light that wanders over her lake; she looks up, lifts her hand, the voice says "It was you" (`end_3`, at `E.you`), and the eighth note sounds by itself.

## The one bold idea: THE PLAYER SINGS THE EIGHTH NOTE
"Then *It was you* is something they did, not something they are told."
1. The light he steers stands over the lake. She has not looked up yet: head down, hands in the water. One small voice sings the seven notes; the seventh, the A, stays. Then everything waits: the clock of the film holds (`hold` in timeline.ts), the lake breathes, nothing else sounds but the night and the A, fading.
2. He sings, as he has sung through the whole journey: click, tap, `F`, X or B (`ctx.input`; on glass anywhere). While his hand stays there, a close, dry, human B sounds, and only as long. His star flares and steadies, its light runs across the water to her feet, she lifts her head, her FIRST LOOK, and as long as he holds the note her hand rises towards him. The opening film began with that look. Now we know what made her look up.
3. If he lets go too early (under about 1.6 s), the note dies away softly, her head sinks a little, the A comes back, everything waits again. No failure, no counter, no text in the first eight seconds. Then the ring of the interface opens once round his star with the one word it has used all along for singing (`ctx.ui.hint`). After thirty seconds without a hand she hums the B herself, very softly, and looks up: nobody is ever stuck, and every test that runs without hands gets through (`ctx.shot`, harness, `tools/eye/journey.mjs`).
4. Held long enough (about 2.5 s in all), strings and choir take the B over from him and carry it; about 0.8 s later, in that light: "It was you." Nothing else on the picture or in the sound at that moment. Then the dawn, as it is.
5. The last sound of the work stays: the seventh note, a breath, the eighth.
For this you also own the small part of the sound it needs: split the phrase of the epilogue before the eighth note, a sustained B of the same throat with soft onset, endless loop and release (`tools/audio`, own synthesis only), a cue `end.sing` with `{ on }` in the conductor. Everything else in `src/audio` stays as it is. Measure and draw it, nobody here can hear.

## Then the opening film (verdict of round 7)
1. Her raised FINGERTIPS TOUCH THE RIM OF THE CIRCLE ONLY ONCE, at 58 s, on the title. At 17, 49 and 54 s her hand falls visibly short. "That turns a motif into a reach that takes millions of years to land, and the player's flight at 64 starts from the touch."
2. 24 to 34 s is the same eye three times. At 24 s far closer and off-axis (the three-quarter view of round 6, `shots/critic/r7/film-24.png`), cut to frontal at 28 s. The eye itself is "a diagram": waterline broken into wet glints, lashes curved and clumped, 40 % fewer on the lower lid, skin folds, an asymmetric iris, one soft curved reflection of the sky.
3. 38 s: she turns upright as we pass through the drop, in under a second; upside down she reads as a hanged doll.
4. 7 s: the night is wide (the older frame won against "a keyhole that throws away three quarters of the screen"): the ring is only a breath of haze round the star. The figure has a gap between arm and body, knees a little bent.
5. 56 s: no drawn halo round the hand: the light itself ends at that radius. Her face half a stop up, warm translucent edges of 1 to 2 px on the fingers.
6. 64 s: limb of the sun 30 % darker, no speckle, hills in two layers with haze between.

**Protect:** 49 s (one circle, one raised arm, one horizon, real black), 58 s, sepia and ivory ("do not let anyone add teal"), the words and their times within 0.3 s, all cue names.
**Keep working:** both skips, reduced motion, the handover into the Deep, portrait and 21:9, free flight over the lake after the end.
**Files you own:** `src/story/**`, `src/realms/night/**`, `public/night/**`, `tools/night/**`, `docs/notes/night.md`, and for the eighth note only: `src/audio/**`, `tools/audio/**`, `public/audio/**`, `docs/notes/audio.md`.
**Landing frames** (1280x720): epilogue while waiting, one second after he begins to sing, at "It was you", at dawn; opening at 3, 7, 17, 24, 28, 34, 38, 49, 56, 58, 64 s. A log that proves the three ways through the ending: held at once, let go twice, nobody there.
