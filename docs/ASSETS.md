# Photos and artwork

The app ships with its own drawings (SVG, made for Dorak). A licensed picture dropped into the same folder
replaces a drawing automatically; nothing breaks when a file is missing.

| Drawing (bundled) | Replace with | Where it shows | Suggested size |
|---|---|---|---|
| `apps/web/public/art/home.svg` (heart with heartbeat) | `art/home.png` | Patient home, beside "How are you feeling today?" | 600 × 600, transparent |
| `apps/web/public/art/lungs.svg` (lungs with airways) | `art/lungs.png` | Health tab, behind the three frosted reading cards | 700 × 700, transparent |
| `apps/web/public/art/health.svg` (glass DNA helix) | — | Kept for marketing and store screenshots | — |
| `apps/web/public/doctors/doctor.svg` (illustrated doctor) | a photo, set in Admin → clinic → Doctor photo (`/doctors/<name>.jpg` or an https URL) | Doctor cards when the doctor has no photo | 800 × 1000, face near the top |

The sign-in screen uses a drawn silk ribbon (`SilkWave` in `apps/web/src/lib/ui.tsx`) instead of a picture.
`art/login.svg` is kept for store screenshots and marketing.

Only add pictures you have the rights to use in a published app (written permission or a licence that covers app stores).
Keep the originals' licence notes next to the files or in this document, and update the store listings' screenshots after adding them.


## Licensed photos in use

| File | Where it shows | Licence |
|---|---|---|
| `apps/web/public/photos/book-doctor.jpg` | Patient home, "See your doctor" booking card (only when the clinic has no doctor photo; shown without a name) | Licence obtained by the owner, 2026-11-23. Keep the licence document with the company records. |
| `apps/web/public/photos/video-visit.jpg` (+ `.webp`) | Patient home, "Video visit" card (whole picture, uncropped) | Provided by the owner, 2026-11-23; confirm the licence covers app use and keep it with the company records. |
| `apps/web/public/photos/video-doctor.jpg` | Patient home, "Video visit" card | Licence obtained by the owner, 2026-11-23. Keep the licence document with the company records. |

To swap either photo, replace the file with the same name; no code change is needed.
