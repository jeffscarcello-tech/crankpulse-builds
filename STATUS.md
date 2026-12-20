# CrankPulse: status

Last updated: Dec 20 2026 (repo and webhook set up). Family bike computer (Garmin Edge class + friends, trophies, goals). Built like StrokePulse.

## Installed right now
| Site | Address | App build | Loader | Check |
|---|---|---|---|---|
| Test | https://crankpulsetest.jeffscarcello.workers.dev | **cp-20261220a (v0.1)** installed Dec 20 | **c1** (SHA-256 46403a16…) | `/api/health` |
| Live | not set up | n/a | n/a | n/a |

Updater: https://crankpulse-updater.jeffscarcello.workers.dev (u1, SHA-256 14f3d591…, webhook `/hook` working, backup check every 5 min). Status page: that address.

## Newest files
- `source/`: `index.html`, `sw.js`, `icon.svg`, `build.mjs`, `version.json`, `workers/loader.js` (c1), `workers/updater.js` (u1), `tests/`.
- `test/app.json` + `test/build.txt`: the build the updater installs (cp-20261220a, v0.1).
- `BUILD-BRIEF.md`, `NAME-CHECK.md`.

## Next version numbers
App: cp-<date><letter>, label 0.2 next. Loader: c2.

## Done (Dec 20 2026)
- Name check, Jeff chose CrankPulse.
- Step 2 base v0.1: email sign-in (6-digit code), cloud backup, visible version, Check for updates + new-version banner, Report a problem, light/dark/night, file backup.
- Tested: 20 server tests (real loader and updater code on a SQLite stand-in for D1, fake GitHub), 251 browser checks at 375/393/430 px portrait and landscape plus 1280 px desktop (every button tapped, layout, equal buttons, centred labels, themes, update banner, offline open, no-signal and server-error messages).
- Real site checked from the sandbox: `/api/health` ok, sign-in, version line, Check for updates, cloud backup, service worker cache, no page errors. Stored build in D1 has the same SHA-256 as `test/app.json`.
- Not tested: a real phone, real email.

## Waiting on Jeff
1. Real email for sign-in: pick a sending domain and a Resend key (or Cloudflare Email). Until then the test site shows the code on screen (`DEV_CODES=1`). Must be off on live.
2. Support address for Report a problem: currently support@shotpulse.app (copied from StrokePulse). Confirm or change.
3. Try the test site on your iPhone: sign in, Settings, Check for updates, Report a problem.
4. Real web address (for example crankpulse.app, $8.20/yr) is a later decision; nothing bought. The test address ends in .jeffscarcello.workers.dev (account-wide).
5. Live site: not set up. Needs your yes.

## Resources (CrankPulse owns only these)
- D1 `crankpulsetest` (69ae38b8-9a7a-4abb-812d-0416bfa0878f). Workers `crankpulsetest` (DB, ADMIN_PASSWORD, DEV_CODES) and `crankpulse-updater` (TEST_DB, HOOK_SECRET, cron */5).
- Repo `jeffscarcello-tech/crankpulse-builds` (public, branch main). Webhook to the updater is on.
- Claude cloud environment "CrankPulse" (allows the test site and updater addresses only).
- StrokePulse: only read. Nothing of it changed.

## Parked ideas
Real domain, App Store (Capacitor), Apple Health.
