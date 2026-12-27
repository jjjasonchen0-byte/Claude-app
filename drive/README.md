# Sydney Drive

A driving game set in the real Sydney CBD: three.js and WebGL2, no build step, and a Windows/Linux desktop version for Steam.

**Streets, buildings and land are real data.** Building outlines, roads, light rail, parks, trees and 2,085 shop and venue names come from OpenStreetMap; the ground is Geoscience Australia's 5 m lidar terrain. Where OpenStreetMap has no height for a building, the height is estimated. Façades are generated; about 80 known buildings (QVB, Town Hall, Gateway, Salesforce Tower…) have their own colours and window style.

## Run

- Web: serve this folder with any static server and open `index.html`.
- Desktop: `cd desktop && npm install && npm start` (`-- --windowed` for a window; F11 or Alt+Enter switches full screen).
- Windows and Linux folders for a Steam depot: `cd desktop && npm run build`, then look in `desktop/dist/`.
- Test: `node --import ./tests/three.mjs tests/sim.test.mjs` runs traffic, signals, people, the car and the dirt logic without a screen. `tests/ragdoll.test.mjs` throws every person about; `tests/stations.test.mjs` checks that posts and piers stand clear of roads and tracks and hold up what they should.

Cars: BMW i4, Mercedes-AMG EQE 53, Audi Q4 e-tron, Mini Cooper S and a concept car, chosen in the menu. `js/cars.js` holds their weight, power and grip; the test checks each one's 0–100 time and top speed against the maker's figures. The Mercedes model has no cabin, so it has no driver's-seat view.

Keys: W A S D or arrows, Space handbrake, C camera, Esc menu. Gamepads and touch work too.

## Where the techniques from the six videos are

**Map** – displacement `ground.js` · procedural texture `textures.js` · alpha mask, fractal trees, subsurface light `trees.js` · soft shadows, screen-space AO, volumetric light `post.js`, `main.js` · planar reflection, flow map `water.js` · particles `fx.js` · Poisson-disc planting `tools/city.py` · texture splatting `ground.js` · turbulence `textures.js`, `sky.js` · edge wear `buildings.js` · baked bounce light `light.js`

**Driving** – procedural noise, normal and roughness maps `textures.js`, `ground.js` · caustics `water.js` · Fresnel rim, clearcoat `car.js` · fog, bloom, ACES `post.js`

**Optimisation** – frustum and occlusion culling `cull.js` · batching `car.js`, `gpu.js` · levels of detail `ground.js`, `people.js`, `vehicles.js` · tree billboards `trees.js` · baked light `light.js` · object pools `fx.js`, `grime.js`, `sim.js` · quantised meshes and data `tools/*.mjs` · one trim sheet for all traffic `vehicles.js` · tree-shaken three.js `tools/vendor.mjs` · synthesised audio `audio.js`

**Ten terms** – mesh detail (cut wheel arches) `vehicles.js` · texture mapping `ground.js` · instanced trees `trees.js` · ray-marched clouds lit by sun or moon `sky.js` · PBR paint `car.js` · tail lights that redden the road, inverse-square headlights `light.js` · tyre smoke `fx.js` · skid-mark ribbons `grime.js` · linked steering wheel `car.js` · motion blur `post.js`

**Dirt** – `grime.js`. Each wheel checks what it stands on. Dry grass raises dust, wet grass raises mud, a painted mask puts it on wheels and lower panels first, and it is part of the paint, glass and tyre materials. It stays until you wash the car (menu); rain rinses dust and beads on the paint.

**Tyre tracks** – `tracks.js`, after the sixth reel. Nothing is modelled: a hidden height picture (32 m wide, 1.6 cm to the pixel) lies over the ground round the car, every wheel stamps its tread into it, and `ground.js` reads it. Soil goes down under the tyre and up at both sides, wet soil deeper; the ruts fill in rain, muddy tyres print on the road, and on a wet road each tyre, traffic's too, leaves a dry line that closes in seconds. Drive 16 m on and the ruts are gone; long mud marks (`grime.js`) take over from there.

