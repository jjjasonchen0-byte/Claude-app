# Putting Meet on the App Store

The iPhone app is this repository's web app inside a native shell (Capacitor). Its
project is in `ios/`, and GitHub builds it on its own Macs (`.github/workflows/ios.yml`),
so no Mac is needed. In the app, the pages come from inside the app and the Meet
server is the website (https://meet-hhdt.onrender.com).

Bundle ID: `app.meetfair.meet` (if Apple says it's taken, pick another and change it in
`capacitor.config.json` and `ios/App/App.xcodeproj/project.pbxproj`).

## 1. Join the Apple Developer Program (once)

1. Go to https://developer.apple.com/programs/enroll/ and sign in with your Apple ID
   (two-factor authentication must be on).
2. Enrol as an **Individual**. It costs $99 a year. Apple checks your identity; approval
   can take up to 48 hours.

## 2. Register the app's ID

1. https://developer.apple.com/account → **Certificates, IDs & Profiles** → **Identifiers** → **+**.
2. **App IDs** → **App** → Continue.
3. Description: `Meet`. Bundle ID: **Explicit**, `app.meetfair.meet`. No capabilities needed.
   Continue → Register.

## 3. Create the app in App Store Connect

1. https://appstoreconnect.apple.com → **Apps** → **+** → **New App**.
2. Platform **iOS**; Name `Meet: Fair Meeting Spot` (names must be unique on the store;
   see the alternatives below); Primary language English (U.S.); Bundle ID
   `app.meetfair.meet`; SKU `meet-ios`; User access **Full Access**. Create.

## 4. Make a key so GitHub can send builds

1. App Store Connect → **Users and Access** → **Integrations** → **App Store Connect API**
   → **Team Keys** (the first time, request access and accept).
2. **Generate API Key**: name `GitHub`, access **Admin** (needed for Apple's cloud signing).
3. **Download** the `.p8` file (Apple lets you download it only once; keep it safe).
   Note the **Key ID** (in the list) and the **Issuer ID** (above the list).
4. Your **Team ID**: https://developer.apple.com/account → Membership details.

## 5. Give GitHub the key (never paste it in a chat)

GitHub → this repository → **Settings** → **Secrets and variables** → **Actions** →
**New repository secret**, four times:

| Name | Value |
| --- | --- |
| `APPLE_TEAM_ID` | your Team ID |
| `ASC_KEY_ID` | the key's Key ID |
| `ASC_ISSUER_ID` | the Issuer ID |
| `ASC_KEY` | the whole text of the `.p8` file (open it in a text editor, copy everything, including the BEGIN and END lines) |

## 6. Build and send it to TestFlight

GitHub → **Actions** → **iPhone app** → **Run workflow** (leave "Send to TestFlight"
ticked) → Run. It takes about 10–15 minutes. Apple then processes the build (5–30 minutes)
and emails you.

## 7. Try it on your iPhone

1. App Store Connect → your app → **TestFlight**. Add yourself under **Internal Testing**
   (create a group, add your Apple ID). If asked about encryption: the app uses only
   standard HTTPS (it's already declared in the app, so this usually doesn't come up).
2. Install **TestFlight** from the App Store on your iPhone and open the invite.

## 8. The store listing

In App Store Connect → your app → the **1.0** version:

- **Screenshots**: drag the five from `docs/app-store/screenshots/` into the 6.9-inch iPhone box (1290 × 2796), in order.
  If the page asks for the 6.1-/6.3-inch box instead, use the same five from `docs/app-store/screenshots-6.3/` (1179 × 2556).
- **Header and Search Results** (optional, the first tab of Product Page Information): under **Header**, `docs/app-store/creative/header.jpg`
  (3840 × 1646); under **Search Results**, `docs/app-store/creative/search-results.jpg` (3840 × 2560). Made with
  `node docs/app-store/compose-creative.cjs` (made-up streets, so there's no map to credit: Apple allows no copyright notices on these).
- **Promotional text**, **Description**, **Keywords**, **Support URL**: below.
- **Build**: pick the build from TestFlight.
- **App Review Information**: no sign-in needed; paste the review notes below. Add your
  phone number and email (Apple only).
- **Copyright**: `2026 ` followed by your name.

Then in the sidebar:

- **App Information**: Category **Navigation** (secondary: **Travel**); Content rights:
  the app shows third-party content (maps, places, photos) with credit; Age rating: answer
  **None/No** to everything (4+).
- **Pricing and Availability**: Free, all countries (or the ones you choose).
- **App Privacy**: Privacy Policy URL `https://meet-hhdt.onrender.com/privacy`. Data
  collection: **Yes**, only **Location → Precise Location**, used for **App Functionality**,
  **not linked** to the user, **not used for tracking**. (Addresses and places are sent to
  map and routing services to answer each request; Meet's server keeps recent answers
  for up to a day, without names.)

Then **Add for Review** → **Submit**. Review usually takes a day or two.

### Before you submit: a contact on the Help page

Apple wants a way to reach you from the Support URL. In Render → the `meet` service →
**Environment**, set `MEET_CONTACT` to an email address or website you're happy to show
publicly. The Help and Privacy pages then show it.

### Before you submit: keep the server awake

The website runs on Render's free plan, which falls asleep after 15 minutes without
visitors and takes up to a minute to wake. The app's screens open at once, but the first
search for routes would wait that long, which a reviewer may take for a broken app.
Move the Render service to a paid instance (Starter) before submitting.

## Listing text

**Name** (30 max): `Meet: Fair Meeting Spot`
(if taken: `Meet – Meet in the Middle`, `Meet: Halfway Finder`)

**Subtitle** (30 max): `Find a place fair for everyone`

**Promotional text** (170 max):
Add where everyone's starting from, and Meet finds the spot where travel times are closest, then the best cafés, restaurants and bars around it.

**Description**:
Meeting up shouldn't mean one friend crosses the whole city while another walks round the corner.

Add where everyone is starting from and how they're travelling, by public transport, on foot, by bike or by car, and Meet finds the spot that's fair for everyone. Watch the streets flood out from each address and meet in the middle.

• Fair for everyone: Meet balances real travel times, not straight lines on a map.
• Everyone their own way: one friend on the subway, one cycling, one driving.
• Places worth going: cafés, restaurants, bars, parks and more around the meeting point, with photos, ratings and opening hours.
• Send it in one tap: share the place with your group chat, add it to your calendar, or open it in your maps app.
• Keep your regulars: save the addresses you use often and add them in a tap.
• Private by design: no accounts, no ads, no tracking. Your addresses stay on your phone.

**Keywords** (100 max):
`meet,middle,halfway,midpoint,meeting,friends,group,plan,hangout,cafe,bar,restaurant,transit,commute`

**Support URL**: `https://meet-hhdt.onrender.com/support`

**Marketing URL** (optional): `https://meet-hhdt.onrender.com`

**Review notes**:
No account or sign-in is needed. To try it: on the first screen type a starting address (for example "350 5th Ave, New York") or tap the arrow to use your location (optional). Then add two people, for example "Brooklyn Museum" and "Hoboken Terminal", and tap "Let's meet". Meet shows the fairest meeting spot and places around it; open one and tap "Send invite" to share it, add it to the calendar, or open it in Maps.

## Updating the app later

Changes to the website's pages reach the app only with a new build: raise the version
(`MARKETING_VERSION` in `ios/App/App.xcodeproj/project.pbxproj`, 1.0 → 1.1), run the
workflow again (each run gets a new build number), then in App Store Connect add the new
version with that build and submit it. Server changes (directions, maps) reach the app
at once, as they do the website.
