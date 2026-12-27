# Sydney Drive

A driving game set in the real Sydney CBD: three.js and WebGL2, no build step, and a Windows/Linux desktop version for Steam.

**Streets, buildings and land are real data.** Building outlines, roads, light rail, parks, trees and 2,085 shop and venue names come from OpenStreetMap; the ground is Geoscience Australia's 5 m lidar terrain. Where OpenStreetMap has no height for a building, the height is estimated. Façades are generated; about 80 known buildings (QVB, Town Hall, Gateway, Salesforce Tower…) have their own colours and window style.

## Run

- Web: serve this folder with any static server and open `index.html`.
- Desktop: `cd desktop && npm install && npm start` (`-- --windowed` for a window; F11 or Alt+Enter switches full screen).
- Windows and Linux folders for a Steam depot: `cd desktop && npm run build`, then look in `desktop/dist/`.
- Test: `node --import ./tests/three.mjs tests/sim.test.mjs` runs traffic, signals, people, the car and the dirt logic without a screen.

Keys: W A S D or arrows, Space handbrake, C camera, Esc menu. Gamepads and touch work too.

## Where the techniques from the five videos are

**Map** – displacement `ground.js` · procedural texture `textures.js` · alpha mask, fractal trees, subsurface light `trees.js` · soft shadows, screen-space AO, volumetric light `post.js`, `main.js` · planar reflection, flow map `water.js` · particles `fx.js` · Poisson-disc planting `tools/city.py` · texture splatting `ground.js` · turbulence `textures.js`, `sky.js` · edge wear `buildings.js` · baked bounce light `light.js`

**Driving** – procedural noise, normal and roughness maps `textures.js`, `ground.js` · caustics `water.js` · Fresnel rim, clearcoat `car.js` · fog, bloom, ACES `post.js`

**Optimisation** – frustum and occlusion culling `cull.js` · batching `car.js`, `gpu.js` · levels of detail `ground.js`, `people.js`, `vehicles.js` · tree billboards `trees.js` · baked light `light.js` · object pools `fx.js`, `grime.js`, `sim.js` · quantised meshes and data `tools/*.mjs` · one trim sheet for all traffic `vehicles.js` · tree-shaken three.js `tools/vendor.mjs` · synthesised audio `audio.js`

**Ten terms** – mesh detail (cut wheel arches) `vehicles.js` · texture mapping `ground.js` · instanced trees `trees.js` · ray-marched clouds lit by sun or moon `sky.js` · PBR paint `car.js` · tail lights that redden the road, inverse-square headlights `light.js` · tyre smoke `fx.js` · skid-mark ribbons `grime.js` · linked steering wheel `car.js` · motion blur `post.js`

**Dirt** – `grime.js`. Each wheel checks what it stands on. Dry grass raises dust, wet grass raises mud, a painted mask puts it on wheels and lower panels first, and it is part of the paint, glass and tyre materials. It stays until you wash the car (menu); rain rinses dust and beads on the paint.

**Photographed surfaces** (High, Ultra and Max) – road, footpath granite, concrete, sandstone, brick, render, turf, soil and bark are photo scans with normal and roughness maps, in one texture array: `gpu.js`, `textures.js`, packed by `tools/mats.py`. High loads them at 1024 px, Ultra and Max at 2048 px (about 0.5 GB of video memory). Low and Medium keep the generated surfaces and skip the 22 MB download.

Measured on the way: the view from the Harbour Bridge went from 859 draw calls and 1.96 M triangles to 316 and 0.65 M; three.js from 455 KB to 169 KB compressed.

## Rebuild the data

`tools/city.py` (OpenStreetMap extracts + elevation grid → tables) then `tools/pack.mjs` → `assets/city.bin`. `tools/car.mjs`, `tools/people.py` and `tools/vendor.mjs` make the car, the people and `vendor/three.js`; `tools/mats.py` packs the surfaces.

## Credits and licences

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. `assets/city.bin` is a derived database under the same licence.
- Elevation © Commonwealth of Australia (Geoscience Australia), CC BY 4.0.
- Car: "Car Concept", Darmstadt Graphics Group and Eric Chadwick, via Khronos glTF sample assets, CC BY 4.0, modified.
- Surfaces: [Poly Haven](https://polyhaven.com), CC0: tarred_gravel, asphalt_04, granite_tile_03, sandstone_blocks_05, marble_01, red_brick_03, painted_plaster_wall, sparse_grass, bark_platanus, bark_bluegum, mud_forest, concrete_wall_009.
- People: Microsoft Rocketbox, MIT. three.js, MIT. Overpass font, OFL 1.1.
- Shop and building names are real and belong to their owners. Get advice, or remove them, before selling the game.
