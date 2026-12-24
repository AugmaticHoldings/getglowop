# AGENTS.md — `assets/`

Shared visual assets for the **marketing site** (the live console has its own assets in `live/static/`).

| File | What it is |
|---|---|
| `eye-3d.js` | Animated eye/brand visual script used on marketing pages. |
| `eye-companion.js` | Companion eye behavior/interactions for the same visual motif. |
| `eye-brand-glow.png` | Brand eye image. |
| `business-isolation.png` | Shareable 2880×1930 graphic of the Business isolation section, shown/downloadable under that section on `/security/tenant-isolation`. |
| `og-default.png` | Default Open Graph / social share image. |
| `supply-chain-water-co2.jpg` | Illustration used on the water/carbon resources content. |
| `logos/` | Simplified provider wordmark SVGs (`microsoft`, `intune`, `ninjaone`, `datto`, `connectwise`, `nable`, `sccm`, `glowops`) used in the homepage "Works with" strip. Text color inherits `currentColor` so they match the theme. |
| `icons/` | Small illustrative SVGs for the homepage: `connect` (plug), `laptop`, `check`, `co2e`, `water`. |

No build step; include from pages with relative/root `/assets/...` paths.
