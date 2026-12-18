# Meet advert 2: "Everyone's way there"

Mode: **autonomous free creation** (as for advert 1: the agent directs it). Format: **vertical 9:16,
1080×1920 @ 30 fps, 39.3 s**. Composition `MeetAd2` (src/ad2/), footage in `public/captures2/`.

## 0. Brief

- **Ask.** Another video advert for Meet, with a different message from the first, showing different
  parts of the app.
- **Advert 1** (SPEC.md) said *"Meet in the middle: the fairest place for everyone"*. It showed the group
  chat, adding a friend from the map, switching a travel mode, the route race, the meeting point, the
  Food/Drinks/Fun tabs, place screens gliding past, and the invite landing in the chat. Its look was a dark
  launch-film stage.
- **Advert 2's message.** *Everyone's way there.* Four friends travel four ways: one walks, one bikes, one
  takes the subway, one drives. Meet plans the meet-up around each person's own way at the time they
  leave, then gives each of them their own route there.
- **Features shown (none of them shown in advert 1):**
  1. A leaving time for Saturday ("Leaving: Now | Dec 26, 10:30 AM"; the sliding highlight).
  2. Each person's travel time worked out for their own mode at that time.
  3. Narrowing the places: the Drinks tab's **Cafés** group, sorted **Fairest**.
  4. A place's page with Google's card: name, ★ rating and review count, kind and price, photos.
  5. **Get directions**: each person's route on the map, one at a time, with their own line on the map.
  6. Public transport in detail: Ben's N train (line badge, stops, where to get off, times).
- **Carried over from the user's notes on advert 1:** an ultra-realistic phone (the photographed
  titanium iPhone frame, a real hand); a real use in America (New York); soft, unobtrusive sound effects;
  no web address anywhere; no generated live-action clip; no phone maker's branding on anything we
  draw; real footage of the live site, Google Maps attribution included.
- **Data.** Fictional people at public places, filmed on the live site's real map, routing and places:
  You (Washington Square Park, walks), Olivia (Fort Greene Park, bikes), Ben (Ditmars Blvd & 31st St,
  Astoria, subway), Chloe (Exchange Place, Jersey City, drives). Saturday Dec 26, 2026, leaving 10:30 AM
  (the transit feed covers that date; the clock reads 10:15 when filming starts). The venue is a real
  café as the app lists it: **Outro** (Google: "outro nyc", 4.4★, 552 reviews), sixth on the Fairest list.

## 1. Direction

