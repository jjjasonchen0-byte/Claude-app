# Meet advert 2: "Tug of war" (design spec)

Mode: **autonomous free creation** (the user asked: "be as creative as possible, no sudden cuts").
Format: vertical 9:16, 1080×1920 @ 30fps, about 38 s. One continuous take: no hard cuts; every change of
scene is the camera travelling, or one thing turning into the next on screen.

## 0. Brief

- **Same product, same message as advert 1**, told a new way. Meet finds the place that's fair for
  everyone: it races everyone's real routes across the city and picks the spot where the trips are
  about as long, then sends the plan to the group.
- **Audience.** Friend groups on TikTok / Reels / Shorts; the new account's second post. It must not
  repeat advert 1 (group chat → home screen → app tour on a phone).
- **Ending.** As advert 1 (the user's request): the wordmark, then "Coming to an App Store near you",
  "Play Store as well!".
- **Data.** The same fictional group as advert 1 (You, Jake, Emily, Ryan at public places in New York);
  the map, routes, times and the venue (Handcraft, 367 3rd Avenue) are the live site's real answer,
  filmed again for this film (`capture/race-hd.mjs`).

## 1. The idea

Choosing where to meet is a **tug of war**: everyone pulls the plan towards their own end of town.

Four coloured dots (the four friends, in their app colours) hold four ropes tied to one knot: the plan.
Each yanks it their way, on the music's claps; the knot lurches from corner to corner. Then Meet steps
in: the ropes go slack, the knot glides to the one point where every pull is equal, the map of New York
fades up under it (the dots were standing on their real addresses all along), and on the drop the
ropes turn into the real thing: everyone's streets flooding out across the city (the app's race),
meeting in the middle. The camera flies with the floods, pulls back until the city is a phone screen in
the dark (it was the app all along), the invite leaves the phone as a paper plane, reaches the four
friends, and the four dots finally come together as the one dot of the "meet•" wordmark.

The four dots are the through-line: tug-of-war players → pins on the map → the race's sources → the
invite's four receivers → the logo's dot. Nothing is cut; it is one object's story.

### Requirements → decisions

| Requirement | Decision |
|---|---|
| "As creative as possible" | A physical metaphor (tug of war) that turns into the real product (the race) on the drop; a world-inside-the-phone reveal; the invite as a paper plane; four dots merging into the logo. None of it is in advert 1. |
| No sudden cuts | One take: the camera never cuts. Changes of scene are camera moves (push, pull-back, follow) or a thing transforming on screen (ropes → routes, map → phone screen, invite → plane, dots → logo dot). |
| Honest product | Everything the app does is the live site's real footage: the map, the floods, the meeting point, the times (Jake 29 · You 30 · Ryan 31 · Emily 34 min), the result sheet, the invite. The tug of war is clearly an illustration (dots and ropes on black), not the app. |
| Same family as advert 1 | Black stage with faint app-colour glows, Inter type (white, the key word in Meet blue), the same phone, the "meet•" wordmark, the same end card wording. Dark mode this time: the floods glow on the night map. |
| Phone-first social | Hook in 2 s (four dots, a rope snaps taut, "Where are we meeting?"); captions ≥ 96 px; the product appears by 12 s; under 40 s. |

### Feature checklist (each once, one move each)

