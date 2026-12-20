# CrankPulse: status

Last updated: Dec 20 2026 (step 3 built: ride screen, GPS recording, map, FIT export). Family bike computer (Garmin Edge class + friends, trophies, goals). Built like StrokePulse.

## Installed right now
(Dec 20 2026: v0.2.2 = v0.2 with Jeff's chosen logo 2B (tyre with tread, spokes, lime heartbeat line); logo options are kept in `source/logo-options/`; v0.2 installed through the webhook. Checked on the real test site: served page and Leaflet files are byte-identical to the build; signed in with an emailed code; fake-GPS ride, map, save and FIT download worked; no page errors or failed requests.)
| Site | Address | App build | Loader | Check |
|---|---|---|---|---|
| Test | https://crankpulsetest.jeffscarcello.workers.dev | **cp-20261220d (v0.2.2)** installed Dec 20 | **c1** (SHA-256 46403a16…) | `/api/health` |
| Live | not set up | n/a | n/a | n/a |

Updater: https://crankpulse-updater.jeffscarcello.workers.dev (u1, SHA-256 14f3d591…, webhook `/hook` working, backup check every 5 min). Status page: that address.

## Newest files
- `source/`: `index.html` (page + styles), `js/` (util, geo, recorder, export, store, fields, map, ride, history, app), `vendor/` (Leaflet), `sw.js`, `icon.svg`, `build.mjs` (joins the js files into one page), `version.json`, `workers/loader.js` (c1), `workers/updater.js` (u1), `tests/`.
- `test/app.json` + `test/build.txt`: the build the updater installs (cp-20261220b, v0.2).
- `BUILD-BRIEF.md`, `NAME-CHECK.md`.

## Next version numbers
App: cp-<date><letter>, label 0.3 next. Loader: c2 (only needed for the Google map key).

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

## Waiting on Jeff
1. Real email for sign-in: DONE on the test site (2026-12-20). Sent from `CrankPulse <crankpulse@shotpulse.app>` through Resend with its own send-only key limited to the shotpulse.app domain (key name "CrankPulse test (send only)"; the key is stored only as the Worker secret RESEND_API_KEY). MAIL_FROM is stored as a secret too. Tested: code email delivered to Jeff's inbox (Updates tab), the code signed in. `DEV_CODES` was removed from the test Worker on 2026-12-20 (bindings now DB, ADMIN_PASSWORD, RESEND_API_KEY, MAIL_FROM). Keep it off on any live site.
2. Support address for Report a problem: currently support@shotpulse.app (copied from StrokePulse). Confirm or change.
3. Try the test site on your iPhone: sign in, Ride tab, a short walk or ride, Stop, Save, then send the FIT file. Tell me what looks wrong.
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