**Photographed surfaces** (High, Ultra and Max) – road, footpath granite, concrete, sandstone, brick, render, turf, soil and bark are photo scans with normal and roughness maps, in one texture array: `gpu.js`, `textures.js`, packed by `tools/mats.py`. High loads them at 1024 px, Ultra and Max at 2048 px (about 0.5 GB of video memory). Low and Medium keep the generated surfaces and skip the 22 MB download.

**Dents and bumps** – `relief.js` holds one height map: potholes, dug-up strips, sunk covers, dips, long swells, lumpy turf. The picture and the car's wheels both read it, so a hole you see is a hole you feel: wheels drop in, the body follows on its springs, and there is a thump. `ground.js` follows the eye's ray into holes (Medium and up; on Low they are only shaded, not deep), shades them from the sun, fills them in rain and breaks the paint. Where they are is random, not surveyed. Bridges and tunnels are smooth.

**Building fronts** – `buildings.js` traces every pixel of wall into sills, stone surrounds, arches with keystones, lintels, pilasters, downpipes, shop doors and plinths, each with its own edge and shadow; cornices and string courses are real geometry. The stonework needs High or above.

**Real roofs** – `tools/roofs.py` takes NSW Government aerial photos, moves each roof back onto its own footprint (towers lean in the photo) and writes `assets/roofs.webp`; High and above use it if it is there, otherwise the game draws its own roofs. **The picture is not in this repository.** NSW lists its imagery as CC BY, but the web service also names other companies' photos and one release sheet says no derivatives. Get a written yes from Spatial Services before you share or sell a build that contains it. To make it: `python3 -I tools/roofs.py <cache folder>` (a few minutes, 28 downloads). The photos look straight down, so they hold no walls.

