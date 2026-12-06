# Space Tracker (`slothworks.studio`)

Interactive 3D Solar System Observatory tracking international scientific space missions, space stations, telescopes, rovers, orbiters, comets, and asteroids using Three.js and a unified, bot-maintainable JSON catalog.

## Features

- **Detailed 3D Solar System (Three.js)**: Procedurally textured planets, Earth clouds + atmospheric Fresnel glow shaders, Saturn & Uranus multi-band rings, animated Sun corona, Milky Way starfield, Main Asteroid Belt, and Kuiper Belt.
- **International Scientific Catalog**: Active, en-route, planned, and historic missions from **NASA, ESA, CNSA (China), JAXA (Japan), ISRO (India), MBRSC (UAE), KARI (South Korea), Roscosmos (Russia), CSA, CNES, and DLR** — plus natural small bodies (**1P/Halley, 67P, 101955 Bennu, 99942 Apophis, 16 Psyche, 1 Ceres**).
- **Translucent Glassmorphic HUD**:
  - Collapsible **Mission Catalog** with typo-tolerant **fuzzy search** (`/`), nation/agency pills, class/status filters, and multi-criteria sorting.
  - **Mission Quick-Detail Overlay** showing launch provider, vehicle, date, scientific objectives, expected lifetime progress, live AU & light-time telemetry, and clickable mini-timeline.
  - **Timeline Scrubber (1977–2035)** with playback speeds, reverse mode, `LIVE` snap, and milestone pips.
  - **Quick Views Bar** including **Top-Down Ecliptic North** (`T`) framing any tracked object, plus `Overview`, `Inner`, `Outer`, `Interstellar`, `Earth–Moon & L2`, `Mars Fleet`, and `Orrery / True AU` scale toggle.
- **Dedicated Mission Dossier Template (`#/mission/<id>`)**: Shared rich page for every mission/object with a full Launch-to-Disposition interactive timeline, hardware & instrument chips, orbital parameters, external identifiers, and JSON schema inspector.

## Local Development

Zero external build step required (Three.js r172 is vendored in `vendor/three/`):

```bash
node scripts/dev-server.mjs
# Open http://127.0.0.1:4173
```

## Unified Data Model & Live NASA JPL Horizons Sync

All tracked entities conform to `schema/tracked-object.schema.json` and live in `data/catalog.json`. Five ephemeris models are supported: `keplerian`, `planetocentric`, `lagrange`, `surface`, and `trajectory`.

```bash
# Validate catalog schema & verify finite 3D ephemeris coordinates
node scripts/validate-catalog.mjs

# Refresh osculating orbital elements directly from NASA JPL Horizons REST API
node scripts/sync-horizons.mjs

# Run orbital mechanics, fuzzy search, and Horizons parser unit tests
node --test scripts/test-ephemeris.mjs
```

## Cloudflare Workers Deployment (`space.slothworks.studio`)

Configured via `wrangler.toml` using Cloudflare Workers Static Assets (free tier) with `/api/horizons` routed to `cloudflare/horizons-proxy-worker.js` and bound to custom domain `space.slothworks.studio`:

```bash
npm run build
npm run deploy
```
