# CrankPulse: status

Last updated: Dec 20 2026 (step 5 built: riders on one phone, linked accounts, rides in the cloud, goals, fitness, trophies). Family bike computer (Garmin Edge class + friends, trophies, goals). Built like StrokePulse.

## Installed right now
(Dec 20 2026: v0.4 = step 5, see below. v0.3 = step 4. Before that v0.2.2 = v0.2 with Jeff's chosen logo 2B (tyre with tread, spokes, lime heartbeat line); logo options are kept in `source/logo-options/`; v0.2 installed through the webhook. Checked on the real test site: served page and Leaflet files are byte-identical to the build; signed in with an emailed code; fake-GPS ride, map, save and FIT download worked; no page errors or failed requests.)
| Site | Address | App build | Loader | Check |
|---|---|---|---|---|
| Test | https://crankpulsetest.jeffscarcello.workers.dev | **cp-20261220f (v0.4)** pushed Dec 20 | **c2** (SHA-256 93057524…) uploaded Dec 20, bindings kept | `/api/health` |
| Live | not set up | n/a | n/a | n/a |

Updater: https://crankpulse-updater.jeffscarcello.workers.dev (u1, SHA-256 14f3d591…, webhook `/hook` working, backup check every 5 min). Status page: that address.

## Newest files
- `source/`: `index.html` (page + styles), `js/` (util, geo, gatt, recorder, export, training, store, fields, ble, map, coach, ride, history, goals, riders, progress, app), `vendor/` (Leaflet), `sw.js`, `icon.svg`, `build.mjs` (joins the js files into one page), `version.json`, `workers/loader.js` (c2), `workers/updater.js` (u1), `tests/`.
- `test/app.json` + `test/build.txt`: the build the updater installs (cp-20261220f, v0.4).
- `BUILD-BRIEF.md`, `NAME-CHECK.md`.

## Next version numbers
App: cp-<date><letter>, label 0.5 next (step 6). Loader: c3 next.

## Done (Dec 20 2026)
- Name check, Jeff chose CrankPulse.
- Step 2 base v0.1: email sign-in (6-digit code), cloud backup, visible version, Check for updates + new-version banner, Report a problem, light/dark/night, file backup.
- Tested: 20 server tests (real loader and updater code on a SQLite stand-in for D1, fake GitHub), 251 browser checks at 375/393/430 px portrait and landscape plus 1280 px desktop (every button tapped, layout, equal buttons, centred labels, themes, update banner, offline open, no-signal and server-error messages).
- Real site checked from the sandbox: `/api/health` ok, sign-in, version line, Check for updates, cloud backup, service worker cache, no page errors. Stored build in D1 has the same SHA-256 as `test/app.json`.
- Not tested: a real phone.

## Step 3 (v0.2, Dec 20 2026): ride screen, GPS recording, map, FIT export
What it does: Ride tab (Road, MTB, Indoor, Race profiles) with a GPS check, Start, then swipeable screens of big numbers (1, 2, 3, 4, 6, 8 or 10 fields each), a map screen, an elevation screen, and Pause/Resume, Lap, Bell, Stop. Auto-pause, auto-lap (every km or at the start point), auto-scroll, reminders (time, distance, eat, drink, calories), sounds, your weight for calories. Screens are editable (Settings, Ride screens). Finished rides are saved on the phone (History: list, detail with map, elevation, laps, rename, delete) and sent as FIT, GPX or TCX through the share sheet (download where the phone cannot share files). An interrupted ride (app closed, phone restarted) is offered back with Continue, Save or Discard. The screen is kept awake while riding.
How distance is measured: the phone's own speed added up over time (position noise would add phantom distance); position-to-position moves only when the phone gives no speed. Time while stopped or while the screen was off is not counted.
Tests (all on this machine, nothing on a real phone): recorder 15, FIT/GPX/TCX export 12 (FIT opened with Garmin's own reader), server 20, app browser 251, ride browser 378 (real app, fake GPS replaying generated rides: road 14 km, MTB, stops and a screen-off gap; every ride screen at 375, 393, 430 px portrait and landscape and 1280 px desktop with huge numbers; light, dark, night; 69 different buttons tapped; downloads opened with Garmin's reader and an XML parser; interrupted ride recovery).
Limits (web app on iPhone): GPS stops when the screen locks, so the screen is kept awake (Wake Lock, iOS 16.4 and newer); elevation is from GPS (no barometer in a web app, so ascent is less exact than a Garmin); rides are not in the cloud backup yet; map is Leaflet with OpenStreetMap until a Google Maps key is supplied (then loader c2 adds `/api/config`).

## Step 4 (v0.3, Dec 20 2026): Bluetooth sensors, smart trainer, workouts
What it does: Settings, Sensors pairs a heart-rate strap, speed/cadence sensor, power meter and any FTMS smart trainer (battery shown, Forget, wheel size, "which sensors to get" list). Remembered sensors reconnect by themselves where the browser allows it, otherwise the Ride tab says "Tap to connect"; a sensor that drops mid-ride reconnects by itself (1, 2, 4 ... 30 s). Settings, Training: FTP, max heart rate, zones (7 power, 5 heart rate), range alerts (heart rate, power, cadence too high or low for 10 s), workouts.
New ride fields: heart rate, % max, zone, avg/max/lap; power, 3 s/10 s/30 s, avg, max, normalized, lap, % FTP, zone, W/kg, left/right balance; cadence avg/lap; work (kJ), TSS, IF; stamina and stamina potential (an estimate: a short-term tank above FTP inside a long-term one that empties with training stress). With sensors paired, outdoor profiles get a power/heart-rate screen as screen 2. Calories come from the power meter's work when there is one.
Indoor trainer: a trainer page (ERG holds a power, Resistance %, Slope %, Off; + and − buttons; trainer power, speed, cadence). Indoor distance and speed come from the trainer or wheel sensor. Indoor auto-pause when the pedals stop.
Workouts: a library (ramp FTP test, 20-minute FTP test, recovery, endurance, tempo, sweet spot, threshold, VO2 max, sprints), a builder (steps, ramps, interval blocks), a suggested workout of the day from fitness/fatigue/form (and an FTP test when FTP is missing or more than 6 weeks old). The workout page shows the step, target, power, step time left, next step and time left; ERG follows the workout; beeps count down the last 3 s and mark each new step, which also starts a lap; Next step and End test buttons. After a ramp test the app offers FTP = 75% of the best minute; after any ride with a best 20 minutes above FTP it offers 95% of it; a higher heart rate than the max is offered too.
Saved rides and FIT files now carry normalized power, TSS, IF, FTP, work, lap normalized power, left/right balance, and per-second power and heart rate (for analysis in step 5).
Code for the App Store version: all radio access is in one small transport in `js/ble.js` (pick, connect, listen, read, write). The App Store app swaps in a native Bluetooth plugin with the same calls; message parsing (`js/gatt.js`) and everything else stay the same.
Tests (all on this machine, nothing on a real phone or real sensor): sensors node test 20 (Bluetooth messages built from the specs, trainer command bytes, NP against the textbook formula, TSS 100 for an hour at FTP, indoor distance and auto-pause, stamina, laps, zones, workout player, FTP maths, training load, FIT read back by Garmin's reader); sensors browser test 216 (real app with a fake Bluetooth radio: pairing, reconnect on reload, tap to connect, a sweet spot workout driving the trainer in ERG second by second, resistance and slope modes, the trainer dropping out and coming back, a quiet strap blanking, heart-rate alert, ramp test to a new FTP offer, outdoor ride with sensors, workout/trainer/power screens at 375, 393, 430 px portrait and landscape in light, dark and night with huge numbers, 69 different buttons tapped, FIT opened by Garmin's reader). The earlier tests still pass: recorder 15, export 12, server 20, app 251, ride 378 (the indoor check now ticks every second, because time while the app is asleep is not counted indoors either).
Limits: Bluetooth needs the Bluefy browser on iPhone (Safari has no Bluetooth); Bluefy may forget sensors between visits, so a tap per sensor may be needed at the start; Bluetooth stops when the screen locks (the screen is kept awake); Slope mode uses the grade you set until routes arrive in step 7, then it follows the route; TrainingPeaks planned workouts wait for the API approval (step 8); never tried with a real sensor or trainer.

## Step 5 (v0.4, Dec 20 2026): riders, cloud rides, goals, fitness, trophies
Riders (like StrokePulse's rowers): a name chip at the top opens "Who is riding?". Add a rider, switch, rename, remove from this phone. Each rider has their own rides, FTP, max heart rate, weight, range alerts, chosen workout, goals and trophies. No switching during a ride. A rider can stay on this phone only, or be linked to their own CrankPulse account (we email them a code that names who is asking; they say the code). Linked riders' rides go to their own account, so they see them on their own phone; their FTP and goals follow too (newest copy wins). Unlink or remove any time; a removed linked rider keeps their rides in their account.
Rides in the cloud: every ride now saves itself to its rider's account (riders on this phone only use the signed-in account), packed small. A new phone gets the rides and riders back after sign-in. A ride deleted on one phone goes from the others. Offline rides wait and go later. Settings, Your data shows "Ride sync". Signing in with a different account on a phone clears the last account's rides from that phone (they stay in its cloud). Sign out saves rides first.
Progress tab: Goals (weekly distance/time/rides goals; a big goal: an event distance, an FTP or a W/kg by a date, with a week-by-week plan where every 4th week is easier and the last weeks are lighter, fitness needed vs now, a time guess for events or likely FTP, "how to get there" tips, three weekly challenges set a step above the last 4 weeks). Fitness (fitness, fatigue, form with a word, 30/90/365-day chart you can touch to read a day, best power 5 s/1/5/20 min for 90 days and all time with W/kg, time in power and heart-rate zones for 4 weeks, distance per week). Trophies (12, each Bronze to Legend: distance, long ride, rides, climbing, day streak, steady weeks, big week, power W/kg, workouts, FTP tests, trainer hours, early bird; a "New trophy!" cheer after a ride).
Server (loader c2): `/api/me/rides` (list, get, put, delete; 1.9 MB a ride, 5000 per account), `/api/me/settings`, and link mode on `/api/auth/start` (needs sign-in, refuses your own email). New D1 tables `rides` and `usettings` (made by the Worker itself on first use).
Tests (this machine only): server 23, goals logic 17, riders browser 192 (two and three phones at once: add, switch, per-rider FTP and weight, ride ownership, link with code, rides moving to the linked account, rides and FTP crossing phones both ways, delete crossing phones, a new phone getting riders back, unlink, remove, another account starting clean; all Progress screens at 375/393/430 px portrait and landscape, light and night; 77 different buttons tapped). Earlier suites still pass: recorder 15, export 12, sensors 20, app 251, ride 378, sensors browser 217.
Real test site (Dec 20, after install): health shows cp-20261220f and loader c2; signed in with a code emailed to Jeff; added a rider, a test ride synced to the cloud (packed with gzip, 304 bytes) under that rider; Goals, Fitness, Trophies opened; Settings said "Rides saved to the cloud"; removing the rider deleted the ride in the cloud too; signed out; no page errors or failed requests. Jeff's account keeps a small settings record (his FTP and so on) from the sync.
Not tested: a real phone, real email for the link code (the test site sends it by Resend like sign-in codes; the server test checks the email text).
Limits: friends, teams, leaderboards are step 6. Trophies count rides on this phone for that rider (all of them after sync).

## Waiting on Jeff
1. Real email for sign-in: DONE on the test site (2026-12-20). Sent from `CrankPulse <crankpulse@shotpulse.app>` through Resend with its own send-only key limited to the shotpulse.app domain (key name "CrankPulse test (send only)"; the key is stored only as the Worker secret RESEND_API_KEY). MAIL_FROM is stored as a secret too. Tested: code email delivered to Jeff's inbox (Updates tab), the code signed in. `DEV_CODES` was removed from the test Worker on 2026-12-20 (bindings now DB, ADMIN_PASSWORD, RESEND_API_KEY, MAIL_FROM). Keep it off on any live site.
2. Support address for Report a problem: currently support@shotpulse.app (copied from StrokePulse). Confirm or change.
3. Try the test site on your iPhone: sign in, Ride tab, a short walk or ride, Stop, Save, then send the FIT file. Tell me what looks wrong.
3b. Trainer test: install Bluefy (free, App Store), open the test site in it, sign in, Settings, Sensors, Add a sensor, Smart trainer. Then Indoor, Workout, Ramp FTP test or Sweet spot. Tell me the trainer's make and model.
4. Google Maps: a website-restricted key if you want the Google map instead of OpenStreetMap.
5. Real web address (for example crankpulse.app, $8.20/yr) is a later decision; nothing bought. The test address ends in .jeffscarcello.workers.dev (account-wide).
6. Live site: not set up. Needs your yes.

## Resources (CrankPulse owns only these)
- D1 `crankpulsetest` (69ae38b8-9a7a-4abb-812d-0416bfa0878f). Workers `crankpulsetest` (DB, ADMIN_PASSWORD, RESEND_API_KEY, MAIL_FROM) and `crankpulse-updater` (TEST_DB, HOOK_SECRET, cron */5).
- Repo `jeffscarcello-tech/crankpulse-builds` (public, branch main). Webhook to the updater is on.
- Claude cloud environment "CrankPulse" (allows the test site and updater addresses only).
- StrokePulse: only read. Nothing of it changed.

## Parked ideas
Real domain, App Store (Capacitor), Apple Health.
