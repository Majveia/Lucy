# LUCY

**A playable universe about the first one who looked up.**

A night lake in the Afar, 3.2 million years ago. Someone small stands up, looks at the sky and reaches for it. That is where this begins. You ride a blade of light through a cosmos with a sleeping black hole at its centre. Four songs in four worlds can wake it. A voice walks beside you, and at the end you learn whose it is.

Built with [three.js](https://threejs.org) on WebGL 2. No game engine, no downloaded models, no photo textures: shapes, light, sky, water, cloth and music come from the code and the tools in this repository.

## Run it

```
npm install
npm run dev       # http://localhost:5173
npm run build     # static site in dist/
```

A recent desktop or mobile browser with hardware acceleration. Put on headphones, turn off the lights. The picture is graded for deep black and wide colour (Display P3), so an OLED screen shows it best. Resolution and detail adapt to the machine; quality can be fixed in the menu.

## Controls

| | Mouse and keyboard | Touch | Gamepad |
|---|---|---|---|
| Fly, carve | mouse steers, `W A S D` | left thumb anywhere | left stick |
| Look | mouse | right thumb | right stick |
| Surge | hold `Shift` or right button | push the thumb past the ring | RT |
| Leap, rise | `Space`, hold to rise | leap button, hold to rise | A |
| Dive | `C` | look down and go | LT |
| Sing | click or `F` | sing button or tap | X or B |
| Tricks | `Q` `E` roll, `R` flip, `X` spin | flick | bumpers, Y |
| Photo mode | `P` | two resting fingers | Back |
| Menu | `Esc` | top corner | Start |

The whole interface is one ring: it stands over the name of a place, rests in the corner, lies under your thumb, opens into the menu and flattens into the scale of the lens. One hand is enough: hold the left mouse button to go, the right one to surge, or use the arrow keys alone. Captions, volume, quality, sensitivity, inverted look and left-handed touch are in the menu.

## The worlds

| World | Song | What it is |
|---|---|---|
| First Night | – | the lake, the galaxy, the first one who looked up |
| The Deep | – | planetary rings beside a black hole; the doors to everything else |
| The Nave | organ and beat | a cathedral that remembers how to dance |
| The Mirror Sea | whale song and cello | an ocean under a moon that stands in a drowned rose window |
| The Garden | plucked strings and flute | a living meadow around the World Tree |
| The Dust | drums and a bowed fiddle | colossi of people who were loved, mended with gold |
| Inside the Eye | all four | what the black hole was dreaming |

## How it is made

- **Light.** An HDR renderer of its own: G-buffer, visibility-bitmask ambient occlusion with one-bounce screen-space global illumination, hierarchical stochastic reflections, contact shadows, cascaded sun shadows, planar mirrors, half-resolution volumetrics with temporal reprojection, temporal super-resolution, motion blur, depth of field, bloom, eye adaptation and a film curve that keeps true black.
- **Ray and path tracing, honestly.** Browsers offer no hardware ray tracing. What is path traced here is baked offline by small path tracers in `tools/` (the cathedral's light, for example). What is ray traced at run time is marched in shaders: the bending of light around the black hole, clouds, water, glass.
- **Worlds.** Physically based atmosphere, FFT ocean, wind-driven grass and trees, sculpted statues, all generated or baked by the programs in `tools/`.
- **Rider.** A procedural character: inverse kinematics on a moving board, cloth for cape and ribbons, one continuous motion model from surfing to gliding, flying and diving.
- **Music.** A score in the Ethiopian tizita mode, synthesised in `tools/audio`, arranged live: every world adds its song to the others. Spatial sound with HRTF, and a room per world computed by an audio processor of its own.
- **Other travellers.** Where the host supports it, everyone who has the same page open appears as a light in the sky. No names, no chat.

- **Judging.** Every part goes through rounds: a fresh builder, then a separate critic who sees old and new side by side without knowing which is which and scores the better one against the best games and films. Verdicts, blind results and marks are in `docs/critics/`, unedited.

`docs/BIBLE.md` is the vision and the contracts between modules, `docs/STATUS.md` the state of every part, `docs/CRITIC.md` the brief for the critic who is never pleased.

## What has not been tested

Everything was built and checked in a software renderer, without a graphics card, a loudspeaker or a real phone. The frame rate on real hardware and the sound as heard by a human are open questions; the menu shows frame rate, resolution and graphics card of the last seconds of play.

## Credits and licences

- Narration generated with [ElevenLabs](https://elevenlabs.io) on its free plan: attribution is required and commercial use is not allowed. Record the lines again under another plan before using LUCY commercially.
- Typefaces: Cormorant and Noto Serif Ethiopic, SIL Open Font License 1.1 (`src/ui/fonts/OFL.txt`).
- three.js, MIT License.
- The name belongs to a fossil: AL 288-1, *Australopithecus afarensis*, found at Hadar in 1974 and called Lucy by the people who found her, and Dinkʼinesh, "you are marvellous", in Amharic.
