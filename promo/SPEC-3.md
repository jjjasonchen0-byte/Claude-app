# Advert 3: "Every trip at once"

A toy Sydney, sunny, in one take. 1080×1920, 30 fps, 41.7 s. Music only version is the one that goes out.

**The idea.** "Let's meet halfway." Halfway for who? Four friends start from four ends of town and all set off at the
same moment; the camera rides along with each (ferry, bike, tram, bus) until they arrive together. Then the city folds
flat into the app's own map, and the map turns out to be on a phone. That evening, the harbour: the sun lifts off and
becomes the dot of "meet•". The ending answers the opening: "Halfway for everyone."

**What's real.** The city is Sydney's own buildings, streets and water (OpenStreetMap, through OpenFreeMap), the trips
are the app's own answer for this group, line by line, and the phone shows the live app. The flat city and the app's map
line up to the pixel (both Web Mercator, zoom 12).

| Who | From | How | Time |
|---|---|---|---|
| You | Randwick | L2 light rail | 31 min |
| Ryan | Manly | F1 ferry | 30 min |
| Jake | St Leonards | bike, over the Harbour Bridge | 30 min |
| Emily | Newtown | 426 bus | 35 min |

They meet at Fratelli Fresh, Bridge Street. (The free routing service puts bikes on a ferry beside the Bridge, so the
stretch over the Bridge is drawn by hand; the time is the app's.)

**Beats** ("Tonight", Michael Ramir C., Mixkit, 105.02 BPM; one beat is 17.14 frames)

| Beat | Picture | Words |
|---|---|---|
| 0 | The Opera House, then up | "Let's meet halfway." / Halfway for who? |
| 8 (the drop) | The whole harbour; a pin a beat | Four friends. Four ends of town. |
| 16 | Everyone sets off; down to the ferry | Meet checks every trip at once. |
| 19, 24.5, 30, 34 | Ferry, bike, tram, bus | one line each |
| 40 | The meeting point lands; four times | And everyone gets there together. |
| 45–48 | The city folds flat into the app's map | |
| 50.6 | The phone: times, places, invite | Fair for everyone… / 146 places to eat… / Send the invite. |
| 62–73 | Golden hour; the end card | Halfway for everyone. Coming to an App Store near you. Play Store as well! |

**How it's made**

1. `city3d/build.mjs` map tiles → the city's shapes; `bake.py` + `split.py` → its light and shadows; `routes.py` → everyone's route.
2. `capture/city-app.mjs` films the live app (answers kept by `city3d/store.mjs`).
3. `city3d/render.mjs` draws the 3D frames (each is a function of its number; fast moves are made of up to four moments). `city3d/film.js` is the camera.
4. `city3d/sounds.py` makes the horn, bells, brakes and gulls.
5. `src/ad3/` puts it together; `./render3.sh` renders, mixes and masters → `out/meet-ad3.mp4`.

**Credit to give with the video:** the toy city is drawn from OpenStreetMap data, so the post should say "Map data © OpenStreetMap contributors".
