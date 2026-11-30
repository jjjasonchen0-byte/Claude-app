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

## 4. Storyboard (film beats; 1 bar = 4 beats = 59 frames)

| Beats | Time | Picture | Words | Sound |
|---|---|---|---|---|
| 0–3 | 0.0–2.0 | Black. Four dots pop in, one per beat, in the four corners of a big cross: You, Jake, Emily, Ryan (names under them). A knot appears at the centre; four ropes shoot out to it and snap taut on beat 3. | "Where are we meeting?" (beat 1) | pops on the beats, a rope's twang |
| 4–15 | 2.0–7.9 | The tug of war: on each clap (beats 2 and 4) someone yanks: the knot lurches towards them, their rope tightens, the others stretch; the camera leans with it. Escalates with the build: faster, bigger. | "Everyone pulls their way." (beat 6) then, as Jake wins a pull: "Jake's place?" … Ryan: "Hoboken!" (small, beside them) | rope creaks, whooshes on the yanks |
| 16–19 | 7.9–9.8 | Build peak: all four pull at once, the ropes quiver, the knot shakes on the spot. | "Someone always gets the long trip." | riser |
| 20–23 | 9.8–11.8 | The gap: everything stops. The ropes go slack. A blue glow: the knot glides to the point where every pull is equal; the night map fades up under them; the dots are on their real addresses. | "Not anymore." (beat 21) | the music drops out; a soft swell |
| **24** | **11.8** | **DROP.** The ropes flash and become the floods: the app's race bursts out from all four at once. The camera crashes in (the one big slam). | | impact, deep whoosh |
| 24–39 | 11.8–19.7 | The race, full-bleed, real footage: the camera rides Jake's orange flood down Manhattan's grid, swings across to Emily's green crossing into Brooklyn, pulls back as all four close in. Where they meet: slow motion for a beat, the blue meeting point lands. | "It races everyone's real routes." (beat 26) "Train, bike, on foot." (beat 30) | whooshes on the follows; a shimmer at the meeting |
| 40–47 | 19.7–23.6 | The fair spot: the four times pop beside their routes on the beats (29 · 30 · 31 · 34 min), and the place's name. | "Fair for everyone." (beat 44) | four ticks on the beats, a soft hit |
| 48–55 | 23.6–27.5 | Pull back, and back: the city shrinks into a phone screen in the dark: it was the app all along. The phone turns to us; its result sheet rises; a finger taps Send invite; the invite opens with tonight's time. | "Then send it to the group." (beat 50) | air whoosh on the pull-back; a tap |
| 56–63 | 27.5–31.5 | The invite lifts off the screen, folds into a paper plane and flies out; the camera follows it across the dark to the four dots, which light up one by one: "In!" "omw" "Yes!!" "See you there". | | paper fold, flutter-whoosh, four soft pops |
| 64–75 | 31.5–37.4 | The four dots swing together into one: the blue dot of the "meet•" wordmark (a soft impact). "Meet in the middle." Then "Coming to an App Store near you", "Play Store as well!". Hold. | | impact, sparkle, fade out |

Total: 76 beats + a 1 s hold ≈ 1150 frames (38.3 s).
