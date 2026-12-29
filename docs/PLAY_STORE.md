# Putting Meet on Google Play

The Android app is this repository's web app inside a native shell (Capacitor), like the iPhone
app. Its project is in `android/`, and GitHub builds it (`.github/workflows/android.yml`), so
nothing needs installing on your computer. In the app, the pages come from inside the app and the
Meet server is the website (https://meet-hhdt.onrender.com).

App ID (Google calls it the package name): `app.meetfair.meet`. It can't be changed after the
first upload.

It runs on Android 7 and later, and targets Android 16 (API level 36), as Google Play asks of new apps.

## 1. Open a Play Console account (once)

1. https://play.google.com/console/signup → **An individual** ("Yourself").
2. It costs US$25, once. Google checks your identity.
3. A new personal account also has to show that it can use a **real Android phone** before it can
   release anything: Play Console's **Home** shows a QR code, which opens Google's Play Console app
   on the phone, where you sign in with the account. It takes a few minutes, so a borrowed phone
   will do (sign out of it afterwards).

## 2. Give GitHub the upload key (once; never paste it in a chat)

Google Play knows an update is really yours by the key the file is signed with. The key is one
small text file, `meet-upload-key.pem`. Keep a copy somewhere safe, such as a password manager.
(If it's ever lost, Play Console can replace it: **App integrity** → **App signing** → **Request
upload key reset**.)

GitHub → this repository → **Settings** → **Secrets and variables** → **Actions** →
**New repository secret**: name `ANDROID_UPLOAD_KEY`, value the whole text of that file,
including the BEGIN and END lines.

To make a new one, on any computer with OpenSSL:

```
openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -nodes -subj "/CN=Meet upload" -keyout key.pem -out cert.pem
cat key.pem cert.pem > meet-upload-key.pem
```

## 3. Build the file to upload

GitHub → **Actions** → **Android app** → **Run workflow** → Run. When it's done, open the run and
download **Meet for Google Play** at the foot of the page. It's a zip: inside is `meet-….aab`,
the file Google wants.

## 4. Create the app in Play Console

**Home** → **Create app**: name `Meet: Fair Meeting Spot`; default language English (United
States); **App**; **Free**; tick the declarations → **Create app**.

## 5. Try it on a phone first (internal testing)

1. **Test and release** → **Testing** → **Internal testing** → **Create new release**. Let Google
   manage the signing key when asked. Upload the `.aab`. Save → **Next** → publish.
2. **Testers** tab: make an email list with your own Google account on it (up to 100 people), then
   open the **join link** on the Android phone and install Meet from Google Play.

This needs no review, and is the quickest way to see the app on a real phone.

## 6. Fill in the app's set-up

**Dashboard** → **Set up your app**. The answers:

| Page | Answer |
| --- | --- |
| Privacy policy | `https://meet-hhdt.onrender.com/privacy` |
| App access | All functionality is available without special access |
| Ads | No, my app does not contain ads |
| Content rating | Category **All other app types**; **No** to every question (it shares a meeting place you choose, never where you are) → Everyone |
| Target audience | 13–15, 16–17 and 18 and over (the Privacy page says Meet isn't for under-13s) |
| Data safety | below |
| Advertising ID | No |
| Government, financial and health features | None |
| Store settings | Category **Maps & Navigation**; a contact email you're happy to show publicly |

**Data safety**:

1. Does your app collect or share any of the required user data types? **Yes**.
2. Is all of it encrypted in transit? **Yes**.
3. Accounts: **My app does not allow users to create an account**.
4. A way to ask for data to be deleted: **No, but user data is automatically deleted within 90 days**
   (Meet's server keeps recent answers for up to a day).
5. Data types: **Location → Approximate location**, **Location → Precise location** and
   **Personal info → Address**. For each:
   - **Collected**, not shared. (Addresses and map positions do go to the map, search and route
     services, because someone asked for that search. Google doesn't count that as sharing.)
   - Processed ephemerally? **No**. (Up to a day is longer than Google's meaning of the word.)
   - Required or optional: both locations **optional** (the arrow; an address can be typed
     instead), Address **required**.
   - Purpose: **App functionality** only.

## 7. The store listing

**Grow users** → **Store presence** → **Main store listing**. The text is below. The pictures are in `docs/play-store/`:

- **App icon**: `icon-512.png`
- **Feature graphic**: `feature-1024x500.png`
- **Phone screenshots**: everything in `screenshots/`, in order

(To make them again: `node docs/play-store/capture.mjs && node docs/play-store/compose.mjs`. They're the
real app and a real search, with made-up people; chains are left out of the places.)

## 8. The closed test (new personal accounts)

Google lets a new personal account release an app only after **12 or more people have been in a
closed test for 14 days in a row**.

1. **Test and release** → **Testing** → **Closed testing** → **Create track** (or the "Alpha"
   one) → choose countries → **Testers**: an email list with at least 12 Google accounts. Ask a
   few more than 12, in case someone leaves.
2. **Create new release** → **Add from library** → the build you tried → send it for review.
3. Once it's approved, send everyone the join link. Each of them has to open it, tap **Become a
   tester**, install Meet, and stay in for the 14 days.
4. Ask them to really use it, and note what they say: the next form asks.

## 9. Apply for production

After the 14 days: **Dashboard** → **Apply for production**. It asks about the test, the app and
whether it's ready. Google usually answers within 7 days. Then **Production** → **Create new
release** → add the build from the library → choose countries → send for review.

### Before the closed test: keep the server awake

The website runs on Render's free plan, which falls asleep after 15 minutes without visitors and
takes up to a minute to wake. The app opens at once, but the first search for routes would wait
that long. Move the Render service to a paid instance (Starter) before testers and reviewers try it.

### Before the closed test: a contact on the Help page

In Render → the `meet` service → **Environment**, set `MEET_CONTACT` to an email address or
website you're happy to show publicly, if you haven't already for the App Store.

## Listing text

**App name** (30 max): `Meet: Fair Meeting Spot`

**Short description** (80 max): `Find a meeting place that's fair for everyone, wherever you're each coming from.`

**Full description**:
Meeting up shouldn't mean one friend crosses the whole city while another walks round the corner.

Add where everyone is starting from and how they're travelling, by public transport, on foot, by bike or by car, and Meet finds the spot that's fair for everyone. Watch the streets flood out from each address and meet in the middle.

• Fair for everyone: Meet balances real travel times, not straight lines on a map.
• Everyone their own way: one friend on the train, one cycling, one driving.
• Places worth going: cafés, restaurants, bars, parks and more around the meeting point, with opening hours.
• Send it in one tap: share the place with your group chat, add it to your calendar, or open it in your maps app.
• Keep your regulars: save the addresses you use often and add them in a tap.
• Private by design: no accounts, no ads, no tracking. Your addresses stay on your phone.

**What's new** (first release): `The first version of Meet for Android.`

## Updating the app later

Changes to the website's pages reach the app only with a new build: raise `versionName` in
`android/app/build.gradle` (1.0 → 1.1), run the workflow again (each run gets a new build
number), and add the new `.aab` to a new release in Play Console. Server changes (directions,
maps) reach the app at once, as they do the website.

## Trying the app without a phone

Every change to the Android side is built and used on simulated Android phones by GitHub
(`test/android-phone.mjs`): opening, typing, a real search, Back, sharing, the calendar, location
and dark mode. The pictures and films it takes are at the foot of each run's page for a week.
