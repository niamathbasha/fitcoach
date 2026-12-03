# FitCoach — Fitbod-Inspired Full-Stack Strength & Recovery App

FitCoach is an installable full-stack Progressive Web App (React + TypeScript + Vite + Express + SQLite) designed around Fitbod's signature adaptive training workflow.

## Key Features
- **16-Muscle Recovery Heatmap**: Interactive Front & Back SVG anatomy diagram computing real-time recovery % from primary/secondary muscle volume, RPE intensity, and recovery decay curves—with manual recovery overrides and 1-click "Train Fresh Muscles".
- **Smart Workout Generator & Progressive Overload**: Generates workouts for *Fresh Muscle Groups*, *Push/Pull/Legs*, *Upper/Lower*, *Full Body*, or custom-picked muscles. Automatically recommends next-session weights and reps using double progression, warm-up sets, superset pairing, live Epley 1RM & PR detection, and ranked exercise swaps.
- **Multi-Gym Profiles & 24-Item Equipment Checklist**: Switch effortlessly between Commercial Gym, Home Dumbbell Gym, Garage Barbell Gym, or Travel Bodyweight setups.
- **110+ Exercise Library & Live Logger**: Step-by-step form instructions, coaching cues, historical 1RM progression charts, More/Less/Exclude generator preferences, visual Barbell Plate Calculator (`lb` / `kg`), RPE logging, and customizable auto-starting Rest Timer.
- **User Accounts & Cloud Database Sync**: Email/password authentication (scrypt + httpOnly sessions) backed by SQLite (`data/fitcoach.db`), syncing workouts, PRs, gyms, routines, recovery overrides, and active in-progress sessions across devices. Includes a 1-click **Demo Account** preloaded with 3 weeks of realistic training history.

## Running Locally
```bash
npm install
npm run dev
```
- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://localhost:3001`

## Production Build & Start
```bash
npm run build
npm start
```
The Express server serves both `/api/*` and the production PWA from `dist/` on `PORT` (default `3001`). Set `FITCOACH_DATA_DIR` to persist `fitcoach.db` on a mounted volume (e.g., Render, Railway, Fly.io, or Docker).
