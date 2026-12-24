# LUCY: where the work stands

Read this first when picking the work up on a fresh machine. Vision and rules: `BIBLE.md`. Judging: `CRITIC.md`. One brief per builder: `briefs/`.

## Working rules
- Usage per five hours is limited and shared with the user's other chats: at most four or five builders at a time. Each lands a complete, working version first, then faces a separate harsh critic (fresh sub-agent, blind A/B with `tools/ab.mjs`), and writes ten lines in `docs/notes/<part>.md`.
- Builders never commit; the lead scans, runs `npx tsc --noEmit` and a harness smoke test, commits and pushes to `claude/eloquent-babbage-ixzjnz` (draft PR #1).
- `tools/serve.sh` starts the dev server, `tools/shot.mjs` renders one view, `tools/night/film.mjs intro --from 0 --to 66 --every 3 --label --out sheet.png` renders the opening as a contact sheet, `tools/rider/look.mjs <realm> --shots back,front` puts standard cameras on the rider.
- Binary assets are loaded only through `loadBytes()` (`src/core/bytes.ts`); the build turns every `.bin`/`.gz` into json because the host serves those as downloads.
- A surface shader that writes an invalid number is written as black (`lucySafe` in `src/core/gbuffer.ts`). A black object therefore usually means a broken input, not missing light. `lucySky` lets negative numbers through on purpose: mirrors use them.

- **One round = one FRESH builder** (since 24 December, 19:50 UTC): `ROUND.md` is the common handover, the order names brief, notes, last verdict, judged frames and the state of the code. Resumed builders had grown to 600,000-800,000 tokens, and every step re-read all of it. Never resume the old ones; a fresh one that was cut off by the limit may be resumed while its context is small.
- About five to seven builders at once: the four cores of this container are the other limit.
- The user's plan also has a weekly limit (hit on 23 December, 01:24 UTC).

## Parts
| part | brief | state |
|---|---|---|
| engine, travel, other visitors | – | done |
| narration (33 lines) | – | done |
| The Deep | deep | round 3 preferred blind 3 of 4, 6.3 (critics/deep-3.md); round 4 running: the black hole as the only sun, enormous, about 70 % of the frame's width |
| First Night, intro, story, epilogue | night-story | round 3 preferred blind 7 of 7, 7.0, title 8.3 (critics/film-3.md); round 4 running: light bleeds between the fingers, five long shadows |
| rider | rider | round 3 preferred blind 4 of 5, but only 4.8 (critics/rider-3.md); round 4 running: pose first, then the cape as the trail, contact, materials |
| score and sound | audio | landed; to raise: mixer and limiter, codec delay in the bank, nobody has heard it yet |
| controls, camera, interface | flow-ui | round 2 preferred blind 8 of 8, 7.1 (critics/ui-2.md); round 3 ordered, barely begun: one astrolabe that is menu mark, menu and focus scale. Open from the rider's critic: at full speed the rider should be at least 110 px high in a 540 px frame |
| render pipeline | pipeline | steadier ambient light, better reflections and contact shadows merged; to raise: invalid-number guards in composite and history, sharpness, lens, critic |
| The Nave | nave | round 3 preferred blind in only 1 of 3, 6.3 (critics/nave-3.md): the floor too loud, the air missing; round 4 to start: the rose as the only light at night |
| The Mirror Sea | sea | round 3 preferred blind 4 of 4, 6.7, whale 7.3 (critics/sea-3.md); round 4 to start: the whale as weather |
| The Garden | garden | round 3 preferred blind 2 of 4, 6.6 (critics/garden-3.md): the woken night finally beats the old one; round 4 to start: the world answers the tree |
| The Dust | dunes | critic 5.2 (critics/dunes-1.md); round 2 begun: one travelling ring of light |
| Inside the Eye | eye | round 2 preferred blind 6 of 8, 6.4 (critics/eye-2.md); round 3 begun: one light at the heart |
| sparks, doors, tunnel, light effects | threads | round 2 nearly landed: light paths in the matter of each world, paths to the doors in the Deep, tunnel stretch inside the ring |

## After the waves
Independent critics per world and for the whole journey, integration test of the full arc on desktop, touch and gamepad, performance, README (credits, controls, honest notes on techniques, ElevenLabs free-tier licence and attribution), production build, private artifact for the user (then declare `downloads`, `ui`, `room`), PR text.

## Critics
Fresh agent (`model: sonnet`), the prompt of `CRITIC.md` verbatim, neutral file names, frames at 1280x720. Verdicts live in `docs/critics/<part>-<round>.md`. Every awakening should be ONE event: Dust = a ring of light from the queen's heart, Nave = the rose becomes the sun, Garden = the tree becomes the sun, Sea = a leviathan rises, Eye = the people are the light. Every part has been judged at least once except sound, the threads of light and the render pipeline. Order of the queue: film, garden, sea, dust, then critics' round 2 with blind comparison (round 1 frames are in shots/critic/a-g, git-ignored; render the same views again).

## Tests worth repeating
- `tools/check/visit.mjs <base url> shots/visit/desk [390x844t]`: gate, film, both skips, free flight, surge; waits for states, so it works at one frame per second (three minutes).
- `tools/eye/journey.mjs [--port 5190] --every 8 --after 90 --out sheet.png`: from the Deep into the black hole, through the climax and the whole epilogue (about 15 minutes in software rendering).
- `tools/check/journey.mjs <base url of a production build> sea,nave,garden,dunes`: goes to each world, touches the heart, waits for the song to wake, checks that the last door leads home. Start with `deep,<world>` to take the visitor's way through the tunnel. In software rendering allow several minutes per world.
- `tools/check/doors.js`: `node tools/shot.mjs deep --with rider --t 0.05 --size 96x54 --acc 1 --out x.png --eval "$(cat tools/check/doors.js)"` flies through every door of a world from both sides.

## Preview page
- Private artifact "LUCY", slug `718f2911-7196-418b-9000-029cfa5539e8`: the whole journey, updated 24 December, 15:01 UTC, version `1798124513-0da0` (a227df2, with src/realms/eye/{arch,glsl}.ts from 91bb059 because the Eye's round 3 is only half done and too dark, and src/realms/night/*.ts from 9cc5e54 because the film's round 4 has only begun). Build it with `LUCY_ABOUT="…" tools/preview.sh <out dir> deep night sea nave garden dunes eye`, compare hashes with `list_files`, send only what changed to the same slug and remove stale files.
- `src/core/stats.ts`: frame rate, resolution and GPU stand in the open menu only (values of the last seconds of play; the key left of 1 pins the line), because this container has no GPU.
- Preview from HEAD with older parts: build, then `git show <commit>:<file> > <out>/<file>` for parts whose next round is half done, and `npx vite build` again in the out dir. Everything binary must go through `loadBytes()`: a direct `fetch('….bin')` works in dev and is a 404 on the page (check the server log for 404s in every test).
