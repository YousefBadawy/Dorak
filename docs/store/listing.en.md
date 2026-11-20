# Store listing: English

Paste into Google Play Console (Main store listing) and App Store Connect (App information / version page).
Graphics are in `apps/web/store/` (regenerate with `npm run assets --workspace @dorak/web`).

| Field | Limit | Text |
|---|---|---|
| App name | Play 30 / Apple 30 | dorak: Doctor Queue & Booking |
| Apple subtitle | 30 | Your turn at the clinic, live |
| Play short description | 80 | Book your doctor, wait at home and see your live place in line. |
| Apple promotional text | 170 | Book a time range with your doctor, stay home, and come in when it’s your turn. Live place in line, reminders before your turn, and your family’s health file in one place. |
| Apple keywords | 100 | doctor,clinic,booking,queue,appointment,waiting room,egypt,pediatrician,turn,medical,health |
| Category | | Play: Medical · Apple: Medical (secondary: Health & Fitness) |
| Content rating | | Everyone / 4+ (no user-to-user content, no ads) |
| Contact email | | [support@your-domain] |
| Privacy policy URL | | https://[your-domain]/#privacy |
| Account deletion URL (Play) | | https://[your-domain]/#delete-account |
| Support URL (Apple) | | https://[your-domain]/ |

## Full description (Play 4000 / Apple 4000)

Skip the waiting room.

dorak lets you book your doctor for a time range, wait comfortably at home, and come in when it’s your turn. Your place in line updates live, and we message you before you need to leave.

**Book in seconds**
• Find your doctor and choose a time range that suits you
• Say what the visit is for (new problem, follow-up, test results, procedure) so the doctor can plan
• Book for yourself or for your children and parents

**Know exactly when to go**
• See how many patients are ahead of you and your estimated time, live
• Get a message about 30 minutes before your turn: “Will you make it?”
• Running late? Push yourself back with one tap, up to twice per visit
• If the doctor is running late, you’ll know before you leave home

**Your family’s health file**
• Allergies, conditions and medications, seen by the doctor you book
• Family members with their own details
• Visit history and papers in one place

**Works on WhatsApp too**
Not everyone in the family uses apps. Clinics on dorak can take bookings and send updates on WhatsApp in Arabic or English.

**Private by design**
Other patients only see token numbers, never your name. Your health details are shared only with the clinic you book. No ads, no tracking. Delete your account any time from your profile.

dorak is a booking and queue tool. It does not give medical advice and is not for emergencies; in an emergency call 123.

## What’s new (first release)

First release: book a time range, live place in line, reminders before your turn, family health file.

## Screenshots to capture

Phone 6.7" (Apple 1290×2796) and Play phone (1080×1920 or larger), 4–8 each:
1. Home with the live “patients ahead” card
2. Booking: visit type and time ranges
3. My visit: place in line and “Will you make it?”
4. Profile: allergies and family
5. Clinic finder

Take them from a release build against a test clinic with sample patients; never real patient data.

## App review notes (Apple) / testing instructions (Play)

Sign-in uses a one-time code sent to the phone. For review, use the demo account:
phone **[REVIEW PHONE, e.g. +201000000099]**, code **[FIXED REVIEW CODE]**.
(Set up as described in docs/RELEASE.md → “Store review account”.)
The demo clinic “[REVIEW CLINIC NAME]” has open booking ranges every day.
