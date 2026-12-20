# Bike Computer App: Build Brief

Jeff's family bike computer app. It should do what a top-end Garmin Edge (1050 class) does, plus friends, trophies and goals. Built like StrokePulse.

**Name:** not chosen yet. Step 1 is to run the `app-name-check` skill on a few "Pulse" names (CrankPulse, RidePulse, SpokePulse, plus 2–3 new ones from `antialgorithm-for-apps`). Jeff picks one before anything is branded. The web address must not include "jeffscarcello".

---

## Decisions Jeff made (Dec 20, 2026)

| Topic | Decision |
|---|---|
| Riders | Jeff's family: several riders, each with their own account |
| Riding | Road, mountain/gravel, indoor trainer, racing/team training |
| Platform | iPhone web app first, like StrokePulse. Later it becomes an App Store app (Capacitor) once the Apple developer account is ready |
| Sensors | They own none yet; recommend some (see below). Bluetooth in the web version works through the Bluefy browser. The code must be written so the same sensor code works in the App Store version later |
| Smart trainer | They own one. It must work with any brand through the standard Bluetooth FTMS trainer protocol |
| TrainingPeaks | Draft the partner API application for Jeff to send. Until it's approved, every ride makes a .FIT file he can upload in one tap |
| Other services | Strava (OAuth upload) now. Apple Health once it's an App Store app |
| Accounts | Email sign-in plus invite codes for friends and teammates, same as his other apps |
| Updates | No terminal steps for Jeff, ever. Use the GitHub auto-updater, show the version on screen, test site first, live site only after Jeff says yes |

### Sensors to recommend to Jeff (these broadcast on both Bluetooth and ANT+)
- Heart rate strap (e.g., Garmin HRM-Dual, Wahoo TICKR, Polar H10)
- Speed + cadence sensor set (e.g., Wahoo RPM, Garmin Speed/Cadence 2)
- Power meter later (pedals or crank) for real power training outdoors
- Check that the smart trainer supports Bluetooth FTMS (most trainers made since about 2020 do)

---

## Skills to use (in this order)
1. `project-handoff-notes`: start of every session
2. `new-app-starter-kit`: Worker, test site, auto-updates, visible version, update check, report button, email sign-in
3. `sibling-app-from-existing`: reuse StrokePulse code (read only): GPS tracking, Google Map (same website-restricted key approach), targets, box layouts, night mode, cloud backup, analysis, goals
4. `github-auto-updater` + `two-site-release` + `pwa-update-check`
5. `player-profiles-device-transfer`: several riders per phone, data survives a phone change
6. `achievements-xp-unlocks`: trophies, badges, XP, streaks
7. `offline-phone-sharing`: group rides and live sharing
8. `problem-reports-autofix`: Report a problem button
9. `phone-save-as-pdf`: ride reports
10. `frontend-design` + `mobile-app-design:ios-screens`: make it beautiful and simple
11. `browser-test-before-delivery` + `mobile-app-design:ios-review`: before anything ships
12. `decision-council`: only if stuck on a real design or architecture choice
13. `wrap-up`: end of every session

---

## Features (Garmin Edge 1050 class)

### Ride screen
- Swipeable data pages Jeff can customize: 1, 2, 3, 4, 6, 8 or 10 fields per page, plus map, climb, elevation and lap pages
- Fields: speed, avg/max speed, distance, ride time, elapsed time, time of day, heart rate (bpm, % max, zone), power (3s/10s/30s, normalized power, % FTP, zone, W/kg, left/right balance if the meter supports it), cadence, elevation, grade (fast to respond), ascent/descent, calories, TSS, IF, lap fields, temperature, sunrise/sunset, battery
- Separate ride profiles: Road, MTB/Gravel, Indoor, Race, each with its own pages
- Auto-pause, auto-lap (by distance or position), manual lap button, auto-scroll pages
- Screen stays awake during the ride (Wake Lock). Big, glove-friendly buttons; readable in sun and in night mode
- Alerts: HR/power/cadence out of range, time/distance/calorie alerts, eat and drink reminders, turn warnings
- Bike bell: a tap plays a loud bell sound through the phone speaker

