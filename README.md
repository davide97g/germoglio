# Gomitolo (craft-mock)

Visual mock of a 2.5D craft physics platformer for the December series "Videogiochi della mia infanzia".
Built to judge look and feel before the full build. It is an original design: a knitted wool doll on a homemade
craft table (cardboard, felt, buttons, spools, tape, a wooden ruler).

## Run

```sh
bun install
bun run dev        # builds to dist/ and serves http://localhost:5190
bun run shots      # rebuilds and saves 3 screenshots (1280x720) to shots/ via agent-browser
```

`?wide` in the URL starts on the whole-room camera.

Controls: A/D or arrows to move, Space to jump (tap for a short hop), W/S or up/down to change plane,
hold Shift or E to grab the crate.

## What is in the mock

- **Doll**: procedural Three.js (no rigged model). Knit sphere body and head (procedural stockinette normal map),
  button eyes with thread, stitched smile, felt cheeks and belly patch with running stitches, cross-stitch neck seam,
  knit beanie with a bouclé pompom. Squash and stretch on jump and landing, waddle and bob when walking, procedural
  arm/leg swing, arms up in the air, arms forward when grabbing, 3/4 turn toward the direction of travel.
- **World**: one room about 2.5 screens wide. Painted-cardboard sky, three rows of extruded felt hills, felt rainbow,
  sun and clouds hung on threads, popsicle-stick fence, felt flowers with button centres, grass felt mats, a taped
  cardboard box, button-stack stairs, thread spools, tape roll, yarn ball with a needle, pin cushion, scattered buttons.
- **3 planes** (front/middle/back): W/S hops between them; blocked if something occupies the target plane.
- **Physics (Rapier)**: dynamic capsule player, grabbable corrugated crate (drag it to climb the box), seesaw (wooden
  ruler on a spool, revolute joint), 4 score bubbles with a button inside, one prize bubble with a felt star.
- **Look**: CC0 PBR textures (see CREDITS.md), warm key light with soft VSM shadows, cool sky fill, warm rim,
  room environment for reflections, GTAO contact shadows, bokeh depth of field focused on the doll, ACES tone
  mapping, handheld camera wobble, lens vignette, warm grade and film grain. Audio: none.

## What the full game would add

- Real level design: 4-6 rooms (garden, kitchen drawer, sewing box, attic), checkpoints, hazards (scissors, iron, pins).
- More physics toys: wheels, pulleys, rope (yarn) swings, sponge platforms, magnets, breakable paper.
- Better character: real skinned soft-body or bone chain for limbs, cloth-like secondary motion, expressions
  (button eyes blink by rotating), costumes from collected bubbles.
- Feel: coyote time, jump buffering, ledge grab, dust/fluff particles, camera framing zones.
- Audio: soft felt footsteps, cardboard thumps, bubble pops, a gentle acoustic track.
- Quality: higher-res textures, real depth-of-field (bokeh with proper gather) and a TAA pass, mobile touch controls,
  title screen, itch.io build.
