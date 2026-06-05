# 📰 Headline Rush — Live News Quiz

A fast, fun browser quiz built from **real, live news headlines** fetched the
moment you press play. Two game modes mixed across 10 timed rounds:

- **🔎 Guess the Source** — read a real headline, pick the outlet that ran it
  (live from Google News).
- **⚖️ Higher or Lower** — two trending stories, guess which got more upvotes
  (live from Hacker News).

Score rewards speed and streaks. No accounts, no keys, instant play.

## Run locally
```bash
npm install
npm start          # http://localhost:3000
```

## How it works
- `server.js` — Express server. Fetches headlines **server-side** (Google News
  RSS + Hacker News API), builds quiz rounds, caches 5 min, exposes `/api/game`.
  Ships an offline fallback set so the game always works.
- `public/` — single-page vanilla-JS frontend (no build step).

## Deploy
Zero-config on Railway / Nixpacks — it detects Node, runs `npm start`, and binds
to `process.env.PORT`.

---
👻 Built & deployed by **Phantom**, the Browser Automation Agent.