- **Look: a daylight product studio**, the opposite of advert 1's black stage: an off-white sweep
  (#f5f5f7 → #e9e9ee at the edges, lit from above), the phone casting a soft shadow on it, black type,
  Meet blue (#007aff) as the one accent. It is still the same realistic iPhone and hand.
- **Type:** Inter (the app's web font), 800 for headlines (letter-spacing −0.035em), 600 for eyebrows.
  Headlines ≥ 84 px, eyebrows ≥ 44 px.
- **Colour tokens (the app's own):** ink #000 / soft ink rgba(60,60,67,.6); accent #007aff; the four
  people's colours as the app gives them (You #007aff, Olivia #ff9500, Ben #34c759, Chloe #af52de);
  chip fill #1c1c1e (iOS dark grey) with white text; light stage #f5f5f7.
- **Motion:** the camera settles with bezier(0.16,1,0.3,1) (as in advert 1); type arrives by blur-slide.
  Lower energy through the music's breakdown (two layers at most), full density on the drop.
- **Music:** *House Vibez* (Lily J, Mixkit free licence), 122.003 BPM, from 39.395 s into the track (its
  beat 80): the groove first, the breakdown from 7.9 s, a hit at 21.6 s and two thinner beats after it (quieter,
  not silent: −14 to −15 dB RMS against about −13 dB around them), the drop at 23.6 s (it lifts only
  4–5 dB: the energy here comes from the picture, the 2×2 split). Grid checked against the track's percussion: 98.7 % of beats on a transient, mean
  5.0 ms, drift 0.7 ms (assets-src/house-vibez-grid.json). Film beat k is at frame 14.754·k.
- **Sound:** sparse and soft: a light switch for each landing chip, fingertip taps, one riser into the
  drop and one low hit on it, a soft lift and set-down for the card, a tick for each jump cut, a sparkle
  as the ring lands on the end card and a pen sound with the marker stroke. Two masters: with and without the music.

## 2. Feature → shot mapping (each card used once)

| # | Shot | Card | Why |
|---|---|---|---|
| 1 | Hook: "Getting there [by bike / by subway / by car / on foot]" | `pill-chip-slot-cycle-handled` | The message in one sentence; the chip holds each person (their avatar) and their way of travelling, so the sentence changes with each of them. Its light look is this film's look. |
| 2 | The plan: the group and the leaving time | `radial-ripple-phone-chips` | The phone whole at the centre, as "this is it"; chips name the two facts (the four of them · "4 ways"; a clock · "10:30 AM"), short enough to sit beside the phone without touching it. |
| 3 | Let's meet: everyone's time | `rhythm-interrupt-moves` · jump-cut-punch-in | Three hard steps in on Ben's row (Transit, 29 min), each on a beat: his trip by subway is where the film is going. |
| 4 | Cafés, Fairest, Outro | (real footage, one camera move) | The narrowing down is the content; the camera only follows. |
| 5 | Outro's page | `element-body-moves` · contact-shadow-lift | Google's card fills the page; its photo grid lifts off the screen: "see it first". |
| 6 | Everyone's route | `quad-split-parallel-scenes` | Four people, four routes at once, on the drop: the film's peak. |
| 7 | Ben's subway | (real footage, a slow glide down the rail) | The detail: the N train, which way, how many stops, where to get off, the walk. (The app gives the number of stops, not their names, so the words say "Which train. Which stop.") |
| 8 | End card | `logo-shrink-wordmark-lockup` + `marker-underline-title` | The meeting point's blue ring collapses into the dot of "meet•"; the line "Everyone's way there." gets one marker stroke under "way there". |

Cards used in advert 1 are not used again (crash zoom, dutch roll, shared-element morph, lead-word zoom,
segmented thumb, cursor performance, speed ramp, steep tilt glide, paper plane, icon flip bloom).

## 3. Storyboard (film beats k; frame = round(14.754·k))

| Shot | Beats | Frames | Picture | Words | Sound |
|---|---|---|---|---|---|
| 1 Hook | k0–k10 | 0–148 | Light stage. Eyebrow and sentence are already most of the way in on frame 0 (the feed's first picture reads) and settle by frame 8. The line sits at y 830, above where a feed's right-hand buttons start, sized so the widest chip keeps ≥ 64 px each side. The chip cycles O·by bike → B·by subway → C·by car → Y·on foot, each landing on a beat (k4, k6, k8); grey ghost words above and below; the sentence slowly drifts closer. | "Saturday brunch, 10:30." / "Getting there [chip]" | A soft switch on each landing (two samples, taken in turn) |
| 2 Plan | k10–k22 | 148–325 | Four discs breathe behind the phone (at 0.66–0.69×). On screen: Who's meeting (4 people, 4 modes), the list scrolling slowly to Leaving; the finger taps the time box on k16 and the highlight slides from Now to "Dec 26, 2026 at 10:30 AM". Chips pop: left on k12 (the four avatars · "4 ways"), right on k17 (a clock · "10:30 AM"). | the two chips | A tap; a soft pop for each chip |
| 3 Go | k22–k31 | 325–457 | The whole phone: the finger taps Let's meet, the race starts and is skipped, the results come in (each person's time). On k25 and k28 the frame jumps in (×1.6, ×2.4) on one pin on Ben's row (app x 241.5, so the last frame runs from just past the avatars to the card's edge: no time or distance is cut); holds 44/43/45 f. | "Timed for every *way.*" (on a soft white fall-off where it crosses the map) | Two taps; a tick on each jump (two samples) |
| 4 Cafés | k31–k40 | 457–590 | Drinks → Cafés → Fairest → Outro (the first stretch at 1.5×, the sort and the scroll in real time), then the list holds while the finger comes in and presses Outro: the tap lands on the cut (k40), so no loading state is shown; the next shot opens on Outro's page, loaded. The phone low enough for the words above it. | "Pick a *café.*" | Taps (the last on the cut) |
| 5 Outro | k40–k48 | 590–708 | Outro's page, Google's card filling it. On k41 the card's photo grid lifts ~30 px off the screen (×1.08, its shadow growing and fading on the glass), hovers, and is set down on k44 (the music's last hit before the drop). The words leave, the camera eases in, a finger swipes the page up and taps Get directions (k46); it lifts, and the page glides to Getting there (the app answers ~100 ms after the lift: the pressed frame is held 3 frames). The café's web address and phone number on Google's card are out of focus throughout (no web address in the film); the blur follows the page as it scrolls. | "See it *first.*" | Lift, set-down; the swipe; the tap in the silence; a riser into the drop |
| 6 Routes | k48–k56 | 708–826 | Hard cut on the drop to a 2×2 split: You, Olivia, Ben, Chloe, each their own screen, the map zoomed to their own trip; their row is tapped open (5 f apart) and their route stays lit as the others dim. Second round from k52: each quarter pushes in on its map, 4 f apart. A slow drift in (3.5 %) runs through the whole shot. | (none) | A low hit on the drop; the taps; a soft click on each push |
| 7 Ben | k56–k64 | 826–944 | Ben's itinerary close up: from Astoria–Ditmars Blvd, the N towards Coney Island–Stillwell Av, 15 stops, off at 14 St–Union Sq, the walk to Outro; the camera glides slowly down the rail. The words sit on a soft white fall-off at the top, over the app's own text; they leave before it fades. | "Which train.\nWhich *stop.*" | (music) |
| 8 End | k64–k80 | 944–1180 | Light stage. A blue ring (the meeting point's, about ×5 at the first frame) collapses into a dot with a small overshoot; the dot moves right and "meet" slides in; "Everyone's way there." fades in under it; a blue marker stroke under "way there" (10 f). Hold; the music fades over the last 1.5 s. | "meet•" / "Everyone's way there." | A soft hit as the ring lands (f974), a sparkle 4 f later; a pen sound with the stroke (f1073) |

Big hits on the whole frame: the drop (k48) and the ring landing (k66). The jump cuts move only the
picture inside the frame.

## 4. Capture plan (capture/scenes2.mjs → public/captures2/)

Live site, iPhone viewport 390×844 at 3×, the fake clock from Sat Dec 26, 2026 10:15 AM (New York).
Google's place card is kept (its photos come from lh3.googleusercontent.com, allowed in this
environment); the "Apple Maps" handoff buttons are hidden (the brand rule); date fields drawn as an
iPhone shows them. Clips:

- `plan` — the people list scrolling slowly down to Leaving; a tap on the time box; the time set to 10:30 AM.
- `go` — a tap on Let's meet; the results (Skip tapped if the race plays).
- `cafe` — Drinks tab → Cafés → Fairest → Outro → the page with Google's card loaded.
- `place` — Outro's page held; Get directions; the jump to Getting there.
- `ways-0…3` — for each person (the sheet at half height, the map fitted to their own trip): their row
  brought to the top of the sheet, tapped open, the route lit. Filmed in the order 0, 1, 3, 2: Ben's clip
  pulls the sheet up for his itinerary, and it stays up.
- (Ben's itinerary is `ways-2`'s last frames.)

On screen, a finger touches down two frames before the app reacts and lifts on that frame (a tap fires
as it lifts).

## 5. Final review (independent, clean context) and what changed

| Review item | Change |
|---|---|
| A web address and a phone number readable on Google's place card (the brief: no web address) | Both rows out of focus wherever they show, the blur following the page's measured scroll |
| The ×2.6 jump cut off the times and distances | ×2.4 on one pin (the card's rule: all three steps on the same origin), moved so the last frame holds the whole time column |
| A camera lurch before the tap, the words hitting the status bar | The words leave first; the camera holds, then eases in over 21 f |
| Loading placeholders at the end of the café shot; the same screen across the cut at another size and clock | The café shot ends on the press of Outro; the tap lands on the cut and the place shot opens loaded (clock 10:16 in both) |
| The page scrolling under a finger still on the glass | The finger lifts on the tap; the app's answer comes 3 frames later |
| Ben's words over the app's text as the fall-off faded | The words leave first |
| The hook's line too wide for a feed (13 px margins, under the right-hand buttons) | Smaller chip, 84 px headline, ≥ 64 px margins, raised to y 830 |
| A sliver of the photos' edges under the lifted grid | The card's white under it 2 px larger all round |
| Busy map behind "Timed for every way." | A soft white fall-off behind it |
| Still stretches in the 2×2 | A slow drift through the shot |
| The faintest effects (hook switches, café taps, lift and swipe whooshes, push clicks, pen) | About 3 dB up: still soft, now heard over the music |
| The marker over the "y" descender; the time chip close to the phone | The stroke 8 px lower; 40 px between chips and phone |

Measured on the render: cuts within ±0.7 f of the music's transients (122.003 BPM fit: 79 of 80 beats on
a transient, mean +5 ms, no drift); the output's audio offset +0.11 f (175 samples, music and effects
agree; no compensation needed); −14.0 LUFS, true peak −1.4 dBTP with music; the two masters' pictures
identical.

Deliberately not done: an ending that gathers every feature on screen at once (a "group photo"). This
film ends on the brand line, as its message is one sentence ("Everyone's way there.").

Not changed (the app's own wording): the app calls any SUBWAY leg "Underground" (public/js/directions.js,
`VEHICLE`), so Ben's itinerary in New York reads "N Underground towards Coney Island–Stillwell Av". The
film shows the real app; changing the word means changing the app (and recapturing `ways-2`).
