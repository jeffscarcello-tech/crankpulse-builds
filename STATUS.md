# CrankPulse: status

Last updated: Dec 20 2026 (repo and webhook set up). Family bike computer (Garmin Edge class + friends, trophies, goals). Built like StrokePulse.

## Installed right now
| Site | Address | App build | Loader | Check |
|---|---|---|---|---|
| Test | https://crankpulsetest.jeffscarcello.workers.dev | not installed yet (waiting for the GitHub repo) | c1 deployed | `/api/health` |
| Live | not set up | n/a | n/a | n/a |

Updater: https://crankpulse-updater.jeffscarcello.workers.dev (u1, backup check every 5 min, webhook `/hook`).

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
- Not tested: a real phone, real Cloudflare (sandbox cannot reach workers.dev), real email.

## Waiting on Jeff
1. Create the GitHub repo `crankpulse-builds` (public). Then Claude pushes `test/` and `source/`.
2. Add the GitHub webhook (steps given in chat).
3. Email: sign-in codes only show on screen on the test site (`DEV_CODES=1`). Real email needs a sending domain and a Resend key, or Cloudflare Email. Needed before live.
4. Support address for Report a problem: currently support@shotpulse.app (copied from StrokePulse). Confirm or give another.
5. The test address ends in .jeffscarcello.workers.dev (account-wide, same as the other apps). A real address (for example crankpulse.app, $8.20/yr) is a later decision; nothing bought.

## Resources (CrankPulse owns only these)
- D1 `crankpulsetest` (69ae38b8-9a7a-4abb-812d-0416bfa0878f). Workers `crankpulsetest` (DB, ADMIN_PASSWORD, DEV_CODES) and `crankpulse-updater` (TEST_DB, HOOK_SECRET, cron */5).
- Repo (to be created): `jeffscarcello-tech/crankpulse-builds`.
- StrokePulse: only read. Nothing of it changed.

## Parked ideas
Real domain, App Store (Capacitor), Apple Health.
