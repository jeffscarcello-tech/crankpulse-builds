# TrainingPeaks API application (draft for Jeff to send)

Where: https://api.trainingpeaks.com/request-access

Note (checked Dec 21 2026): the page says TrainingPeaks is **not taking new API partners right now** while they work on their API. They still accept the form and will follow up when they start adding partners again. Their help page says to allow 7 to 10 days for a reply once they are open.

Until it's approved, CrankPulse already makes a FIT file for every ride: open the ride in History, tap FIT, save it, then upload it on trainingpeaks.com.

Six questions are dropdowns: pick the option named below. The two "Please tell us" boxes are typed: copy those answers in. Things in [brackets] are for you to fill in or check.

---

**First name / Last name / Email:** [your name and the email you want TrainingPeaks to reply to]

**Company:** [your business name, or your own name if you have no company]

**Company website:** [your business website, if you have one]

**Project:** CrankPulse

**Project website / App Store URL:** [the real CrankPulse web address once there is one; for now the test site address] (an App Store version is planned)

**Additional project website:** [leave empty]

**What industry do you primarily address?** (dropdown) pick **Cycling**

**What category is your primary focus?** (dropdown) pick **Software**

**What is your primary objective for using our API?** (dropdown) pick **Push completed workouts to TrainingPeaks**

**What is the role of TrainingPeaks in your application?** (dropdown) pick **Athletes will use TrainingPeaks and our product for different aspects**

**What is the role of coaches in your application?** (dropdown) pick **Coaches are optional**

**If you are using AI, in what capacity?** (dropdown) pick **We are not using AI**

**Please tell us about your project:**
CrankPulse is a bike computer and training app for phones, made for families and small groups of riders. It records rides with GPS and Bluetooth sensors (heart rate, speed and cadence, power meters) and controls smart trainers (Bluetooth FTMS: ERG, resistance and slope). It has structured workouts, FTP tests, training load (fitness, fatigue, form), route navigation with climb details, live tracking for family, crash detection, and goals and trophies for the family. Several riders can share one phone. Rides are saved as standard FIT files. It is a web app today, with an App Store version planned.

**Please tell us about how you would use the API:**
1. Upload: after a rider saves a ride, CrankPulse uploads the FIT file to that rider's TrainingPeaks calendar (only if the rider connected TrainingPeaks and has auto-upload on). Each ride is uploaded once; rides recorded without signal are uploaded when signal comes back.
2. Planned workouts: once a day, and when the rider opens the app, CrankPulse reads the rider's planned workouts for the next 7 days, so the rider can pick today's workout and ride it outdoors or on the smart trainer.
3. Profile and zones: read the rider's FTP, threshold heart rate and zones so CrankPulse's targets match TrainingPeaks.
The rider connects with OAuth and can disconnect at any time. Tokens are kept only on our server (Cloudflare), never on the phone or shown to the rider. We do not share TrainingPeaks data with other riders or anyone else, and we delete it when a rider disconnects.

**Who is your application for?** (tick box) tick **Athletes** only

**Integrations you plan to use:**
- Upload completed workout files to an athlete's TrainingPeaks calendar
- Get planned workouts for athletes up to 7 days in the future
- Get athlete's basic profile and zones information

(Leave the others unticked.)

**Terms of service:** read them, then tick to accept. They say you must keep the keys secret, support your users, not share data without consent, and delete the data if you stop using the API. CrankPulse is set up that way.

---

What happens after approval: TrainingPeaks sends a client id and secret. You add them in Cloudflare as Worker secrets (the same way you added the openrouteservice key), and I build the Connect TrainingPeaks button, auto-upload and planned workouts, then test them on the test site first.
