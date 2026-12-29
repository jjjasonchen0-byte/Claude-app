# Meet

Find somewhere that's roughly as close for everyone in a group, with a press of a button.

1. **Enter where you're starting from.** The start screen is just the logo and an address bar; the arrow at its end uses your current location. The map centres on your address. The **meet** wordmark at the top of the map brings you back here (**Back to map** returns to the map as it was).
2. **Add the people you're meeting**: pick their address (type it, or tap the map), give them a name if you like, then **Add person**. Changed your mind before **Add person**? Pull the panel's tab down: nothing is added and the keyboard goes down. The **heart** keeps an address on your device, to pick again another time (saved addresses show when the address box is empty). Each person's row (with a switch that slides to leave them out or bring them back) is two lines (name with how they travel beside it, then address), with a heart on their picture (not on yours): hollow, or filled once their address is kept (tap it, or double-tap the row). **Tap a row** to open it where it is, at once: it grows taller, with a pencil beside the name and the whole address lower down with a pencil at its end; a pencil turns its line into a box with a save button. Drag a dot to move someone. Addresses aren't shown on the map: only names (someone without one has a plain pin), and tapping a pin shows that person's address. Everyone has their own **way of travelling** (public transport, walk, bike or drive): tap the pill next to a name to change it. It's remembered.
3. Choose when everyone leaves (**Now**, or a date and time; **Reset** in the date picker goes back to now, in Safari as everywhere else), then press **Let’s meet** (the last thing in the list; what scrolls fades out softly at the panel's bottom edge). On a phone, with the sheet pulled all the way down, Let’s meet is also a ▶ button of Liquid Glass (60 px) just above the sheet on the right; it rides on the sheet's top and fades away as the sheet is pulled up. Meet looks for the spot where everyone's **travel times are as similar as possible**, without making anyone's trip much longer than it has to be (the longest trip may grow by about 12% at most): someone driving is asked to go further than someone walking.
   - Walking, cycling and driving: travel times to a grid of spots around the group, zooming in around the best one. They are worked out in your browser over the streets of the map's own tiles (the same streets the search animation floods), with speeds fitted to the routing service's own times, so finding the spot asks no service for anything. Directions to the place you pick come from the routing service.
   - Public transport: real times from each rider to every stop in the area at that time, so the spot is picked among stops everyone can reach (a bigger station wins a tie). The three best are then checked against the actual journeys people will be shown.
   - Then the pin moves to **somewhere a group can meet**: the liveliest café, restaurant, pub, park, museum or shops within 500 m (never a motorway, railway line or car park), and the results are named after it. With no such place nearby, the spot stays on a street you can walk along.

   Meanwhile the panel slides down out of the way and the search plays out **on the map as it is**, dimmed a little so the lines stand out (it only moves, smoothly, if someone is out of sight):
   - Everyone's reach floods out along the streets together, each in their colour behind a bright front, converging on the meeting point. Each flood is timed as progress through that person's own trip, so the map divides into territories that meet at the pin.
   - A pin drops, labelled with a park or landmark right there (or the street). Everyone's real route lights up and they travel along it, gathering above the pin with their trip times on their name tags.

   Then the dimming lifts, leaving the routes on the map, and the panel slides back up with the results, as the map glides a little to put the meeting point in the middle of what's in sight, with everyone still on it. The floods are shortest-path searches over the streets in view, which come from the same OpenFreeMap vector tiles as the map. **Skip** jumps to the end, and the animation speed is in the menu.
4. A panel shows everyone's travel time to the spot, **Show route** (just your way there, step by step) and **Send invite**, and lists what's nearby in tabs (Food, Drinks, Fun, Culture, Outdoors, Shopping). Each tab has listings with counts, e.g. `Italian 4`, each with its own icon (fork and knife for restaurants, fries for fast food, a croissant for bakeries, a coffee cup for cafés, a beer for pubs, and so on); a place without a photo shows its listing's icon, and so does its pin on the map.
5. Pick a listing to see the places **with a photo, rating, opening status and address**, and as numbered pins on the map. Sort by nearest, fairest for everyone, or top rated.
6. Open a place for a **full page like a search result**: photos (tap to view full screen), rating with a breakdown, reviews, opening hours, phone, website and menu, what it offers (outdoor seating, takeaway, step-free…), and **real directions for everyone, each in their own way of travelling**: public transport (lines in their official colours, times, changes, walking legs, with *Leave now* or *Arrive by*), walking, cycling or driving.
7. **Send the location** by share sheet, WhatsApp, Messages, Email, Telegram, copy, a calendar invite, or Google/Apple Maps.

**The menu** (the ≡ button) opens out into **Settings** (your starting point, the default way to travel, the animation speed, the look and past meetups) and **Saved** (the addresses you've kept with the heart: add one to the meetup with a tap, or forget it).

**Map credits** (OpenStreetMap's licence asks for them on the map) show in full when the map appears, then fold into a small ⓘ in the corner (bottom left on a phone, as in Apple Maps, with ▶ on the right) after five seconds or as soon as the map is touched; tapping the ⓘ shows them again. Google's logo and credit stay in sight while its map is on.

**No sign-in.** Your starting point, the people you meet, addresses you've kept with the heart, past meetups and settings are all saved on your device, in the browser's storage. Nothing about you is kept on the server. (They don't move between devices, and clearing the browser's site data clears them.) The **Privacy & Terms** page (`/privacy`, with the terms at `/terms`) says the same for your visitors: what stays on their device, what is sent to which service and why, and the terms of use, including the notice Google's terms ask for. It is linked at the foot of the start screen and in the menu, and has a button to delete everything Meet saved on that device. Set `MEET_CONTACT` so it shows how to reach you.

The look follows Apple's design language, in the spirit of its **Liquid Glass**: a quiet map with white streets and no shop icons, the system font, floating surfaces of clear frosted glass with a rim of light along their edges, capsule-shaped buttons and fields (a button or link goes slightly grey while it is pressed), inset grouped lists, coloured category tiles, iOS-style switches and segmented controls (the choice under a lens of glass). With *Reduce transparency* on, the glass is nearly solid. On phones the panel is a sheet of glass floating above the bottom of the screen, meeting the screen's edges when pulled all the way up. Drag its handle to resize it (it slides with your finger), or tap the handle to collapse and expand it; swiping its content up while it's scrolled to the top grows it too (and down at the top shrinks it), as on an iPhone. Every page opens at the size it was last pulled to. Going from page to page, the next page slides in from the right (and back again), as in an iPhone app.


### Design rules

Meet follows a few simple rules, so it stays consistent as it grows:

- **8px spacing.** Every gap, margin and padding is on one scale: 2, 4, 8, 12, 16, 24, 32, 40, 48… (round buttons are 48px; the play button is 60px). The only exceptions are invisible enlarged touch areas and centring maths.
- **Buttons start with a verb**, then what they act on: *Add person*, *Show route*, *Send invite*, *Get directions*, *Copy text*, *Back to map*. (In the tight search status chip, *Skip* and *Stop*.)
- **Status colours mean one thing each**: green for open, included and done; orange for closing soon; red for closed and errors; blue for actions and what's chosen.
- **Errors say what's wrong and what to do**: "Location is blocked for Meet. Allow it in your browser's settings, or type your address."
- **Waiting is shown**: a spinner in an address box while it looks something up, "Looking up address…" on the map, a status chip while searching, and buttons that can't be pressed twice while their action runs.
- **No filler words**: "Ways of travelling changed", not "The meeting point was picked for the old ways of travelling".

## Run it

```bash
npm install
MEET_CONTACT="you@example.com" npm start      # http://localhost:3000
```

Requires Node 20.3+. Dependencies are Leaflet and MapLibre (for the map), served from `node_modules`. The server keeps one small file, `data/db.json`: which Tripadvisor and Google listings match which places, so it doesn't look them up twice. Set `DATA_FILE` to change where. Set `PORT` to change the port.

### Settings

| Variable | What it does |
| --- | --- |
| `MEET_CONTACT` | Your email or website, sent to the routing services so they can reach you (Transitous requires it), and shown as the contact on the Privacy & Terms page |
| `TRIPADVISOR_API_KEY` | Optional. Turns on Tripadvisor ratings, photos and reviews (see below) |
| `TRIPADVISOR_DAILY_LIMIT` | Most Tripadvisor "billable entities" Meet uses per day (default 150) |
| `TRANSIT_DAILY_LIMIT` | Most public-transport searches per day (default 600) |
| `GOOGLE_MAPS_API_KEY` | Optional. Google's map and directions (see below) |
| `GOOGLE_DAILY_ROUTES`, `GOOGLE_DAILY_ELEMENTS`, `GOOGLE_DAILY_TILES` | Most Google route requests, travel-time checks and map tiles per day (defaults 320, 320 and 3,200: inside Google's free monthly allowance) |
| `GOOGLE_MAPS_BROWSER_KEY` | Optional. Google's place card (photos, rating, reviews, hours) on a place's page, drawn by Google in the browser (see below). A separate key, restricted to your site |
| `GOOGLE_DAILY_PLACES`, `GOOGLE_DAILY_PHOTOS` | Most Google place pages (rating and reviews) and place photos per day (defaults 32 and 32: inside Google's free 1,000 a month each) |
| `GOOGLE_DAILY_THUMBS` | Most list photos per day for the phone app (default 100), each a Place Details Essentials request (10,000 a month free) and a place photo (1,000 a month free); on the website the page asks Google itself, with the browser key |
| `GOOGLE_TRAFFIC` | `1` for driving times with live traffic (a pricier Google tier) |
| `GOOGLE_MAP_REGION` | Two-letter country code for Google's map (borders and names as seen there; default `US`) |
| `RATE_LIMIT` | Most requests one visitor may make in ten minutes (default 600; a search is 20 to 40). Everyone together may make eight times that |
| `ROUTING_GAP_MS` | Time between the server's requests to the free routing service, in milliseconds (default 1100: its usage policy allows one request a second). Only lower it if you point the app at a routing server of your own |
| `TRUST_PROXY` | `1` if the server sits behind a proxy other than Render's, so visitors are told apart by the address the proxy reports (`X-Forwarded-For`) instead of all counting as the proxy. On Render this is automatic |
| `PORT`, `DATA_FILE` | Port, and where the server keeps its place-matching file |

### Put it online (for your phone)

Your phone's location button needs an `https://` address, so host it. The repo includes a `render.yaml`, so on [Render](https://render.com) it takes a few clicks:

1. Sign up at render.com with your GitHub account and allow it to see this repository.
2. In the Render dashboard choose **New → Blueprint**, then pick this repository.
3. When asked for **MEET_CONTACT**, enter your email or website. Leave **TRIPADVISOR_API_KEY** empty unless you have one. Click **Apply**.
4. After a few minutes Render shows an address like `https://meet-xxxx.onrender.com`. Open it on your phone.

The free plan pauses when idle (the first visit then takes about a minute) and doesn't keep files between restarts. That's fine: everyone's data lives on their own device, and the server only loses its place-matching file, which it rebuilds as people search.

Any host that runs Node or Docker works too (Railway, Fly.io…). A `Dockerfile` is included:

```bash
docker build -t meet . && docker run -p 3000:3000 -e MEET_CONTACT="you@example.com" -v meet-data:/app/data meet
```

### The phone apps

The same app, in a native shell: `docs/APP_STORE.md` (iPhone) and `docs/PLAY_STORE.md` (Android) say how each
is built and published. GitHub builds both.

### Ratings, photos and reviews (Tripadvisor, optional)

Without a key, places show their opening status, address and details from OpenStreetMap, plus free photos from Wikimedia Commons for places that OpenStreetMap links to Wikidata or Commons (mostly museums, parks and landmarks). Restaurants rarely have those, so they show a coloured category picture instead.

With a Tripadvisor key, lists show each place's **photo and rating**, and the place page adds **up to 12 photos, recent reviews, a rating breakdown, ranking, price level and contact details**.

Tripadvisor's API is now called **Terra** ([docs](https://docs.terra.tripadvisor.com)); the older Content API is deprecated. Things to know before you sign up:

- **It is pay-per-use after a one-time free allowance.** Your account gets 1,000 free "billable entities" once (not each month), then about $0.009–$0.015 each. A place in a search result counts once; a photos or reviews request counts once per place. In Meet, a list of 10 restaurants costs roughly 10–30 the first time (finding them on Tripadvisor) plus 10 for their photos; opening a place costs 3. So the free allowance covers a few dozen meetups.
- `TRIPADVISOR_DAILY_LIMIT` (default 150 a day, about $2) stops spending; when it's reached, ratings pause until the next day and the app carries on without them.
- **Places must be on your allowlist** before Tripadvisor returns their photos or reviews. Meet adds them for you through the allowlist API (this is free).
- **No caching is allowed** except Tripadvisor's location IDs. Meet remembers which Tripadvisor ID belongs to which OpenStreetMap place (so it doesn't search again) and nothing else.
- Show their branding: Meet credits Tripadvisor under lists and reviews, uses their rating image when the API provides one, and links to the place on Tripadvisor. Check their [brand guidelines](https://docs.terra.tripadvisor.com/docs/display-requirements.md) before going public.

To turn it on: create an account at [terra.tripadvisor.com](https://terra.tripadvisor.com), create an API key, and add it as `TRIPADVISOR_API_KEY` (on Render: your service → **Environment** → **Add Environment Variable**). The key stays on the server; the browser never sees it. The integration was written against Tripadvisor's published API reference and tested with stand-in responses, since no key was available; check a few places after you add yours.

### Google's map and directions (optional)

With a Google key, directions come from Google's **Routes API**: walking, cycling, driving and public transport, with real stops, lines and times. A place's page shows **real photos, its Google rating and reviews**, website, phone and opening hours from Google's **Places API**. The map becomes **Google's map**, styled quietly like the default one in light and dark, because Google's terms only allow its directions on its own map ([Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms), Routes API: "No use with a non-Google map"). Without a key, nothing changes.

How Meet uses it:

- **Directions:** one Google request per person for the routes after a search, and one per person when you open a place.
- **Meeting point:** the grid of spots is still searched over the map's streets in the browser (about 500 travel times per search, which would cost around $2.50 a time with Google). Google then checks the three best spots for everyone, about 12 travel times per search, and the final choice uses Google's times.
- **A place's page:** the place (from OpenStreetMap) is found on Google by name close to its position (free), and its details are fetched once when you open it, then used only if the name and position agree. Up to 6 photos, each credited to whoever took it (tap a photo), and Google's most relevant reviews (up to 5) with their authors. Only Google's ID for each place is stored, as Google's terms allow. Lists keep their free photos, so browsing costs nothing.
- **Map:** map tiles come through the Meet server, which keeps the key. "Google Maps" and Google's map credits for the area in view sit top right. Places, addresses and the search animation's streets still come from OpenStreetMap, credited separately at the bottom.
- **Spending cap:** the daily caps above keep usage inside Google's free monthly allowance by default. When a cap is reached, routes and checks fall back to the free services until the next day. When the map tiles' cap is reached, pages opened after that use the free map and free routes.

**Cost** (Google's pricing as of November 2026; check [their pricing page](https://developers.google.com/maps/billing-and-pricing/pricing)): each month, 10,000 route requests, 10,000 travel-time checks, 100,000 map tiles, 1,000 place pages and 1,000 place photos are free. After that, routes and checks cost $5 per 1,000 ($10 per 1,000 with `GOOGLE_TRAFFIC=1`, which has only 5,000 free a month), place pages $25 per 1,000, photos $7 per 1,000, and tiles are billed per 1,000. A search with 4 people uses about 4 route requests and 12 checks; a map view uses roughly 20–40 tiles; opening a place uses 1 place page and up to 6 photos. Photos are the first thing to run out: the default of 32 a day covers about 5 places a day with all their photos (after that, places show their rating and reviews with free photos where there are any).

To turn it on:

1. Go to the [Google Cloud console](https://console.cloud.google.com), create a project and add a billing account (Google needs one even for free use).
2. Enable **Routes API**, **Map Tiles API** and **Places API (New)** for the project.
3. Under **APIs & Services → Credentials**, create an API key. Restrict it to those three APIs. The key stays on the Meet server, so there are no website restrictions to set.
4. Add it as `GOOGLE_MAPS_API_KEY` on Render (your service → **Environment**), and redeploy.
5. Optionally, set daily quotas and a budget alert in the Cloud console as a second safety net.

The integration was written against Google's published API reference and tested with stand-in responses, since no key was available; check a few routes after you add yours.

### Google's place card (Places UI Kit, optional)

The cheapest way to show a place's **real photos, rating and reviews**: Google's own place card ([Places UI Kit](https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview)), drawn by Google in the place's page. It works beside any map, so it needs neither of the other Google features, and when it's set up it takes over from the Places API photos and reviews above.

- **Cost:** each card is one "Places UI Kit Query": 10,000 a month free, then $1 per 1,000 (photos and reviews included). Finding the place on Google is free (a search for its ID only).
- **How it finds the place:** by name within about 200 m of where OpenStreetMap has it. Once the card has loaded, Meet checks Google's place has a similar name and is within 250 m; if not, the card is dropped and the free photos are shown instead.
- The card is made once per place and kept while you look at it, so it loads (and is billed) once, not each time the page updates.
- The look is Google's (it follows light and dark mode); its "Google Maps" credit is part of the card.
- **Photos in lists** come with the same key, on Google's map: each place in a list (Restaurants, Fast food, All food…) gets its first Google photo beside it, and, when OpenStreetMap doesn't say what food it serves, Google's kinds of place for the line under its name ("Korean · BBQ"). Only places scrolled into view ask, once a visit each. Finding the place and its photos is free; checking its position and kinds is a Place Details Essentials request (10,000 a month free, then $5 per 1,000); each photo shown is a Place Details Photos request (**1,000 a month free, then $7 per 1,000**). A list shows about 6–10 places before scrolling.

To turn it on:

1. In the [Google Cloud console](https://console.cloud.google.com) (the same project is fine), enable **Maps JavaScript API**, **Places API (New)** and **[Places UI Kit](https://console.cloud.google.com/apis/library/placewidgets.googleapis.com)**. The last one is separate from the other two: without it the card fails with "The API is not activated on your project".
2. Under **APIs & Services → Credentials**, create **another** API key. This one is seen by browsers, so restrict it: under **Application restrictions** choose **Websites** and add your site, for example `https://meet-xxxx.onrender.com/*`; under **API restrictions** choose **Maps JavaScript API**, **Places API (New)** and **Places UI Kit**.
3. Add it as `GOOGLE_MAPS_BROWSER_KEY` on Render and redeploy.
4. Optionally, set a budget alert in the Cloud console (the app has no daily cap for the card, since Google bills it in the browser).

If the card doesn't show: open the place's page with the browser's console open (Google's card says why there), and look in Render's log for a line starting `Google place details:` (Google's reason when the server's own lookup, used when the card can't load, is refused). The app stops trying Google's card for the rest of a visit after it fails twice, so test in a newly opened tab.

### Real-world data and the rules that come with it

Everything else comes from free, open services. Each asks for light, fair use:

| What | Service | Notes |
| --- | --- | --- |
| Map | [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data), drawn with MapLibre | Free, no key, no limits; attribution required (shown on the map). Devices without WebGL get standard [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/). The search animation reads its streets from up to 9 of the same vector tiles (zoom 13 for a small group, coarser for a big one), often already in the browser's cache |
| Address search | Photon (komoot), Nominatim fallback | Called from the browser |
| Places | Overpass API (OpenStreetMap), with Photon racing it | Called from the browser. If Overpass hasn't answered within about 2 seconds, Photon is asked too and whichever is ready first is used (Photon groups by type, e.g. Restaurants or Cafés, rather than by cuisine) |
| Photos (free) | Wikidata and Wikimedia Commons | Called from the browser; each photo's author and licence is shown in the photo viewer |
| Walk / bike / drive routes (and travel times when the map's streets can't be loaded) | [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html) | Its usage policy allows **one request a second** from each address on the internet; in practice it holds back repeated requests from one address for about ten seconds each, and refuses more. So Meet asks it as little as possible: the travel times for finding the meeting point and for lists of places are worked out in the browser over the map's streets (`localroute.js`), and the service is asked only for each person's route. Each visitor's browser asks it directly, a little over a second apart; the Meet server is the second way (asked at once if the service refuses the browser, and as well if it is slow), keeps answers for a day, and sends its own requests one at a time, a second apart |
| Public transport | [Transitous](https://transitous.org/api/) (MOTIS 2) | Relayed and cached by the Meet server, never sent twice |

**Transitous has conditions you need to meet:** the app must be **open source** (published under an open-source licence), **non-commercial**, light on their servers (the server caps public-transport searches at `TRANSIT_DAILY_LIMIT`, default 600 a day, below their ~720/day guideline), it must identify itself with a way to contact you (set `MEET_CONTACT` to a website or email address; it goes in the `User-Agent`), and it must credit them visibly (the app links to their data sources on the map and under each set of directions). Consider [donating](https://transitous.org/donate/) if you use it a lot. Each search uses, for each person on public transport, one request for their times to every stop around and up to three journey requests to check the best spots (the journey to the chosen spot is then reused for their route).

Public transport, and everything when Google is switched on, goes through the Meet server (`/api/directions`, `/api/transit/reach`), which trims and simplifies the responses for phones, keeps them for a while and limits how much each visitor can ask. Walking, cycling and driving go to the routing service from the browser first, as described above, and through the server (`/api/directions`, `/api/traveltimes`) second. If there's no server at all, the browser calls the services directly. The server sends its files and answers compressed (the map library is about 1 MB raw, 260 KB compressed).

## Test version (no server, no internet)

`node scripts/build-test.mjs` builds `dist/meet-test.html`, a single page (about 2.5 MB) that runs the same app code on **central Sydney** built into the page: Pyrmont and Glebe to Bondi, North Sydney and Mosman to Newtown. That's about 150,000 street corners (every road, lane and footpath, so walking routes cross the Harbour Bridge and follow the foreshore), the harbour, bays, parks and beaches, 115 suburbs, about 21,000 house-number addresses and 6,400 real places: restaurants, cafés, pubs, bars, museums, parks and shops. Address search knows the streets, house numbers, suburbs and places. Walking, cycling and driving routes follow real streets (no walking on motorways, no driving on footpaths); there's no public transport. Because these are real businesses, the test version shows **no ratings, photos or reviews** rather than make any up.

The Sydney data comes from OpenStreetMap via [OpenFreeMap](https://openfreemap.org)'s vector tiles (© OpenStreetMap contributors, ODbL; © OpenMapTiles), credited on the map. `node scripts/build-sydney.mjs` rebuilds it (`scripts/sydney/sydney-data.js`): it downloads about 50 tiles once (8 MB, cached in `.cache/`), joins streets cut at tile edges, gives crossings at street level a shared corner (the tiles drop it), keeps the connected street network, and packs everything into compact strings. It needs the dev dependencies (`npm install`).

## Extras

- Leave people out of a search without deleting them. Change their name or address with the pencils beside them, and undo a delete.
- Address suggestions are biased towards your starting point and work with the keyboard.
- **The fairest meeting point**, always: everyone's trip takes about as long. To even things out, the longest trip may grow by up to 30% (or 5 minutes) over the shortest it could be. People travelling very differently (one walking, one driving) can't always be evened out; the results show each person's time.
- Travel time and distance for each person in their own mode. The menu sets the default mode for people you add.
- Opening hours read from OpenStreetMap: "Open · Closes 22:00", "Closes soon", "Closed · Opens Tue 09:00", and a weekly table.
- How far to look for places: a slider from 100 m to 1 km (800 m to start, 1 km when little is nearby), drawn as a circle around the meeting point that follows the slider. Closer in needs no new search; further out shows a spinner while the places load.
- A place's page is one page (directions, details, what else is known); **Open in Maps** offers Apple Maps, Google Maps, Waze or OpenStreetMap (and other apps on Android), the one used last at the top.
- Replay search, and Skip the animation.
- Past meetups, light/dark/auto themes (the map follows), animation speed, and an installable web-app manifest.
- If the map's streets can't be loaded and the routing service can't be reached either, Meet picks the spot from distances and says it's an estimate. A route the routing service is slow to send is drawn along the map's streets instead.

## How it works

| File | What it does |
| --- | --- |
| `server.js` | Static hosting (compressed; the app's own files are checked on every visit, so a new version is used at once) and relays for directions, ratings and Google's map tiles, so keys stay on the server. Every request gets an answer, whatever it is: nothing a visitor sends can take the server down. No accounts |
| `lib/tripadvisor.js` | Tripadvisor Terra client: matches places by name and distance, keeps the allowlist up to date, batches rating lookups, and enforces the daily limit |
| `public/js/placeskit.js` | Google's place card (Places UI Kit): loads Google's library, finds the place's ID for free and checks the loaded place is the same one |
| `lib/google.js` | Google client (optional): Routes API directions and travel-time checks turned into the app's route format, Map Tiles API sessions and tiles in quiet light and dark styles, Places API photos, ratings and reviews for a place page, and the daily caps |
| `public/js/api.js` | Everything the app saves (starting point, people, history, settings), kept on the device in the browser's storage |
| `public/js/meetpoint.js` | Finds the meeting point: for groups with public transport riders, among the stops everyone reaches (real times to every stop, then the best three checked against real journeys); otherwise from travel-time tables over an 8 × 8 grid and finer grids around the best spot (three rounds at most). The tables come from `localroute.js`, or from the routing service when the map's streets can't be loaded. Spots are kept on walkable streets |
| `public/js/anchor.js` | Moves the meeting point to somewhere a group can meet: the liveliest café, park, museum or shops close by |
| `public/js/localroute.js` | Walking, cycling and driving times and routes over the map's streets, in the browser: shortest paths with speeds per kind of street, a few seconds per junction when driving, fitted to the routing service's times on Sydney's streets (on the median trip within 6% walking, 11% cycling, 7% driving) |
| `public/js/flood.js` | The search animation: floods over the streets (shortest paths timed at each person's speed) converging on the meeting point, then the routes and travellers, on three canvases in their own map pane |
| `public/js/roads.js`, `mvt.js` | The streets for the animation: picks the vector tiles covering the view, reads their lines, cuts them to each tile and joins them up again where streets cross (tiles drop those corners) |
| `public/js/pois.js` | Places near the meeting point from Overpass, raced against Photon, grouped into tabs and listings |
| `public/js/rated.js` | Ratings, photos and reviews: Tripadvisor through the server, free photos from Wikimedia |
| `public/js/hours.js` | Reads OpenStreetMap opening hours: open now, closing soon, next opening, weekly table |
| `public/js/match.js` | Decides whether two listings are the same place (similar names, close together) |
| `public/js/directions.js` | Real directions: request URLs and response normalisers for FOSSGIS OSRM (routes with alternatives, travel-time tables) and Transitous (itineraries with lines, colours, times and walking legs), and the browser client |
| `public/js/share.js` | Share text, messaging links, map links and the `.ics` invite |
| `public/js/graph.js` | A compact street graph and shortest paths, for the floods and the test version's routes |
| `public/js/demo.js` | The test version's stand-ins: central Sydney's streets (routes by way of travelling, and the floods), address search, places and the drawn map |
| `scripts/build-sydney.mjs` | Builds the Sydney data for the test version from OpenFreeMap vector tiles |

Map © OpenFreeMap, © OpenMapTiles, data © OpenStreetMap contributors. Routing by FOSSGIS OSRM. Public transport by Transitous and [its data sources](https://transitous.org/sources/). Ratings, photos and reviews (when enabled) by Tripadvisor.

## Licence

MIT, see [LICENSE](LICENSE).

## Tests

```bash
npm test                                   # unit tests: meeting point, places, opening hours, matching, photos, directions, saved data, address lookups, the server (odd and hostile requests included), older browsers
NODE_PATH=$(npm root -g) npm run test:e2e  # full browser walkthrough (Playwright; map services mocked)
NODE_PATH=$(npm root -g) npm run test:build  # builds the test version and checks it starts and finds a place
```
