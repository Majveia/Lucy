# LUCY: where the work stands

Read this first when picking the work up on a fresh machine. Vision and rules: `BIBLE.md`. Judging: `CRITIC.md`. One brief per builder: `briefs/`.

## Working rules
- Usage per five hours is limited and shared with the user's other chats: at most four or five builders at a time. Each lands a complete, working version first, then faces a separate harsh critic (fresh sub-agent, blind A/B with `tools/ab.mjs`), and writes ten lines in `docs/notes/<part>.md`.
- Builders never commit; the lead scans, runs `npx tsc --noEmit` and a harness smoke test, commits and pushes to `claude/eloquent-babbage-ixzjnz` (draft PR #1).
- `tools/serve.sh` starts the dev server, `tools/shot.mjs` renders one view, `tools/night/film.mjs intro --from 0 --to 66 --every 3 --label --out sheet.png` renders the opening as a contact sheet, `tools/rider/look.mjs <realm> --shots back,front` puts standard cameras on the rider.
- Binary assets are loaded only through `loadBytes()` (`src/core/bytes.ts`); the build turns every `.bin`/`.gz` into json because the host serves those as downloads.
- A surface shader that writes an invalid number is written as black (`lucySafe` in `src/core/gbuffer.ts`). A black object therefore usually means a broken input, not missing light. `lucySky` lets negative numbers through on purpose: mirrors use them.

- **One round = one FRESH builder** (since 24 December, 19:50 UTC): `ROUND.md` is the common handover, the order names brief, notes, last verdict, judged frames and the state of the code. Resumed builders had grown to 600,000-800,000 tokens, and every step re-read all of it. Never resume the old ones; a fresh one that was cut off by the limit may be resumed while its context is small.
- One full round costs a fresh builder about 75 minutes and 400,000 tokens; a five-hour window holds about five full rounds plus critics and the page. Start about five, let them land, judge, start the next five in the next window.
- The user's plan also has a weekly limit (reached on 23 and 25 December; it starts again on Thursdays, 06:00 UTC, next on 7 January). At full speed a week holds about eight five-hour windows. A scheduled check-in that fires into a limit is lost: arm the next one early in the turn, a few minutes after the window ends.
- The lead's own scripts: `tools/lead/page.sh [<commit>:<file> …]` builds from what is committed (older files in place of parts that lost) and serves port 5190, `tools/lead/full.sh` tests the whole journey (13 minutes), `tools/lead/diff.py <old dist> <new dist>` lists what goes to the page.

## Parts
| part | brief | state |
|---|---|---|
| engine, travel, other visitors | – | done |
| narration (33 lines) | – | done |
| The Deep | deep | the page keeps round 4 (ec0f522); round 6 in the tree, cut off by the limit on 1 January 09:05: air between road and hole, the first look and whale of round 4, the shadows of round 5 |
| First Night, intro, story, epilogue | night-story | round 6 (one unbroken close-up of her eye) on the page; preferred blind 2 of 8, 6.6 (critics/film-6.md; the older frames won 28, 38, 49, 56, 58, 64 s, several by a hair); round 7 to start: ONE CIRCLE of the same size and place hands over from pupil to tear to hole to eclipse to sun |
| rider | rider | round 6 (one asymmetric mantle from the left shoulder) on the page; 4 of 5, 5.2 (critics/rider-6.md); round 7 to start: an opaque obsidian board he stands on, the mantle becomes the trail, hands, three blacks |
| score and sound | audio | landed, nobody has heard it yet, no notes file yet. 25 December: the convolution reverb is gone (it piled up gigabytes on a busy machine), the rooms are an exact processor now (`Hall` in src/audio/mixer.ts, measured with tools/audio/rooms.mjs). Round 2 to start: sync with the film's beats (hand over the light 55-58 s) and the new awakenings, mix, limiter, codec delay in the bank, `cue('pause',{on})`, a guard that lowers HRTF and voice count when the audio clock falls behind |
| controls, camera, interface | flow-ui | round 4 on the page (critics/ui-4.md, 6.9); round 5 in the tree, nearly landed: one living astrolabe, one kit for desktop and phone |
| render pipeline | pipeline | steadier ambient light, better reflections and contact shadows merged; to raise: invalid-number guards in composite and history, sharpness, lens, critic |
| The Nave | nave | round 5 on the page (critics/nave-5.md, 6.8); round 6 in the tree, cut off: one coherent projection of the rose that paints the whole congregation, real rubble |
| The Mirror Sea | sea | round 6 (a true mirror) on the page; 4 of 4, 7.0 (critics/sea-6.md); round 7 to start: a surface that remembers, the reflection whose eye stays open |
| The Garden | garden | round 5 (the tree lights the world) on the page; 3 of 4, 7.1 (critics/garden-5.md); round 6 to start: the doorway as the single sacred light in every view |
| The Dust | dunes | round 3 on the page (critics/dunes-3.md, 6.9); round 4 in the tree, cut off: the colossi displace the world |
| Inside the Eye | eye | round 4 on the page (critics/eye-4.md, 6.6); round 5 in the tree, nearly landed: the thousands turn their faces to the traveller |
| paths of light, song | threads | round 4 on the page; paths 1 of 3, path 5.4, song 2.8 (critics/threads-2.md); round 5 to start: the song written ahead of him, a wave that wakes matter |
| doors, tunnel | threads | round 4 on the page; 6 of 6, doors 7.6, tunnel 6.8 (critics/threads-2.md); notes file docs/notes/doors.md missing; to do: the dark side bars near the exit, wood-grain moire of the sand, fringes on open doors |

## After the waves
Independent critics per world and for the whole journey, integration test of the full arc on desktop, touch and gamepad, performance, README (credits, controls, honest notes on techniques, ElevenLabs free-tier licence and attribution), production build, private artifact for the user (then declare `downloads`, `ui`, `room`), PR text.

## Critics
Fresh agent (`model: sonnet`), the prompt of `CRITIC.md` verbatim, neutral file names, frames at 1280x720. Verdicts live in `docs/critics/<part>-<round>.md`. Every awakening should be ONE event: Dust = a ring of light from the queen's heart, Nave = the rose becomes the sun, Garden = the tree becomes the sun, Sea = a leviathan rises, Eye = the people are the light. Every part has been judged at least once except sound, the threads of light and the render pipeline. Order of the queue: film, garden, sea, dust, then critics' round 2 with blind comparison (round 1 frames are in shots/critic/a-g, git-ignored; render the same views again).

## Tests worth repeating
- `tools/check/visit.mjs <base url> shots/visit/desk [390x844t]`: gate, film, both skips, free flight, surge; waits for states, so it works at one frame per second (three minutes).
- `tools/eye/journey.mjs [--port 5190] --every 8 --after 90 --out sheet.png`: from the Deep into the black hole, through the climax and the whole epilogue (about 15 minutes in software rendering).
- `tools/check/journey.mjs <base url of a production build> sea,nave,garden,dunes`: goes to each world, touches the heart, waits for the song to wake, checks that the last door leads home. Start with `deep,<world>` to take the visitor's way through the tunnel. In software rendering allow several minutes per world.
- `tools/check/doors.js`: `node tools/shot.mjs deep --with rider --t 0.05 --size 96x54 --acc 1 --out x.png --eval "$(cat tools/check/doors.js)"` flies through every door of a world from both sides.

- `tools/check/after-skip.mjs plain|nodom`: memory right after the jump to the title on a busy machine. Endless css animations under a filter piled up 10 MB per second there and killed the page (1 January): they move in ticks now (`tools/check/calm-rings.py <repo>` checks and repairs).
- `tools/check/memory.mjs <base url> start,deep,nave,… --q high`: graphics memory per world (25 December: 150 to 470 MB at 1280x720, high). `tools/check/heap.mjs <base url> 150 1280 720`: main memory while the film runs.

## Preview page
- Private artifact "LUCY", slug `718f2911-7196-418b-9000-029cfa5539e8`: the whole journey, updated 1 January, 12:56 UTC (a33c9db with src/realms/deep from ec0f522 and the endless css animations in ticks). Build, test and compare with the scripts in `tools/lead/`, send only what changed to the same slug and remove stale files.
- `src/core/stats.ts`: frame rate, resolution and GPU stand in the open menu only (values of the last seconds of play; the key left of 1 pins the line), because this container has no GPU.
- Preview from HEAD with older parts: build, then `git show <commit>:<file> > <out>/<file>` for parts whose next round is half done, and `npx vite build` again in the out dir. Everything binary must go through `loadBytes()`: a direct `fetch('….bin')` works in dev and is a 404 on the page (check the server log for 404s in every test).
