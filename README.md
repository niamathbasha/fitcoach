# FitCoach — Fitbod-Inspired Strength & Recovery App

FitCoach is an installable full-stack Progressive Web App (React + TypeScript + Vite) with **Supabase Cloud Sync** (or optional Node/Express + SQLite backend) and automatic offline/local fallback.

## Key Features
- **16-Muscle Recovery Heatmap**: Interactive Front & Back SVG anatomy diagram computing real-time recovery % from primary/secondary muscle volume, RPE intensity, and recovery decay curves—with manual recovery overrides and 1-click **Train Fresh**.
- **Smart Workout Generator & Progressive Overload**: Generates workouts for *Fresh Muscle Groups*, *Push/Pull/Legs*, *Upper/Lower*, *Full Body*, or custom-picked muscles. Recommends weights & reps via double progression, auto warm-up sets, supersets, live Epley 1RM & PR detection, and ranked exercise swaps.
- **Multi-Gym Profiles & 24-Item Equipment Checklist**: Switch effortlessly between Commercial Gym, Home Dumbbell Gym, Garage Barbell Gym, or Travel Bodyweight setups.
- **110+ Exercise Library & Live Logger**: Step-by-step form instructions, coaching cues, historical 1RM progression charts, More/Less/Exclude generator preferences, visual Barbell Plate Calculator (`lb` / `kg`), RPE logging, and auto-starting Rest Timer.
- **Cloud Accounts & Cross-Device Sync**: Powered by **Supabase Auth + PostgreSQL (RLS)** on GitHub Pages (\$0/month), or the built-in Node/Express + SQLite backend when self-hosted.

---

## Launch Free (\$0/month) on GitHub Pages + Supabase (3 Minutes)

1. **Create a free Supabase project** at [supabase.com](https://supabase.com).
2. **Run the database schema**:
   - In Supabase Dashboard → **SQL Editor** → **New query**
   - Copy and run the entire contents of [`supabase/schema.sql`](./supabase/schema.sql).
3. *(Optional for instant signups without email verification)*:
   - In Supabase Dashboard → **Authentication** → **Providers** → **Email** → toggle off **Confirm email** (or leave it on to require email confirmation).
4. **Add your Supabase keys to GitHub Actions**:
   - In Supabase Dashboard → **Project Settings** → **API**, copy your **Project URL** and **anon public key**.
   - In GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **Variables** (or **Secrets**), add:
     - `VITE_SUPABASE_URL`
     - `VITE_SUPABASE_ANON_KEY`
5. **Deploy**: Trigger **Actions → Test & Deploy to GitHub Pages → Run workflow** (or push to `main`).
6. **View all registered users & workouts**: Open **Supabase Dashboard → Authentication → Users** or **Table Editor → `profiles` / `workout_sessions`**.

---

## Running Locally
```bash
npm install
npm test      # Run Vitest unit & backend API tests
npm run dev   # Starts Express API (:3001) + Vite dev server (:5173)
```
To test against Supabase locally, copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
