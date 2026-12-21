/* CrankPulse help: Help & FAQ, opened from Settings or the ? in the top bar (which opens the part for the tab you are on).
   Sections open and close, a search box finds answers, and buttons go to the screen an answer talks about.
   Everything is in the app itself, so it works with no signal. Keep the answers in step with the app when features change. */
(function () {
  const U = CP.u, A = () => CP.app;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  /* [id, title, [question, answer (html), optional [button label, tab, element to show]]] */
  const S = [
    ['start', 'Getting started', [
      ['What is CrankPulse?', 'A bike computer on your phone for the whole family. It records your rides with GPS, shows big clear numbers while you ride, reads Bluetooth heart rate, power and speed sensors and smart trainers, follows routes with turn prompts, keeps goals and trophies, and lets family and friends ride together in teams. It can also watch for a crash and let your people know.'],
      ['How do I sign in?', 'Type your email and tap <b>Email me a code</b>. A 6-digit code arrives from CrankPulse (look in Updates or Spam if it is not in your inbox). It works for 10 minutes and 5 tries. There is no password. Up to 5 phones can be signed in to one account; signing in on a sixth signs out the oldest.'],
      ['Put CrankPulse on the Home Screen', 'On iPhone in Safari: tap the Share button, then <b>Add to Home Screen</b>. It then opens full screen like an app and works with no signal. On Android in Chrome: the ⋮ menu, then <b>Add to Home screen</b> or <b>Install app</b>.<br><br>On iPhone the Home Screen app and Safari keep separate storage, so sign in once in the one you will use.'],
      ['My first ride', '1. On the <b>Ride</b> tab pick <b>Road</b>, <b>MTB</b>, <b>Indoor</b> or <b>Race</b>.<br>2. Wait for the GPS pill to turn green (outside, with a clear view of the sky).<br>3. Tap <b>Start ride</b>.<br>4. Swipe left and right for more screens (numbers, map, elevation, laps).<br>5. Tap <b>Stop</b>, give the ride a name and tap <b>Save</b>. It goes to History and, when you have signal, to the cloud.', ['Go to Ride', 'ride']],
      ['Keep the screen on', 'Keep CrankPulse open and the screen on while you ride. Phone web apps lose GPS when the screen locks or you switch to another app, so CrankPulse asks the phone to keep the screen awake while a ride is running. A handlebar mount and a charger help on long rides.'],
      ['How do updates work?', 'CrankPulse updates itself. When a new version is ready you see <b>A new version is ready</b>; tap <b>Update now</b>. You can also check in Settings, App, <b>Check for updates</b>. Your version is shown there too.', ['Open Settings', 'settings', 'sUpd']]
    ]],
    ['ride', 'Riding', [
      ['What is the difference between Road, MTB, Indoor and Race?', 'They choose the screens you start with. <b>Road</b>: speed, distance, time and average. <b>MTB</b>: adds grade, climbing and elevation. <b>Indoor</b>: for a trainer, with no GPS needed, power and heart rate first. <b>Race</b>: fewer, bigger numbers. You can change every screen in Settings, Ride screens.', ['Choose screens', 'settings']],
      ['Change what each screen shows', 'Settings, <b>Ride screens</b>: pick a profile, then for each screen choose how many boxes it has (1 to 10) and what goes in each box: speed, distance, time, power, heart rate, cadence, grade, climbing, laps, calories, time of day and more. A map or elevation screen can be added too.', ['Open Settings', 'settings']],
      ['Auto-pause and laps', '<b>Auto-pause</b> (Settings, Riding) stops the timer when you stop, so traffic lights do not lower your average. <b>Auto-lap</b> starts a new lap every so many km, or each time you pass your start point. Tap <b>Lap</b> during a ride for a lap by hand. Laps show on the Laps screen and in the ride afterwards.'],
      ['Changing screens while riding', 'Swipe left or right anywhere on the screen: over the numbers, the map or the climb chart. A short swipe of about a fifth of the screen, or a quick flick, is enough. You can also tap the dots under the screens. <b>Auto-scroll screens</b> (Settings, Riding) turns them for you every few seconds.<br><br>On the <b>Map</b> screen the map follows you and swipes change screens. To look around, tap <b>✋</b>, then drag the map; pinch or <b>+</b> and <b>−</b> zoom. Tap <b>◎</b> to go back to your position and to swiping.'],
      ['Pause, Lap, Bell and Stop', '<b>Pause</b> stops recording until you tap Resume. <b>Lap</b> starts a new lap. <b>Bell</b> rings a bell sound to warn people ahead. <b>Stop</b> asks for a name, then you <b>Save</b>, <b>Keep riding</b> or <b>Discard</b>.'],
      ['Reminders and alerts while riding', 'Settings, <b>Ride alerts</b>: reminders to eat and drink every so many minutes, and alerts for time, distance or calories. <b>Range alerts</b> beep and show a message when your heart rate, power or cadence stays outside a range for 10 seconds (leave a box empty to skip it).'],
      ['The GPS pill says "Looking for GPS"', 'Go outside, away from tall buildings, and wait a minute. If it never finds you, the phone has not given CrankPulse your location: on iPhone, Settings, Privacy & Security, Location Services, then turn it on for Safari (or the CrankPulse Home Screen app). You can also tap <b>Start ride</b> and choose <b>Start anyway</b>: the route is recorded as soon as GPS arrives.'],
      ['The app closed during a ride', 'Your ride is saved every few seconds. When you open CrankPulse again it offers to <b>carry on</b> the ride, <b>save</b> it as it is, or <b>discard</b> it.'],
      ['Sounds and voice', 'Settings, Riding turns sounds on or off. With a route, <b>Voice for turns</b> (Settings, Safety and navigation) speaks the turn prompts and warnings.'],
      ['Spoken updates', 'Settings, Riding, <b>Spoken updates</b>: the phone says your distance, ride time, average speed and heart rate every 1, 2 or 5 km, or every 5, 10 or 15 minutes, so you can keep your eyes on the road. Choose what it says and tap <b>Hear one</b> to try it. During a ride, ••• then <b>Say an update now</b>. Sounds must be on. Updates wait for a turn prompt to finish.', ['Riding settings', 'settings', 'rsTK']],
      ['Battery saver', 'A phone with its screen on all ride uses a lot of battery. Settings, Riding, <b>Battery saver</b> makes the ride screen black with dimmer numbers, leaves out the live map (turn prompts still work), and updates the numbers every 2 seconds instead of twice a second. Pair it with spoken updates. <b>Auto</b> turns it on at 20% battery on phones that tell the battery level (iPhone does not, so turn it on yourself). During a ride, ••• turns it on or off.', ['Riding settings', 'settings', 'rsBS']],
      ['Head home alert', 'Settings, Riding, <b>Head home alert</b>: a beep, a message and a voice when it is time to turn around: after so many minutes or km, or in time to be home by a time you set or before sunset. For a time or sunset, CrankPulse works out how long the ride back to your start takes at your average speed and tells you 10 minutes before you need to leave, then again if you will be late. Add <b>Distance to start</b> or <b>Head home by</b> to a ride screen to see it all ride.', ['Riding settings', 'settings', 'rsHH']]
    ]],
    ['routes', 'Routes and turn prompts', [
      ['Get a route into CrankPulse', 'Ride tab, <b>Route</b>, then: <b>Import</b> a GPX, TCX or FIT file (from Komoot, Ride with GPS, Strava or Garmin), <b>Draw</b> one by tapping points on the map, or <b>Round trip</b> to make a loop of a chosen distance from where you are. Any ride in History can also be used as a route.', ['Open Routes', 'routes']],
      ['Round trip loops', 'Round trip asks how far you want to ride. <b>Make a loop on roads</b> plans a loop on real roads from where you are. <b>My past rides</b> finds your own rides that start near you. You can also draw a loop by hand.'],
      ['Turn prompts', 'Start a ride with a route chosen and CrankPulse tells you about each turn before you get there: on screen with an arrow and the distance, with a beep, and spoken if Voice for turns is on.'],
      ['Off course', 'If you are more than about 50 m from the route for a few seconds, CrankPulse warns you and shows the way back. With road routes on, it plans the way back to the route on roads. It says when you are back on course.'],
      ['ClimbPro: the climbs ahead', 'With a route, CrankPulse finds the climbs on it. Before and during each climb it shows how long and steep it is, what is left, and the steep parts in colour, so you can pace yourself.'],
      ['Back to start', 'During a ride, tap ••• then <b>Back to start</b>: turn prompts the way you came, back to where you started.']
    ]],
    ['sensors', 'Sensors and smart trainers', [
      ['What sensors work?', 'Bluetooth heart-rate straps and armbands, speed and cadence sensors, power meters (pedals, crank or hub) and smart trainers that use Bluetooth FTMS (most new ones). ANT+ is not supported: phones do not have ANT+ in a web app.', ['Add a sensor', 'settings', 'snAdd']],
      ['Sensors on iPhone (Bluefy)', 'Safari on iPhone cannot use Bluetooth. Install the free <b>Bluefy</b> browser from the App Store, open CrankPulse in Bluefy and sign in, then pair your sensors. Your rides and settings sync through your account, so you can ride in Bluefy and look at rides anywhere. Bluefy may forget sensors between visits; tap each one once at the start if it does.'],
      ['Pair a sensor', 'Wake the sensor first: put on the strap, spin the wheel or pedals, or turn the trainer on. Then Settings, <b>Add a sensor</b>, choose the kind and pick it from the list. It reconnects by itself on later rides.'],
      ['Wheel size', 'A speed sensor counts wheel turns, so CrankPulse needs your wheel size (Settings, <b>Wheel size</b>, in mm). 2105 mm suits most 700x25c road tyres. Check the number printed on your tyre.'],
      ['Riding on a smart trainer', 'Pair the trainer, pick <b>Indoor</b>, and start. Without a workout you set the resistance or a slope. With a workout in <b>ERG</b> mode, the trainer sets the power for each step, so you just pedal.']
    ]],
    ['training', 'Workouts, FTP and zones', [
      ['What is FTP?', 'Functional threshold power: about the most power you can hold for an hour, in watts. CrankPulse uses it for your power zones and workouts. Not sure? Use 2.5 times your weight in kg to start, then do an FTP test.', ['Set FTP', 'settings', 'trFtp']],
      ['FTP tests', 'Settings, <b>Workouts</b> has two tests. <b>Ramp</b>: the power goes up every minute until you cannot keep going (short and hard). <b>20 min</b>: a warm-up, then 20 minutes as hard as you can hold. After the test CrankPulse works out your FTP and asks before changing it.'],
      ['Workouts', 'Settings, <b>Workouts</b>: a library (recovery, endurance, tempo, sweet spot, threshold, VO2 max, sprints) and your own. Choose one before a ride and the ride screen shows each step, its target and the time left, with a beep at each change. Make your own with <b>New workout</b>: add steps or intervals and set minutes and % of FTP.', ['Open Workouts', 'settings', 'trWk']],
      ['Power and heart-rate zones', 'Settings, <b>Zones</b> shows your 7 power zones (from FTP) and 5 heart-rate zones (from max heart rate). Progress shows your time in each zone over the last 4 weeks.', ['See zones', 'settings', 'trZn']],
      ['Max heart rate', 'The highest heart rate you reach going all out. If a ride goes higher, CrankPulse offers to raise it.']
    ]],
    ['progress', 'Goals, fitness and trophies', [
      ['Weekly goals', 'Progress, Goals, <b>Set weekly goals</b>: distance, time or number of rides each week (leave a box empty to skip it). Weeks start on Monday. CrankPulse also gives you 3 <b>weekly challenges</b> each Monday, a small step up from your last 4 weeks.', ['Open Progress', 'progress']],
      ['A big goal', 'Progress, Goals, <b>Set a goal</b>: an event (like a 100 km gran fondo on a date), an FTP or a W/kg target. CrankPulse plans each week to get you there and says if you are on track.'],
      ['Fitness, fatigue and form', 'Progress, <b>Fitness</b> works out a load for each ride from its power or heart rate. <b>Fitness</b> is your load over about 6 weeks, <b>Fatigue</b> over the last week, and <b>Form</b> is fitness minus fatigue: low or negative after hard days, higher when you are rested. It also shows your best power and distance per week.'],
      ['Trophies and levels', 'Progress, <b>Trophies</b>: badges for distance, long rides, climbing, streaks, workouts and more, each in tiers from Bronze to Legend. Each shows how far you are to the next. You also earn XP: 10 a ride, 1 a km, 1 per 10 m climbed, 20 a workout, 50 an FTP test. Each level needs a bit more XP than the last.']
    ]],
    ['teams', 'Teams, challenges and segments', [
      ['Make or join a team', 'Teams tab, <b>Create a team</b>: you get a 6-letter code to share. Others tap <b>Join with a code</b> and type it, or open the invite link. A team can have up to 50 riders, and you can be in up to 20 teams.', ['Open Teams', 'teams']],
      ['The feed, kudos and comments', 'The team <b>Feed</b> shows everyone\'s rides once they reach the cloud. Tap 👏 for kudos and 💬 to comment.'],
      ['Leaderboards', '<b>Board</b> ranks the team by distance, climbing, time, rides, longest ride or streak, this week or this month.'],
      ['Challenges', '<b>Challenges</b>, <b>New challenge</b>: Family Everest (8,848 m of climbing between you), Most km this month, Head to head (you against one rider for a week), Ride to Paris (1,000 km together), or make your own. A team challenge adds everyone up; a race ranks everyone. When it ends the winner gets a 🏆 on every phone.'],
      ['Segments and crowns', 'Open a ride in History and tap <b>Make a segment</b>: slide to where it starts and ends, name it and pick the team. Everyone\'s rides are checked for it by themselves, and the fastest rider wears the 👑 crown.'],
      ['Riding together (group ride)', 'Before the ride: Ride tab, <b>Share this ride</b>, <b>Group ride</b>, choose the team. Everyone in the group sees each other on the map, can send quick messages (Wait up, Regroup, Flat tire...) from ••• and mark hazards (pothole, closure, gravel) for the team.']
    ]],
    ['safety', 'Safety: crash alerts, LiveTrack and family', [
      ['Crash detection', 'Settings, Safety: when a ride is running and CrankPulse feels a hard knock followed by no movement, it shows a 60 second countdown with loud beeps. Tap <b>I\'m OK</b> to cancel. If you do not, your emergency contacts get an email with your location and a map link, and family phones get an alert. It needs the screen on, like GPS.', ['Safety settings', 'settings', 'sfIce']],
      ['Emergency contacts', 'Settings, Safety, <b>Emergency contacts</b>: up to 5 people with a name and email (and a phone number for buttons to text or call them). <b>Send a test alert</b> shows them what an alert looks like and how to make it ring loudly.'],
      ['Send for help by hand', 'During a ride tap ••• then <b>Emergency: send for help</b>. It sends the same alert at once, without the countdown.'],
      ['LiveTrack', 'Ride tab, <b>Share this ride</b>, <b>LiveTrack link</b>: send the link to family. Anyone with it can watch you on a map while you ride and for 3 days after, without an account. Sharing starts when you start the ride and stops when you end it.'],
      ['Alerts on family phones', 'On your phone: Settings, Safety, <b>Alerts on family phones</b> gives a code. On their phone: open CrankPulse, tap <b>Get alerts with a code</b> (no account needed) and allow notifications. They then get a notification if you crash or send for help. Up to 10 phones per rider; free, no texts. On iPhone they must add CrankPulse to the Home Screen first.']
    ]],
    ['share', 'Your rides, Strava and TrainingPeaks', [
      ['Your rides (History)', 'History lists every ride with distance, time and climbing. Open one for the map, numbers, laps, power and heart rate, climbs and the elevation. You can rename it, make a segment, or delete it.', ['Open History', 'history']],
      ['Send a ride to Strava', 'Open the ride in History and tap <b>FIT</b>, save the file, then upload it at strava.com/upload/select. (Sending straight to Strava needs a Strava subscription to set up, so it is not on yet.)'],
      ['Send a ride to TrainingPeaks or Garmin', 'Open the ride, tap <b>FIT</b> and upload the file on trainingpeaks.com or Garmin Connect. GPX and TCX are there too for other apps.']
    ]],
    ['riders', 'Riders on one phone', [
      ['Your profile and look', 'Settings, <b>Profile and look</b> (or ⋯ next to a rider in Who is riding?). <b>Make my look</b> builds a cartoon of you: body, skin, hair, eyes, glasses, helmet, jersey and more, plus your bike: its type, colour, a useful extra (light, basket, bottle...) and something fun (streamers, a puppy in the basket, a rocket...). Or 🎲 for a random one. Your look shows at the top, in Who is riding?, in the team feed and leaderboards, and as your dot on the group ride map. There are no photos. <b>Just my letter</b> goes back to the coloured letter.', ['Open my profile', 'settings', 'sProf']],
      ['Why CrankPulse asks your age, gender and resting heart rate', 'They make the numbers fit you. <b>Birth year</b> sets your max heart rate (208 minus 0.7 times your age) until you set it yourself or a ride goes higher, and lets heart-rate calories work. <b>Gender</b> makes heart-rate calories more accurate; Rather not say uses the middle. <b>Resting heart rate</b> lets a ride with a heart-rate strap and no power meter count by how hard your heart worked, so an easy ride counts as easy. <b>Experience</b> gives a first FTP guess (until an FTP test) and sets how big weekly challenges start; kids get smaller ones too. All of it is optional and none of it is shown to teammates.'],
      ['Bike care', 'Profile, Bike, <b>Bike care</b> counts the km on your main bike from your rides and tells you when a job is due: pump the tyres (weekly), oil the chain (every 300 km), check the brakes, tyres, bolts and chain wear, and a bike shop service. Tap <b>?</b> for how, <b>⚙</b> to change how often, and <b>Done</b> when you have done it. A job that is due shows on the Ride tab under Before you go. If the bike was ridden before CrankPulse, <b>Set the distance on this bike</b>. Got a new bike? <b>Start again</b>.', ['Open my profile', 'settings', 'sProf']],
      ['Tyre pressure', 'Profile, Bike, <b>Tyre pressure</b> gives a front and rear pressure to start from, in psi and bar, from your weight, your bike\'s weight, the tyre width (printed on the tyre, like 700x28 or 29x2.4), tubes or tubeless, and where you ride. Lighter riders, wider tyres and rougher ground need less. It is a starting point: never go above the max or below the min printed on the tyre and rim.', ['Open my profile', 'settings', 'sProf']],
      ['How calories are worked out', 'With a power meter: from the work you did (1 kJ is about 1 kcal). Without one but with a heart-rate strap: from your heart rate, age, weight and gender (riders 16 and older). Otherwise: from your speed and weight, plus the climbing, lifting you and your bike. An e-bike counts about two thirds, as the motor does part of the work.'],
      ['Several riders on one phone', 'Tap your name in the top bar: <b>Add a rider</b> for a child or anyone who borrows the phone. Each rider has their own rides, FTP, goals and trophies. Pick who is riding before you start.'],
      ['Link a rider to their own account', 'A rider can get their own account later (Settings, Riders on this phone, <b>Link an account</b>). Their rides then follow them to their own phone, and they can join teams and send rides on their own.']
    ]],
    ['data', 'Backups and changing phones', [
      ['Where are my rides kept?', 'On your phone, and in the cloud once you have signal (Settings, Your data, <b>Ride sync</b> shows when they were last saved). Up to 5,000 rides per account.'],
      ['Getting a new phone', 'Open CrankPulse on the new phone and sign in with your email. Your rides, riders, settings and teams come back by themselves. Nothing to copy.'],
      ['Back up and restore', '<b>Back up to the cloud</b> saves this phone\'s settings and riders; <b>Restore from the cloud</b> puts your last backup back on this phone. <b>Save a backup file</b> keeps a copy you can store anywhere.', ['Open Your data', 'settings', 'sBk']],
      ['iPhone and storage', 'iPhone can clear a web app\'s storage if you do not open it for about a week. Your rides are safe in the cloud once they have synced; just sign in again.']
    ]],
    ['privacy', 'Privacy and problems', [
      ['What CrankPulse stores', 'Your email, your name, your rides and settings, so they follow you to a new phone. Your team sees your name, your rides in the team feed and your leaderboard numbers. A LiveTrack ride is deleted 3 days after it ends. Crash alerts go only to the people you add. There are no ads.'],
      ['Who can see my rides?', 'Only you, plus teammates in teams you join, plus anyone you send a LiveTrack link to while it lasts.'],
      ['Something is wrong', 'Settings, <b>Report a problem</b>: say what happened and what you expected. Your version and phone type are added for you.', ['Report a problem', 'settings', 'sRep']]
    ]]
  ];
  const TAB = { ride: 'ride', routes: 'routes', history: 'share', progress: 'progress', teams: 'teams', settings: null };
  const H = { from: 'settings', open: null, q: '' };
  const txt = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
  function html() {
    return '<button class="btn" id="hpBack" style="margin-bottom:10px">‹ Back</button>' +
      '<div class="card"><h2>Help & FAQ</h2><input class="field" id="hpQ" type="search" placeholder="Search the answers" aria-label="Search the answers" autocomplete="off" value="' + U.esc(H.q) + '"><p class="dim" id="hpNone" hidden>No answers match. Try another word, or Report a problem in Settings.</p></div>' +
      S.map(([id, title, qs]) => '<details class="card hsec" data-s="' + id + '"' + (H.open === id ? ' open' : '') + '><summary><h2>' + U.esc(title) + '</h2></summary><div class="hlist">' +
        qs.map((q, i) => '<details class="hq" data-k="' + id + i + '"><summary>' + U.esc(q[0]) + '</summary><div class="ha">' + q[1] + (q[2] ? '<p><button class="btn" data-go="' + q[2][1] + '"' + (q[2][2] ? ' data-el="' + q[2][2] + '"' : '') + '>' + U.esc(q[2][0]) + ' ›</button></p>' : '') + '</div></details>').join('') +
        '</div></details>').join('') +
      '';
  }
  function filter() {
    const q = H.q.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean); let any = 0;
    $$('.hsec').forEach(sec => {
      let n = 0;
      $$('.hq', sec).forEach(d => { const hit = !words.length || words.every(w => d.textContent.toLowerCase().includes(w)); d.hidden = !hit; if (hit) n++; if (words.length) d.open = hit; else d.open = false; });
      sec.hidden = !n; if (words.length) sec.open = n > 0; else sec.open = sec.dataset.s === H.open; any += n;
    });
    $('#hpNone').hidden = !!any;
  }
  function mount() {
    $('#hpBack').onclick = () => A().go(H.from || 'settings');
    const qi = $('#hpQ'); qi.oninput = () => { H.q = qi.value; filter(); };
    $$('.hsec').forEach(sec => sec.addEventListener('toggle', () => { if (sec.open && !H.q.trim()) H.open = sec.dataset.s; }));
    $$('#main [data-go]').forEach(b => { b.onclick = () => { const el = b.dataset.el; A().go(b.dataset.go); if (el) setTimeout(() => { const e = $('#' + el); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1600); } }, 120); }; });
    if (H.q) filter();
    if (H.open && !H.q) { const s = $('.hsec[data-s="' + H.open + '"]'); if (s) setTimeout(() => s.scrollIntoView({ block: 'start' }), 30); }
  }
  /* open help from a tab: the part for that tab is opened */
  function open(from) { H.from = from || 'settings'; H.q = ''; H.open = TAB[H.from] !== undefined ? TAB[H.from] : null; A().go('help'); }
  CP.help = { html, mount, open, sections: () => S.map(s => ({ id: s[0], title: s[1], n: s[2].length, qs: s[2].map(q => [q[0], txt(q[1])]) })), state: () => H, ids: () => S.map(s => s[0]) };
})();
