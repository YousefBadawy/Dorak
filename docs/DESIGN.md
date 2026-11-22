# Dorak design system (patient app)

A light, clinical health-tech look: lavender-white glass over a royal-blue accent, navy type, and slow,
calm motion. Everything is SVG and CSS (no 3D engine), so the phone app stays small and fast.

## Colour
| Token | Value | Use |
|---|---|---|
| `--accent` / `--mint` | `#2457f5` | Buttons, active states, chart lines, key words in titles |
| `--mint-ink` | `#1d47d6` | Accent text on white |
| `--mint-soft` | `#e7edff` | Tinted backgrounds, active tab |
| `--text` | `#0c1633` | Navy body and titles |
| `--muted` | `#5a6788` | Secondary text |
| Page | `#eef2f9 → #e5ebf6` with a lavender glow top-right | Background |
| Status | green `#22c55e`, amber `#f59e0b`, red `#ef4444` | Normal / watch / alert only |

Blue panels (vitals, your-turn card, doctor cards) use `#3a6bff → #2457f5 → #1d47d6` with faint 135° stripes.

## Type
System font (SF Pro on iPhone, Inter elsewhere, Readex Pro for Arabic). Titles: regular navy with the key
words in blue (`<h1 class="ap-title ap-title-xl">Health <b>Status</b></h1>`). Numbers use tabular figures (`.num`).

## Surfaces
- `.glass-card`: frosted white (blur 16px), 24px radius, white hairline border.
- `.ap-card`: solid white card, 26px radius.
- `.hx-glass`: frosted reading card that floats over an illustration.

## Components (`apps/web/src/lib/viz.tsx`)
| Component | What it is |
|---|---|
| `ScoreRing` | Circular indicator that fills and counts up |
| `AreaTrend` | Area chart; the line draws itself, the latest value sits in a bubble |
| `MiniWave` | Small trend wave for tiles (ghost wave when there is no data) |
| `AnatomyHeart` | Translucent heart with a glowing core; beats at the patient's last heart rate |
| `DnaHelix` | Glass DNA that rotates (welcome screen) |
| `InsightOrb` | Glowing orb; spins faster while insights load |
| `Segmented` | Pill switch with a sliding thumb (Live / Trends, Week / Month / Year) |

Screen widgets live in `surfaces/Insights.tsx` (`HealthScoreCard`, `OverviewTiles`, `InsightsCard`, `TrendsView`).
The logic behind them is pure and tested in `packages/core/src/health.ts`.

## Motion rules
- Entrances: spring pop-in (`ap-pop-in`, ~600ms), staggered 60–90ms per item.
- Data: lines draw in ~1.3s, numbers count up in 0.9s, bars rise from the bottom.
- Ambient loops are slow (3–20s): heart beat, orbit rings, DNA rotation, breathing glow.
- Never animate layout while the user reads; no bouncing text.
- Every animation is switched off under `prefers-reduced-motion`.

## Content rules
- Real data only. Empty states invite the first reading instead of showing sample numbers.
- Insights are a guide from the patient's own readings, never a diagnosis; urgent ones say to seek care.
- Every screen works in Arabic (RTL) and English.
