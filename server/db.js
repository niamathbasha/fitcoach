import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.FITCOACH_DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'fitcoach.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    settings_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gym_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    equipment_json TEXT NOT NULL DEFAULT '[]',
    split_preference TEXT NOT NULL DEFAULT 'fresh_muscles',
    goal TEXT NOT NULL DEFAULT 'hypertrophy',
    experience TEXT NOT NULL DEFAULT 'intermediate',
    duration_min INTEGER NOT NULL DEFAULT 45,
    warmup_enabled INTEGER NOT NULL DEFAULT 1,
    supersets_enabled INTEGER NOT NULL DEFAULT 1,
    cardio_enabled INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workout_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gym_profile_id TEXT,
    title TEXT NOT NULL,
    split_type TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    completed_at INTEGER NOT NULL,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    total_volume REAL NOT NULL DEFAULT 0,
    total_sets INTEGER NOT NULL DEFAULT 0,
    total_reps INTEGER NOT NULL DEFAULT 0,
    perceived_exertion INTEGER NOT NULL DEFAULT 7,
    notes TEXT NOT NULL DEFAULT '',
    exercises_json TEXT NOT NULL DEFAULT '[]',
    prs_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE INDEX IF NOT EXISTS idx_workouts_user_completed
    ON workout_sessions(user_id, completed_at DESC);

  CREATE TABLE IF NOT EXISTS exercise_sets (
    id TEXT PRIMARY KEY,
    workout_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL,
    set_index INTEGER NOT NULL,
    is_warmup INTEGER NOT NULL DEFAULT 0,
    weight REAL NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    rpe REAL NOT NULL DEFAULT 8,
    estimated_1rm REAL NOT NULL DEFAULT 0,
    completed_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sets_user_exercise
    ON exercise_sets(user_id, exercise_id, completed_at DESC);

  CREATE TABLE IF NOT EXISTS saved_routines (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    exercises_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS published_workouts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    split_type TEXT NOT NULL DEFAULT 'full_body',
    difficulty TEXT NOT NULL DEFAULT 'intermediate',
    duration_min INTEGER NOT NULL DEFAULT 45,
    exercises_json TEXT NOT NULL DEFAULT '[]',
    is_published INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT NOT NULL DEFAULT 'Coach',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_published_workouts_live
    ON published_workouts(is_published, created_at DESC);

  CREATE TABLE IF NOT EXISTS muscle_overrides (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    muscle_id TEXT NOT NULL,
    recovery_pct REAL NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, muscle_id)
  );

  CREATE TABLE IF NOT EXISTS exercise_preferences (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL,
    preference TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, exercise_id)
  );

  CREATE TABLE IF NOT EXISTS body_metrics (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recorded_date TEXT NOT NULL,
    weight_lb REAL NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_body_metrics_user_date
    ON body_metrics(user_id, recorded_date);

  CREATE TABLE IF NOT EXISTS active_workouts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    workout_json TEXT,
    updated_at INTEGER NOT NULL
  );
`);

// Safe migration for existing databases created before `role` column was added
const userCols = db.prepare('PRAGMA table_info(users)').all();
if (!userCols.some((c) => c.name === 'role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';");
}

export function getDbPath() {
  return DB_PATH;
}
