# Credits

## Textures (CC0, public domain)

1K JPG image maps (colour, normal GL, roughness), recompressed for the web in `public/tex/`.

| File prefix | Source | License |
| --- | --- | --- |
| `wood_table_worn_*` | https://polyhaven.com/a/wood_table_worn | CC0 |
| `plywood_*` | https://polyhaven.com/a/plywood | CC0 |
| `wool_boucle_*` | https://polyhaven.com/a/wool_boucle | CC0 |
| `cardboard001_*` (corrugated, torn: the crates) | https://ambientcg.com/view?id=Cardboard001 | CC0 |
| `cardboard003_*` (plain card normal map) | https://ambientcg.com/view?id=Cardboard003 | CC0 |
| `fabric034_*` (felt, tinted in code) | https://ambientcg.com/view?id=Fabric034 | CC0 |

Procedural, made in code (`src/materials.ts`, `src/stickers.ts`): the knit on Germoglio, the kraft liner, the corrugated
cut edges, the kitchen sponge, the crinkled tinfoil, the fuzz fibres, the stickers, the kitchen tiles and the night sky.

## Character, music, sound

Germoglio is an original character (procedural Three.js, no downloaded model). Music and sound effects are synthesized
in the browser with Web Audio (`src/audio.ts`): no samples.

## Font and libraries

- Patrick Hand by Patrick Wagesreiter, Google Fonts, SIL Open Font License 1.1.
- three.js (MIT), Rapier / @dimforge/rapier3d-compat (Apache-2.0), postprocessing by pmndrs (Zlib), N8AO (ISC).
- Playwright (Apache-2.0), dev only, for the scripted bot and screenshots.

## AI disclosure

Code, levels, character, stickers, music and texts written with Claude (Anthropic), directed and reviewed by Davide.
