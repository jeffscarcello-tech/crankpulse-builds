# CrankPulse

Family bike computer web app for iPhone. Single page app served by a Cloudflare Worker from D1, updated automatically from GitHub.

## Recent changes
- Dec 20 2026, cp-20261220a (v0.1), loader c1: base app (sign-in, backup, updates, report a problem, themes).
- Dec 20 2026, cp-20261220b (v0.2), loader c1: ride screen, GPS recording, map, ride history, FIT/GPX/TCX export (step 3 of the brief).
- Dec 20 2026, cp-20261220c (v0.2.1): new logo (chainring, crank arm and pedal).
- Dec 20 2026, cp-20261220d (v0.2.2): logo 2B chosen by Jeff (tyre with tread, spokes, heartbeat line).
- Dec 20 2026, cp-20261220e (v0.3): Bluetooth sensors (heart rate, speed/cadence, power), FTMS smart trainer (ERG, resistance, slope), power and heart-rate fields, workouts and builder, FTP tests, suggested workout (step 4).
- Dec 20 2026, cp-20261220f (v0.4), loader c2: riders on one phone with optional linked accounts, rides saved to the cloud per account, Progress tab with goals, fitness and trophies (step 5).
- Dec 20 2026, cp-20261220g (v0.5), loader c3: Teams tab (invite codes and links, feed with kudos and comments, leaderboards, challenges, segments with crowns), XP and levels (step 6).
- Dec 21 2026, cp-20261221a (v0.6), loader c4: routes (import, draw, round trip), turn-by-turn, ClimbPro, trainer slope from a route, LiveTrack, group ride, shared hazards, crash detection with email alerts (step 7).
- Dec 21 2026, cp-20261221b (v0.6.1), loader c5: routes and reroutes follow roads (openrouteservice), road loops, push alerts on family phones, loud-email tip.
- Dec 21 2026, cp-20261221c (v0.7), loader c6: logo in the top bar, Strava upload (connect, send on save, waiting rides, History status), TrainingPeaks application draft (step 8).
- Dec 21 2026, cp-20261221e (v0.7.2), loader c6: step 9 full test pass (3-rider trophy race, phone change, every screen, every button, tap size and contrast); fixes for a map error, toast blocking taps, night contrast, 44 pt ride buttons.
- Dec 21 2026, cp-20261221f (v0.7.3), loader c6: Help & FAQ page (searchable answers, ? on each tab, buttons to each screen). On test and live.
- Dec 21 2026, cp-20261221g (v0.7.4): easier swipes between ride screens, map follows you (✋ to move it). Test site.
- Dec 21 2026, cp-20261221h (v0.7.5): pop-ups scroll smoothly and have a ✕ that keeps changes. Test site.
- Dec 21 2026, cp-20261221i (v0.8), loader c7: profile with a cartoon look (no photos) and rider details (birth year, gender, weight, experience, heart rates, FTP, bike) for calories, heart-rate load, zones and goals; teammates see the look. Test and live (live together with 0.7.4 and 0.7.5).
- Dec 21 2026, cp-20261221j (v0.9): customise your bike in the look: type, colour, useful extras and fun ones (puppy in the basket, rocket, unicorn horn...). Test and live.
- Dec 21 2026, cp-20261221k (v0.10): spoken updates, battery saver, head home alert (turn round, be home by, sunset), bike care reminders and tyre pressure. Test site.
- Dec 22 2026, cp-20261221l (v0.11), loader c8: keep the group together, riding area for kids, race your best time, weather and wind, toilets/water/playgrounds along the way, easy routes and what the way is like. Test site.
- Dec 22 2026, cp-20261222a (v0.12), loader c9: maps for no signal (OpenFreeMap through MapLibre, saved per route or around you, within OpenFreeMap's limits), Simple map fallback. Live Dec 22.
- Dec 22 2026, cp-20261222b (v0.13), loader c9: bike radar (Garmin Varia and compatible: strip, beep, voice, fields) and gears from speed and cadence. Live Dec 22.
- Dec 29 2026, cp-20261229d (v0.19.4): heart rate drop-outs (reconnects a silent strap, shows lost connection vs no pulse), trainer resistance uses the trainer's own range, Off frees the trainer. Test site.
- Dec 29 2026, cp-20261229c (v0.19.3): sensors connect again after the page is closed and reopened in Bluefy. Test site.
- Dec 29 2026, cp-20261229b (v0.19.2): the Ride tab always offers Add a sensor, and each sensor has options (⋯) to connect or unpair it. Test site.
- Dec 29 2026, cp-20261229a (v0.19.1): sensors pair in Bluefy (full 128-bit Bluetooth names, one Bluetooth job at a time), and a failed pairing shows the browser's reason. Test site.
- Dec 25 2026, cp-20261225a (v0.19): pop-ups fixed when the phone is sideways, long emails wrap, new layout tests.
- Dec 24 2026, cp-20261224b (v0.18, loader c12): sign in with Face ID, Touch ID or a fingerprint (passkeys); emailed codes still work.
- Dec 24 2026, cp-20261224a (v0.17): backs up by itself, e-bikes that share standard Bluetooth signals, LiveTrack message no longer cut off, visitor counting off.
- Dec 23 2026, cp-20261223c (v0.16.2): saved routes are in the backup, and Back up warns before replacing a backup that has routes this phone does not.
- Dec 23 2026, cp-20261223b (v0.16.1): iPhone Home Screen app: the top bar is no longer blurred (needs a new icon) and the tabs are no longer cut off; Settings says how to replace an old icon safely.
- Dec 23 2026, cp-20261223a (v0.16): a welcome card for new people: how to put CrankPulse on the Home Screen, then how to get started.
- Dec 22 2026, cp-20261222f (v0.15.1): swiping between ride screens rebuilt; a thumb resting on the screen no longer blocks it.
- Dec 22 2026, cp-20261222e (v0.15): Settings as a short menu, welcome card, adding a kid keeps you as the rider and asks their birth year, planned route offered at Start, finished workouts cleared, text size, CrankPulse name never cut, app fills the iPhone screen.
- Dec 22 2026, cp-20261222d (v0.14.1), loader c11: check-up fixes: Settings keeps your place, round trips close to the asked length, smoother swipes, alerts in front of the map, less battery on long rides, sync retries, no trophy for a workout stopped early.
- Dec 22 2026, cp-20261222c (v0.14), loader c10: badges and unlocks, year in review with every ride on one map, share pictures, before-ride check and lights reminder, plan a family ride (who is coming, calendar, weather), team routes, training plan rides. Live Dec 22.
- Dec 21 2026: live site at https://crankpulse.shotpulse.app (Worker crankpulse, D1 crankpulse), updater u2 installs test/ and live/.

## How it works
- `source/index.html` is the whole app (inline CSS and JS). `source/sw.js` is the offline service worker (cache `crankpulse-<build>`).
- `node source/build.mjs` writes `dist/app.json` + `dist/build.txt` (needs Playwright for the PNG icons). Copy them to `test/` and push.
- Updates: push to `test/` (or `live/` after Jeff's yes) -> GitHub webhook -> `crankpulse-updater` copies the file into D1 -> `crankpulsetest` (the loader) serves it. Phones see "A new version is ready" and tap Update now. The server decides what the newest build is (`/api/health`), not the service worker.
- Sign-in: `/api/auth/start` (emails a 6-digit code, 10 min, 5 tries) and `/verify` (returns a token, newest 5 phones kept). Mail goes through `RESEND_API_KEY` + `MAIL_FROM` or an `EMAIL` binding. `DEV_CODES=1` (test site only) shows the code on screen when no mail is set up.
- Cloud backup: `/api/me/backup` (PUT/GET, 1.9 MB). Manual install page: `/admin` (password secret, 10 tries per 15 min per address).
- Sensors: `js/gatt.js` reads the standard Bluetooth messages and writes FTMS trainer commands (pure bytes). `js/ble.js` pairs, reconnects and picks the best source per reading; its transport (Web Bluetooth now, a native plugin in the App Store app) is the only radio code. The Web Bluetooth transport turns every service number into its full lowercase 128-bit name, because Bluefy refuses a request that has a number in it (bare error 2, before its device list opens). The fake radio in `tests/browser/rideKit.mjs` is just as strict; keep it so. `js/training.js` has zones, the workout library and player, FTP maths and training load. `js/coach.js` is their screens.
- Riders and sync: `js/riders.js` (riders, Who is riding, link by email code, and the sync of rides and settings per account). `js/goals.js` is the pure goals/plan/trophy logic; `js/progress.js` is the Progress tab.
- Teams: `js/teams.js` is the Teams tab, Make a segment, and the segment check of this phone's rides (per account, only rides synced since the last check). `js/segments.js` is the pure logic: cut a segment from a ride, match a segment in a ride, XP and levels (same sums as the server).
- Routes and navigation: `js/nav.js` is the pure logic (read GPX/TCX/FIT, turns, climbs, follow the route, off course). `js/routes.js` is the Routes screens (stored in IndexedDB `routes`). `js/guide.js` runs a route during a ride (turn and ClimbPro pages, voice, trainer slope indoors).
- LiveTrack and group ride: `js/live.js`. `/api/live` keeps the ride's latest points, messages and team places; the family link `/l/<id>` shows the viewer without sign-in. Queue on the phone, checked every 10 s (60 s after errors).
- Crash detection: `js/safety.js` (detector, countdown, emergency contacts stored on the rider as `ice`). `/api/alert` emails the contacts through Resend.
- Roads: `/api/route` (sign-in needed) calls openrouteservice at api.heigit.org with the secret `ORS_KEY` and returns points, turns with street names and waypoint positions. `nav.road()` turns that into a route; `routes.js` (builder, loops) and `guide.js` (way back when off course) call it, and fall back to straight lines.
- Family alerts: `js/family.js` (rider code, Get alerts with a code, manage). `/api/watch/...` (key, code, list, remove, join, test, leave, check) stores push subscriptions in `watchers`; `/api/alert` pushes to them as well as emailing (Web Push, aes128gcm + VAPID, made with WebCrypto in the Worker; keys `VAPID_PUBLIC`/`VAPID_PRIVATE`). `sw.js` shows the push and opens its link.
- Strava: `js/strava.js` (Settings card, Send to Strava on the Save sheet, History status, waiting rides in localStorage `cp-strava-q`). `/api/strava/...` and `/strava/done` / `/strava/hook` in the loader; tokens only in D1; secrets `STRAVA_ID`, `STRAVA_SECRET`. The service worker leaves `/strava/` to the server.
- `build.mjs` writes app.json as plain ASCII (\u escapes) so the updater's 50,000-character parts never split a character.
- Report a problem: Settings opens a box, then a pre-filled email to the support address with the build and phone details, no personal data.

## Tests
- `node source/tests/server.test.mjs` (Node 22; uses `node:sqlite` as a D1 stand-in).
- `node source/tests/recorder.test.mjs`, `export.test.mjs`, `sensors.test.mjs`, `goals.test.mjs`, `segments.test.mjs`, `nav.test.mjs`, `safety.test.mjs` (export and sensors need `/tmp/fittest` with `@garmin/fitsdk` and `@xmldom/xmldom`).
- `NODE_PATH=$(npm root -g) node source/tests/browser/ride.test.mjs`, `sensors.test.mjs`, `riders.test.mjs`, `teams.test.mjs`, `nav.test.mjs`, `roads.test.mjs`, `strava.test.mjs`, `step9.test.mjs`, `buttons.test.mjs`, `help.test.mjs`, `swipe.test.mjs`, `sheet.test.mjs`, `profile.test.mjs`, `a11y.mjs`, `tour.mjs` (every screen, sizes, themes, notch; screenshots in /tmp/cp-shots/tour), `a11y.mjs` (tap size, names, contrast) and `logoshot.mjs` (fake GPS, a fake Bluetooth radio, several phones).
- `NODE_PATH=$(npm root -g) node source/tests/browser/app.test.mjs` (Playwright; needs a second build at `/tmp/cp-dist2`: `CP_OUT=/tmp/cp-dist2 CP_BUILD=cp-test-b CP_LABEL=0.2test node source/build.mjs`).

## Release steps
Edit `source/`, bump `source/version.json` (no apostrophes in the label), build, run both tests, copy `dist/*` to `test/`, push, then read `ghbuild` in D1 `crankpulsetest`. Loader changes go through the Cloudflare connector with a SHA-256 check.