### Navigation and maps
- Google map with your position, breadcrumb trail and course line
- Import GPX/FIT routes (Komoot, Ride with GPS, Strava). Simple route builder: tap points on the map or make a round trip by distance
- Turn-by-turn prompts with sound, off-course warning and reroute, back-to-start
- ClimbPro-style climb view: climbs on the route listed ahead, with distance left, grade and color-coded segments
- Saved places and hazard markers (potholes, closures) the family can share

### Training
- Structured workouts: build them in the app, or pull planned workouts from TrainingPeaks once the API is approved
- Indoor trainer (FTMS): ERG mode (holds a target power), resistance mode, slope/simulation mode that follows a route's grade, trainer speed and power on screen
- Workout screen: current step, target, time left, next step, beeps on step changes
- Daily suggested workout based on training load and recovery
- FTP test (ramp and 20-minute), auto FTP updates, HR and power zones, max HR
- Real-time stamina estimate: how much is left in the tank

### Analysis (like StrokePulse)
- Ride summary: map, splits, laps, charts (speed, HR, power, cadence, elevation), time in zones, best efforts
- Power curve and HR curve, personal records (fastest 5 km, 20 min power, biggest climb, longest ride)
- Training load: fitness/fatigue/form chart (CTL/ATL/TSB), weekly load, load focus, recovery time, training status
- Goals: weekly/monthly distance, time and elevation targets, FTP goal, event countdown with plan progress
- Plain-language coaching notes after each ride

### Safety and group riding
- LiveTrack: share a live link so family can watch the ride on a map
- Group ride: see teammates on the map, send quick messages ("Flat tire", "Wait up", "Regroup")
- Crash detection (phone motion sensors): counts down, then texts emergency contacts the location unless cancelled
- Emergency contacts per rider

### Friends, teammates and competition (the extras)
- Friends and teams by invite code; each rider has a profile
- Leaderboards: weekly distance, elevation, time, longest ride, streaks
- Challenges: e.g., "Most km in January", a family "Everest" (8,848 m of climbing as a team), head-to-head
- Trophies and achievements with locked ones that show how to unlock them; XP and levels
- Segments: the family makes its own segments (local climbs, sprints) with King/Queen of the Mountain crowns
- Activity feed with kudos and comments

### Extras worth building
- Bike garage: several bikes, distance on each, and maintenance reminders (chain, tires, brake pads, service)
- Wind and weather before and during the ride (headwind/tailwind on the map)
- Gear and nutrition checklist before each ride
- Auto backup to the cloud; FIT, GPX and TCX export; share sheet for files

### Connections
- TrainingPeaks: .FIT export now; OAuth upload and planned-workout download after partner approval. Draft the application text (what the app is, who uses it, which data it uses) for Jeff to submit
- Strava: OAuth, auto-upload after each ride, choose activity title
- Apple Health: in the App Store version only

---

## Layout rules (check every screen before Jeff sees it)
- No text or button runs off the screen, at iPhone SE (375 px), standard (393 px) and Pro Max (430 px) widths, in portrait and landscape
- Buttons in a row are equal size, evenly spaced and centered; labels centered inside them
- Long names and big numbers (e.g., 1,234.5 km, 10:45:32) shrink to fit instead of wrapping or clipping
- Safe areas respected (notch, Dynamic Island, home bar)
- Light, dark and night mode all checked
- Every button on every screen tapped at least once in a test run

## Testing before the first version goes out
- Syntax check, server tests, Playwright runs at phone and desktop sizes (per `browser-test-before-delivery`)
- Test each feature more than one way: a fake GPS ride replay (road, MTB and a ride with pauses), a fake sensor and fake trainer, workout steps, an off-course reroute, a crash-detection countdown and cancel, 3 test riders competing for a trophy, a phone-change transfer, offline then back online, FIT file opened by a real FIT parser
- Screenshot every screen at the 3 widths and check the layout rules above
- Plain report to Jeff of what was tested and what passed
- Test site only until Jeff says yes to live

## Build order
1. Name check, then Jeff picks the name
2. Starter kit: repo, test site, updater, version, sign-in
3. Ride screen + GPS recording + map + FIT export
4. Bluetooth sensors + smart trainer (FTMS) + workouts
5. Analysis, goals, training load
6. Friends, teams, trophies, challenges, segments
7. Navigation, ClimbPro, LiveTrack, group ride, crash detection
8. Strava; TrainingPeaks application draft
9. Full test pass and layout check, then send to Jeff on the test site
