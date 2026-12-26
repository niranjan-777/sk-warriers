# SKUCET Volt Clash 3D — 1v1 Online Multiplayer Fighting Game

True 3D animated browser-based 1v1 online multiplayer fighting game built with **Three.js / React Three Fiber (WebGL)**, **React**, **TypeScript**, and **Node.js + Socket.io**, styled with crisp PBR materials and real-time shadows for mid-range mobile and desktop browsers.

## Architecture

- `/app` — React + Vite + Three.js / React Three Fiber client
  - `/` — Exclusive Online 1v1 Lobby (6-character room codes + WhatsApp invite link), live 3D Character/Stage Select, seamless endless 1v1 combat arena with slow-motion KO cinematics, mobile horizontal landscape lock, safe-area touch controls, and Web Audio bass-boost pipeline.
  - `/dev-admin` — PIN-protected Developer CMS (`ADMIN_PIN`, default `4400`) for live-editing branding, banners, stages, weapons, Rayalaseema slang, fighters, stats, outfit colors, `.glb` character/head uploads with interactive 3D preview, and custom `.mp3/.wav` or AI TTS voice lines.
- `/server` — Authoritative 60Hz Socket.io room server, REST CMS APIs, Multer upload storage (`/uploads`), JSON persistence (`/data`), and ElevenLabs / Google Cloud TTS proxy hooks.

## Quick Start

```bash
# Install dependencies (if needed)
cd server && npm install
cd ../app && npm install

# Build production bundle
cd app && npm run build
cd ../server && npm run build

# Start unified server (serves API, Socket.io, uploads, and built frontend on :3001)
cd server && node dist/index.js
```

Open:
- Game Arena: `http://localhost:3001`
- Hidden Developer CMS: `http://localhost:3001/dev-admin` (Default PIN: `4400`)

### Development Mode (Hot Reload)
Run in two terminals:
1. `cd server && npm run dev` (port `3001`)
2. `cd app && npm run dev` (port `5173`, proxied to `:3001`)

## Controls
- **Desktop:** `A / D` (or Arrow keys) Move • `W / Space` Jump • `S / I` Block • `J` Light Attack • `K` Heavy Attack • `L` 440V Surge Special • `Shift / U` Dash • `E` Emote / Slang Wheel
- **Mobile Landscape:** Bottom-left touch pad (Move / Jump / Block) • Bottom-right action cluster (Light / Heavy / Dash / glowing 440V Special)

## Optional Environment Variables (`/server/.env`)
- `PORT=3001`
- `ADMIN_PIN=4400`
- `ELEVENLABS_API_KEY=...` (optional cloud TTS override)
- `GOOGLE_TTS_API_KEY=...` (optional Indian-English `en-IN-Neural2` TTS override)

When no cloud TTS key is configured, the client smoothly falls back to a bass-boosted Indian-accented Web Speech API voice pipeline (`120 Hz` low-shelf + compressor).