1. The group: four people, four places (the dots, then their pins on the real map).
2. **The race** (the hero): everyone's streets flood out over the city at once and meet.
3. The fair spot and everyone's times (29 · 30 · 31 · 34 min).
4. It's a phone app (the reveal).
5. Send the invite (the result sheet → Send invite → the invite with tonight's time).
6. Brand: the wordmark, the line, store lines.

## 2. Visual direction

- **Black stage** (advert 1's `Stage`: charcoal pool of light, faint drifting glows), **the night map**
  (the app's dark map, its floods glowing in the four people's colours: Jake orange, Emily green, Ryan
  purple, You blue).
- **The tug of war is drawn in the app's own language:** the dots are the app's map pins (white ring,
  colour fill, initial), the ropes are 6 px lines in each person's colour with a soft glow (the same
  glow as the floods), the knot is the app's meeting-point dot (blue with a white ring and a halo).
- **Type:** Inter 800, white, -0.035em, the key word in Meet blue (#0a84ff); words arrive by blur-slide
  (advert 1's `Caption`).
- **Camera:** slow and heavy (long settles), one big crash at the drop; the rest is glides and follows.

## 3. Music and timing

House Vibez (Lily J, Mixkit free licence; the skill's library), 122.003 BPM, beat n of the track at
0.066 + n·0.49179 s (fitted on its percussion: claps on beats 2 and 4, hats on the off-beats; the grid
and the kick agree within 10 ms). The film starts on the track's beat 104 (51.21 s): the groove is
fading out, a clap build rises (track beats 106–123), two empty bars, then **the drop on the track's
beat 128 = film beat 24 = 11.80 s (frame 354)**. Film beat b falls on frame `beatF(b) = b · 14.754`.

## 4. Storyboard (as built: film beats, 1 beat = 14.75 frames; 1151 frames = 38.4 s)

| Beats | Time | Picture | Words (top left) | Sound |
|---|---|---|---|---|
| 0–4 | 0.0–2.0 | Black stage. Jake, Ryan, Emily and You pop in one a beat, named; the knot appears; four ropes shoot out to it and crack taut on beat 4. | "Where are we *meeting?*" | pops; a rope swish cracking taut |
| 5–15.5 | 2.4–7.6 | The tug of war on the claps: each yanks the knot their way (shouting their neighbourhood: "Uptown!", "Hoboken!", "Greenpoint!", "Williamsburg!"), quicker as the build rises; the camera leans after the knot. | "Everyone pulls their way." / "Someone always gets the *long trip.*" | a rope creak into each yank, a swish on it |
| 16–20 | 7.9–9.8 | All four at once: the knot shakes, the ropes quiver. | | rope strain building |
| 20–23.4 | 9.8–11.5 | The music stops; so does everything. The ropes go slack, the knot turns Meet blue and glides to the fair point (Handcraft) as the night map comes up under them from the middle out; everyone steps onto their real address. | "Meet finds the *middle.*" | a soft swell |
| **24** | **11.8** | **The drop.** A ring bursts from each pin, the dots give way to the app's pins, the floods start; the camera punches in (motion blur). | | impact, whoosh |
| 24–36 | 11.8–17.7 | The race (real footage, 5×, 60 fps, slowed as it closes in): the map tilts away, the camera flies down Manhattan with Jake's orange flood, swings across the East River to Emily's and yours (motion blur), and lands on the blue meeting point on beat 36. Never off the edge of the screen (a guard zooms in just enough). | "Every route, all at *once.*" / "Until they *meet.*" | air whoosh, whip, a sparkle as the point lands |
| 36–48 | 17.7–23.6 | Quick through the floods drawing back into the routes; everyone's time on the map; four chips pop one a beat (Jake 29, You 30, Ryan 31, Emily 34 min). | "Fair for *everyone.*" | four pops |
| 48–57.6 | 23.6–28.3 | Pull back out of the screen: the city was a phone. The result settles, a finger pulls the sheet up (everyone's times) and taps Send invite on beat 56; the invite opens with Fri, Dec 4, 8:00 PM. | "Send it to the *group.*" | air whoosh, two taps |
| 58–61.6 | 28.5–30.3 | The invite lifts off the screen as a blue card, folds into a paper plane, flies off the phone with a trail; the camera follows. | | paper slide, fold, swoosh, flutter |
| 61.6–65 | 30.3–32 | Over the friends it splits in three, one in each colour: Jake "I'm in!", Emily "omw at 8", Ryan "See you there" light up one a half-beat. | | message pops |
| 65–68 | 32–33.4 | Pull back: the phone shrinks into your blue dot; the four swirl into the middle with comet tails as the camera pushes in. | | suction, swirl |
| 68–78 | 33.4–38.4 | They meet in a flash: one blue dot, which glides into place as the dot of "meet•" as the letters land. "Meet in the *middle.*" (beat 70), "Coming to an App Store near you" (72), "Play Store as well!" (74); held as the music fades. | | impact, sparkle, a pop |
