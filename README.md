# CrankPulse

Family bike computer web app for iPhone. Single page app served by a Cloudflare Worker from D1, updated automatically from GitHub.

## Recent changes
- Dec 20 2026, cp-20261220a (v0.1), loader c1: base app (sign-in, backup, updates, report a problem, themes).
- Dec 20 2026, cp-20261220b (v0.2), loader c1: ride screen, GPS recording, map, ride history, FIT/GPX/TCX export (step 3 of the brief).
- Dec 20 2026, cp-20261220c (v0.2.1): new logo (chainring, crank arm and pedal).
- Dec 20 2026, cp-20261220d (v0.2.2): logo 2B chosen by Jeff (tyre with tread, spokes, heartbeat line).
- Dec 20 2026, cp-20261220e (v0.3): Bluetooth sensors (heart rate, speed/cadence, power), FTMS smart trainer (ERG, resistance, slope), power and heart-rate fields, workouts and builder, FTP tests, suggested workout (step 4).
- Dec 20 2026, cp-20261220f (v0.4), loader c2: riders on one phone with optional linked accounts, rides saved to the cloud per account, Progress tab with goals, fitness and trophies (step 5).

## How it works
- `source/index.html` is the whole app (inline CSS and JS). `source/sw.js` is the offline service worker (cache `crankpulse-<build>`).
- `node source/build.mjs` writes `dist/app.json` + `dist/build.txt` (needs Playwright for the PNG icons). Copy them to `test/` and push.
- Updates: push to `test/` -> GitHub webhook -> `crankpulse-updater` copies the file into D1 -> `crankpulsetest` (the loader) serves it. Phones see "A new version is ready" and tap Update now. The server decides what the newest build is (`/api/health`), not the service worker.
- Sign-in: `/api/auth/start` (emails a 6-digit code, 10 min, 5 tries) and `/verify` (returns a token, newest 5 phones kept). Mail goes through `RESEND_API_KEY` + `MAIL_FROM` or an `EMAIL` binding. `DEV_CODES=1` (test site only) shows the code on screen when no mail is set up.
- Cloud backup: `/api/me/backup` (PUT/GET, 1.9 MB). Manual install page: `/admin` (password secret, 10 tries per 15 min per address).
- Sensors: `js/gatt.js` reads the standard Bluetooth messages and writes FTMS trainer commands (pure bytes). `js/ble.js` pairs, reconnects and picks the best source per reading; its transport (Web Bluetooth now, a native plugin in the App Store app) is the only radio code. `js/training.js` has zones, the workout library and player, FTP maths and training load. `js/coach.js` is their screens.
- Riders and sync: `js/riders.js` (riders, Who is riding, link by email code, and the sync of rides and settings per account). `js/goals.js` is the pure goals/plan/trophy logic; `js/progress.js` is the Progress tab.
- Report a problem: Settings opens a box, then a pre-filled email to the support address with the build and phone details, no personal data.

## Tests
- `node source/tests/server.test.mjs` (Node 22; uses `node:sqlite` as a D1 stand-in).
- `node source/tests/recorder.test.mjs`, `export.test.mjs`, `sensors.test.mjs`, `goals.test.mjs` (export and sensors need `/tmp/fittest` with `@garmin/fitsdk` and `@xmldom/xmldom`).
- `NODE_PATH=$(npm root -g) node source/tests/browser/ride.test.mjs`, `sensors.test.mjs` and `riders.test.mjs` (fake GPS, a fake Bluetooth radio, several phones).
- `NODE_PATH=$(npm root -g) node source/tests/browser/app.test.mjs` (Playwright; needs a second build at `/tmp/cp-dist2`: `CP_OUT=/tmp/cp-dist2 CP_BUILD=cp-test-b CP_LABEL=0.2test node source/build.mjs`).

## Release steps
Edit `source/`, bump `source/version.json` (no apostrophes in the label), build, run both tests, copy `dist/*` to `test/`, push, then read `ghbuild` in D1 `crankpulsetest`. Loader changes go through the Cloudflare connector with a SHA-256 check.