**Real street photos** – `facades.js` puts a straightened photograph on the wall it shows; the game's sun, shadows and rain act on it, dark glass reflects, and some windows light up at night. One so far, the Chief Secretary's Building in Bridge Street; every other façade is generated. To add one: put its title on Wikimedia Commons, the four corners of the front and the wall in `tools/street_walls.py`, then run `CONTACT=you@example.com python3 -I tools/street.py`. Wikimedia refuses scripts without a contact, and the tool refuses photos that are not CC0, public domain, CC BY or CC BY-SA. `tools/street_candidates.tsv` lists 128 more photos of buildings on this map, with licence and photographer. A small photo can be made four times as wide and tall first with `tools/hd.py` (Real-ESRGAN, runs without a graphics card), which guesses the fine detail; this one was. Google Street View cannot be used: its [terms](https://cloud.google.com/maps-platform/terms) (3.2.3) rule out storing the images or making content from them. The 3D views are no way round it: [Google's rules for its 3D tiles](https://developers.google.com/maps/documentation/tile/policies) forbid offline use and extracting or tracing buildings, and [Apple's map terms](https://www.apple.com/legal/internet-services/maps/terms-en.html) forbid copying or extracting imagery. Textured 3D meshes of Sydney are sold by [MetroMap](https://metromap.com.au/plans/3d-shelf-models/sydney-standard-res-3d-model-2023) and [Vexcel](https://vexceldata.com/products/3d-cities/sydney); get the right to ship them in a game in writing.

**Traffic** – `models.js` lists 28 vehicles by measurements, from a 2003 Commodore and an old Corolla, HiLux and HiAce to the Ranger, RAV4, Model Y and Sealion 7, weighted by what sells and how old Australian cars are; buses are a white-and-blue single-decker, an electric one and a yellow double-decker. `vehicles.js` lofts the bodies and draws lamps, grilles and plates on one sheet. They are lookalikes without badges. Among them drive real cars (`fleet.js`, `assets/traffic/`): `tools/traffic.mjs` thins openly licensed models to about 36,000, 8,000 and 1,400 triangles, throws away what the street cannot see, and marks every triangle with what it is made of, so all of them share one material and no textures. Up close they have clear glass, a cabin, someone at the wheel and their own wheels.

**Edge of the map** – `bounds.js`. Dashed diagonal bars stand along the edge and the harbour, strong from a distance and fading as you come near. They are solid: `player.js` keeps the car on land. Swap the two numbers in `mix(.12, .85, …)` to make them grow stronger instead.

**Loading** – bars for each part on the start screen, and a pop-up with bars when you change car.

Measured on the way: the view from the Harbour Bridge went from 859 draw calls and 1.96 M triangles to 316 and 0.65 M; three.js from 455 KB to 169 KB compressed.

## Rebuild the data

`tools/city.py` (OpenStreetMap extracts + elevation grid → tables) then `tools/pack.mjs` → `assets/city.bin`. `tools/car.mjs`, `tools/people.py` and `tools/vendor.mjs` make the concept car, the people and `vendor/three.js`; `tools/realcars.mjs` makes the four real cars in `assets/cars/` and `tools/traffic.mjs` those in traffic; `tools/mats.py` packs the surfaces.

Road edges are fitted to kerb points and footpaths surveyed for OpenStreetMap. `tools/truth.py` measures how far the game's kerbs are from them; built with `HOLD=5`, on points the fit has not seen. `tools/compare.py` draws the real map beside the game's. With `--photo` it lays the game's kerbs on NSW Government aerial photos. `tools/stations.py` places platforms, canopy posts, bridge piers and rails; mapped supports come first, the rest are worked out from spans and what is below.

## Credits and licences

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. `assets/city.bin` is a derived database under the same licence.
- Elevation © Commonwealth of Australia (Geoscience Australia), CC BY 4.0.
- Cars, all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and modified (cabin moved to right-hand drive, plates replaced, parts split so the wheels steer, meshes and textures compressed). The files came from the public project `amirrezaalasti/dasauto` and still carry their author and licence:
  - "[2022 BMW i4](https://sketchfab.com/3d-models/2022-bmw-i4-1f23525ab55746899e3645e3352981c2)", "[2022 Audi Q4 e-tron](https://sketchfab.com/3d-models/2022-audi-q4-e-tron-5d34f3e7141d4562b4f0c257ff54326b)" and "[2021 Fiat e500](https://sketchfab.com/3d-models/2021-fiat-e500-94dd3a8ce4ad45c8819541a33cb400b2)" by tonielpro520
  - "[Mercedes-Benz EQE](https://sketchfab.com/3d-models/mercedes-benz-eqe-43643cf5bc26471083d66d0d3b85de4f)" by Emre Çınar (emrecnarr)
  - "[Mini Cooper S Facelift](https://sketchfab.com/3d-models/mini-cooper-s-facelift-2baca439d2494e02b99596014b49ebd3)" by Mona x Supercars (Car2022)
  - "Car Concept" by Darmstadt Graphics Group and Eric Chadwick, via Khronos glTF sample assets
- The licence above is the uploader's. It does not cover the makers' trade marks or designs (BMW, Mercedes-Benz, Audi, Mini). Get their permission, or ship only the concept car, before selling the game.
- Building photographs: listed with photographer, licence and link in `assets/street/walls.json`, and in the game under Credits. Each keeps its own licence; the changed copies (straightened, recoloured, sharpened by AI) of CC BY-SA photos are CC BY-SA too.
- Surfaces: [Poly Haven](https://polyhaven.com), CC0: tarred_gravel, asphalt_04, granite_tile_03, sandstone_blocks_05, marble_01, red_brick_03, painted_plaster_wall, sparse_grass, bark_platanus, bark_bluegum, mud_forest, concrete_wall_009.
- Roof photographs, if you make them: NSW Imagery © State Government of NSW and Spatial Services (DCS), changed. See "Real roofs" above.
- People: Microsoft Rocketbox, MIT. three.js, MIT. Overpass font, OFL 1.1.
- Shop and building names are real and belong to their owners. Get advice, or remove them, before selling the game.
