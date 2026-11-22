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

## 3D renders (Bold edition)
`apps/web/public/renders/` holds `dna`, `hourglass`, `tokens`, `cell`, `bottle` and `stethoscope` (.jpg). They are the
preview-size images from the "Dorak · Bold edition" design file (336–600 px). Drop the full-size renders in with the same
names (about 1200 px, light background) and the app uses them; they are blended into the page with `mix-blend-mode:
multiply` and a soft radial mask, so a plain light background works best. Confirm you hold the rights before publishing.
