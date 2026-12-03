import crypto from 'node:crypto';
import express from 'express';
import { db } from './db.js';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  getUserFromRequest,
  hashPassword,
  requireAuth,
  safeJsonParse,
  setSessionCookie,
  verifyPassword,
} from './auth.js';
import { createDefaultGymsForUser, ensureDemoAccount } from './seedDemo.js';

export const router = express.Router();

function formatGym(row) {
  return {
    id: row.id,
    name: row.name,
    isActive: Boolean(row.is_active),
    equipment: safeJsonParse(row.equipment_json, []),
    splitPreference: row.split_preference,
    goal: row.goal,
    experience: row.experience,
    durationMin: row.duration_min,
    warmupEnabled: Boolean(row.warmup_enabled),
    supersetsEnabled: Boolean(row.supersets_enabled),
    cardioEnabled: Boolean(row.cardio_enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatWorkout(row) {
  return {
    id: row.id,
    gymProfileId: row.gym_profile_id,
    title: row.title,
    splitType: row.split_type,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationSec: row.duration_sec,
    totalVolume: row.total_volume,
    totalSets: row.total_sets,
    totalReps: row.total_reps,
    perceivedExertion: row.perceived_exertion,
    notes: row.notes,
    exercises: safeJsonParse(row.exercises_json, []),
    prs: safeJsonParse(row.prs_json, []),
  };
}

function getBootstrapData(userId) {
  const userRow = db
    .prepare('SELECT id, email, name, settings_json, created_at FROM users WHERE id = ?')
    .get(userId);

  if (!userRow) return null;

  const gyms = db
    .prepare('SELECT * FROM gym_profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId)
    .map(formatGym);

  const workouts = db
    .prepare('SELECT * FROM workout_sessions WHERE user_id = ? ORDER BY completed_at DESC LIMIT 200')
    .all(userId)
    .map(formatWorkout);

  const routines = db
    .prepare('SELECT * FROM saved_routines WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId)
    .map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      exercises: safeJsonParse(r.exercises_json, []),
      createdAt: r.created_at,
    }));

  const muscleOverridesRows = db
    .prepare('SELECT muscle_id, recovery_pct, updated_at FROM muscle_overrides WHERE user_id = ?')
    .all(userId);
  const muscleOverrides = {};
  for (const row of muscleOverridesRows) {
    muscleOverrides[row.muscle_id] = {
      recoveryPct: row.recovery_pct,
      updatedAt: row.updated_at,
    };
  }

  const prefRows = db
    .prepare('SELECT exercise_id, preference FROM exercise_preferences WHERE user_id = ?')
    .all(userId);
  const exercisePreferences = {};
  for (const row of prefRows) {
    exercisePreferences[row.exercise_id] = row.preference;
  }

  const bodyMetrics = db
    .prepare('SELECT id, recorded_date, weight_lb FROM body_metrics WHERE user_id = ? ORDER BY recorded_date ASC')
    .all(userId)
    .map((m) => ({
      id: m.id,
      date: m.recorded_date,
      weightLb: m.weight_lb,
    }));

  const activeRow = db
    .prepare('SELECT workout_json, updated_at FROM active_workouts WHERE user_id = ?')
    .get(userId);

  const defaultSettings = {
    unit: 'lb',
    theme: 'dark',
    defaultRestSec: 90,
    soundEnabled: true,
    bodyWeightLb: 175,
    weeklyGoal: 4,
  };

  return {
    user: {
      id: userRow.id,
      email: userRow.email,
      name: userRow.name,
      settings: { ...defaultSettings, ...safeJsonParse(userRow.settings_json, {}) },
      createdAt: userRow.created_at,
    },
    gyms,
    workouts,
    routines,
    muscleOverrides,
    exercisePreferences,
    bodyMetrics,
    activeWorkout: activeRow?.workout_json ? safeJsonParse(activeRow.workout_json, null) : null,
    syncedAt: Date.now(),
  };
}

function epley1RM(weight, reps) {
  if (!weight || weight <= 0 || !reps || reps <= 0) return 0;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

// ---------- AUTH ----------
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: Date.now() });
});

router.post('/auth/register', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const name = String(req.body?.name || '').trim() || 'Athlete';

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  const userId = crypto.randomUUID();
  const now = Date.now();
  const initialSettings = {
    unit: 'lb',
    theme: 'dark',
    defaultRestSec: 90,
    soundEnabled: true,
    bodyWeightLb: 170,
    weeklyGoal: 4,
  };

  db.prepare(
    'INSERT INTO users (id, email, password_hash, name, settings_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, email, hashPassword(password), name, JSON.stringify(initialSettings), now);

  createDefaultGymsForUser(userId);

  const session = createSession(userId);
  setSessionCookie(res, session.token);
  res.status(201).json(getBootstrapData(userId));
});

router.post('/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const session = createSession(row.id);
  setSessionCookie(res, session.token);
  res.json(getBootstrapData(row.id));
});

router.post('/auth/demo', (_req, res) => {
  const demoUserId = ensureDemoAccount();
  const session = createSession(demoUserId);
  setSessionCookie(res, session.token);
  res.json(getBootstrapData(demoUserId));
});

router.post('/auth/logout', (req, res) => {
  const user = getUserFromRequest(req);
  if (user?.token) {
    deleteSession(user.token);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/auth/me', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  res.json(getBootstrapData(user.id));
});

// ---------- BOOTSTRAP & PROFILE ----------
router.get('/bootstrap', requireAuth, (req, res) => {
  res.json(getBootstrapData(req.user.id));
});

router.put('/profile', requireAuth, (req, res) => {
  const current = db.prepare('SELECT name, settings_json FROM users WHERE id = ?').get(req.user.id);
  const mergedSettings = {
    ...safeJsonParse(current.settings_json, {}),
    ...(req.body?.settings || {}),
  };
  const nextName = typeof req.body?.name === 'string' && req.body.name.trim()
    ? req.body.name.trim()
    : current.name;

  db.prepare('UPDATE users SET name = ?, settings_json = ? WHERE id = ?').run(
    nextName,
    JSON.stringify(mergedSettings),
    req.user.id
  );

  res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      name: nextName,
      settings: mergedSettings,
      createdAt: req.user.createdAt,
    },
    syncedAt: Date.now(),
  });
});

// ---------- GYM PROFILES ----------
router.post('/gyms', requireAuth, (req, res) => {
  const now = Date.now();
  const id = crypto.randomUUID();
  const b = req.body || {};
  const makeActive = b.isActive !== false;

  if (makeActive) {
    db.prepare('UPDATE gym_profiles SET is_active = 0 WHERE user_id = ?').run(req.user.id);
  }

  db.prepare(`
    INSERT INTO gym_profiles (
      id, user_id, name, is_active, equipment_json, split_preference,
      goal, experience, duration_min, warmup_enabled, supersets_enabled,
      cardio_enabled, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.user.id,
    String(b.name || 'My Gym').trim(),
    makeActive ? 1 : 0,
    JSON.stringify(Array.isArray(b.equipment) ? b.equipment : []),
    String(b.splitPreference || 'fresh_muscles'),
    String(b.goal || 'hypertrophy'),
    String(b.experience || 'intermediate'),
    Number(b.durationMin) || 45,
    b.warmupEnabled === false ? 0 : 1,
    b.supersetsEnabled === false ? 0 : 1,
    b.cardioEnabled ? 1 : 0,
    now,
    now
  );

  const gyms = db
    .prepare('SELECT * FROM gym_profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user.id)
    .map(formatGym);

  res.status(201).json({ gyms, syncedAt: now });
});

router.put('/gyms/:id', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM gym_profiles WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Gym profile not found' });

  const b = req.body || {};
  const now = Date.now();

  db.prepare(`
    UPDATE gym_profiles
    SET name = ?, equipment_json = ?, split_preference = ?, goal = ?,
        experience = ?, duration_min = ?, warmup_enabled = ?,
        supersets_enabled = ?, cardio_enabled = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    b.name !== undefined ? String(b.name).trim() || existing.name : existing.name,
    b.equipment !== undefined ? JSON.stringify(b.equipment) : existing.equipment_json,
    b.splitPreference !== undefined ? String(b.splitPreference) : existing.split_preference,
    b.goal !== undefined ? String(b.goal) : existing.goal,
    b.experience !== undefined ? String(b.experience) : existing.experience,
    b.durationMin !== undefined ? Number(b.durationMin) || 45 : existing.duration_min,
    b.warmupEnabled !== undefined ? (b.warmupEnabled ? 1 : 0) : existing.warmup_enabled,
    b.supersetsEnabled !== undefined ? (b.supersetsEnabled ? 1 : 0) : existing.supersets_enabled,
    b.cardioEnabled !== undefined ? (b.cardioEnabled ? 1 : 0) : existing.cardio_enabled,
    now,
    req.params.id,
    req.user.id
  );

  const gyms = db
    .prepare('SELECT * FROM gym_profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user.id)
    .map(formatGym);

  res.json({ gyms, syncedAt: now });
});

router.post('/gyms/:id/activate', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id FROM gym_profiles WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Gym profile not found' });

  db.prepare('UPDATE gym_profiles SET is_active = 0 WHERE user_id = ?').run(req.user.id);
  db.prepare('UPDATE gym_profiles SET is_active = 1 WHERE id = ? AND user_id = ?').run(
    req.params.id,
    req.user.id
  );

  const gyms = db
    .prepare('SELECT * FROM gym_profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user.id)
    .map(formatGym);

  res.json({ gyms, syncedAt: Date.now() });
});

router.delete('/gyms/:id', requireAuth, (req, res) => {
  const all = db
    .prepare('SELECT id, is_active FROM gym_profiles WHERE user_id = ?')
    .all(req.user.id);
  if (all.length <= 1) {
    return res.status(400).json({ error: 'You must keep at least one gym profile.' });
  }

  db.prepare('DELETE FROM gym_profiles WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);

  const remaining = db
    .prepare('SELECT * FROM gym_profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user.id);
  if (!remaining.some((g) => g.is_active) && remaining.length > 0) {
    db.prepare('UPDATE gym_profiles SET is_active = 1 WHERE id = ?').run(remaining[0].id);
    remaining[0].is_active = 1;
  }

  res.json({ gyms: remaining.map(formatGym), syncedAt: Date.now() });
});

// ---------- WORKOUTS & ACTIVE SESSION ----------
router.put('/active-workout', requireAuth, (req, res) => {
  const now = Date.now();
  const workout = req.body?.workout ?? null;
  db.prepare(`
    INSERT INTO active_workouts (user_id, workout_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET workout_json = excluded.workout_json, updated_at = excluded.updated_at
  `).run(req.user.id, workout ? JSON.stringify(workout) : null, now);
  res.json({ ok: true, syncedAt: now });
});

router.post('/workouts', requireAuth, (req, res) => {
  const b = req.body || {};
  const exercises = Array.isArray(b.exercises) ? b.exercises : [];
  const workoutId = crypto.randomUUID();
  const completedAt = Number(b.completedAt) || Date.now();
  const durationSec = Math.max(60, Number(b.durationSec) || 1800);
  const startedAt = Number(b.startedAt) || completedAt - durationSec * 1000;

  let totalVolume = 0;
  let totalSets = 0;
  let totalReps = 0;

  const insertSet = db.prepare(`
    INSERT INTO exercise_sets (
      id, workout_id, user_id, exercise_id, set_index, is_warmup,
      weight, reps, duration_sec, rpe, estimated_1rm, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const completedExercises = [];

  for (const ex of exercises) {
    const doneSets = (ex.sets || []).filter((s) => s.completed);
    if (!doneSets.length) continue;

    for (const s of doneSets) {
      const wt = Number(s.weight) || 0;
      const reps = Number(s.reps) || 0;
      if (!s.isWarmup) {
        totalVolume += wt * reps;
        totalSets += 1;
        totalReps += reps;
      }
    }

    completedExercises.push({
      exerciseId: ex.exerciseId,
      name: ex.name,
      supersetGroup: ex.supersetGroup || null,
      sets: doneSets.map((s) => ({
        id: s.id || crypto.randomUUID(),
        isWarmup: Boolean(s.isWarmup),
        weight: Number(s.weight) || 0,
        reps: Number(s.reps) || 0,
        durationSec: Number(s.durationSec) || 0,
        rpe: Number(s.rpe) || 8,
        completed: true,
      })),
    });
  }

  db.prepare(`
    INSERT INTO workout_sessions (
      id, user_id, gym_profile_id, title, split_type, started_at, completed_at,
      duration_sec, total_volume, total_sets, total_reps, perceived_exertion,
      notes, exercises_json, prs_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    workoutId,
    req.user.id,
    b.gymProfileId || null,
    String(b.title || 'Strength Workout'),
    String(b.splitType || 'fresh_muscles'),
    startedAt,
    completedAt,
    durationSec,
    Math.round(totalVolume),
    totalSets,
    totalReps,
    Number(b.perceivedExertion) || 7,
    String(b.notes || ''),
    JSON.stringify(completedExercises),
    JSON.stringify(Array.isArray(b.prs) ? b.prs : [])
  );

  for (const ex of completedExercises) {
    ex.sets.forEach((s, idx) => {
      insertSet.run(
        crypto.randomUUID(),
        workoutId,
        req.user.id,
        ex.exerciseId,
        idx,
        s.isWarmup ? 1 : 0,
        s.weight,
        s.reps,
        s.durationSec,
        s.rpe,
        epley1RM(s.weight, s.reps),
        completedAt
      );
    });
  }

  // Clear active workout after completion
  db.prepare('DELETE FROM active_workouts WHERE user_id = ?').run(req.user.id);

  // Clear outdated muscle overrides for muscles trained in this workout if provided
  if (Array.isArray(b.trainedMuscles)) {
    const delOverride = db.prepare(
      'DELETE FROM muscle_overrides WHERE user_id = ? AND muscle_id = ?'
    );
    for (const m of b.trainedMuscles) {
      delOverride.run(req.user.id, String(m));
    }
  }

  res.status(201).json(getBootstrapData(req.user.id));
});

router.delete('/workouts/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM workout_sessions WHERE id = ? AND user_id = ?').run(
    req.params.id,
    req.user.id
  );
  res.json(getBootstrapData(req.user.id));
});

// ---------- RECOVERY OVERRIDES ----------
router.put('/recovery/:muscleId', requireAuth, (req, res) => {
  const muscleId = String(req.params.muscleId);
  const recoveryPct = Math.max(0, Math.min(100, Number(req.body?.recoveryPct ?? 100)));
  const now = Date.now();

  if (req.body?.reset) {
    db.prepare('DELETE FROM muscle_overrides WHERE user_id = ? AND muscle_id = ?').run(
      req.user.id,
      muscleId
    );
  } else {
    db.prepare(`
      INSERT INTO muscle_overrides (user_id, muscle_id, recovery_pct, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, muscle_id) DO UPDATE SET recovery_pct = excluded.recovery_pct, updated_at = excluded.updated_at
    `).run(req.user.id, muscleId, recoveryPct, now);
  }

  res.json(getBootstrapData(req.user.id));
});

// ---------- EXERCISE PREFERENCES (MORE / LESS / EXCLUDE) ----------
router.put('/exercise-preferences/:exerciseId', requireAuth, (req, res) => {
  const exerciseId = String(req.params.exerciseId);
  const preference = String(req.body?.preference || 'normal');
  const now = Date.now();

  if (preference === 'normal') {
    db.prepare('DELETE FROM exercise_preferences WHERE user_id = ? AND exercise_id = ?').run(
      req.user.id,
      exerciseId
    );
  } else {
    db.prepare(`
      INSERT INTO exercise_preferences (user_id, exercise_id, preference, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, exercise_id) DO UPDATE SET preference = excluded.preference, updated_at = excluded.updated_at
    `).run(req.user.id, exerciseId, preference, now);
  }

  res.json(getBootstrapData(req.user.id));
});

// ---------- SAVED ROUTINES ----------
router.post('/routines', requireAuth, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Routine name is required' });

  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare(
    'INSERT INTO saved_routines (id, user_id, name, description, exercises_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    req.user.id,
    name,
    String(b.description || ''),
    JSON.stringify(Array.isArray(b.exercises) ? b.exercises : []),
    now
  );

  res.status(201).json(getBootstrapData(req.user.id));
});

router.delete('/routines/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM saved_routines WHERE id = ? AND user_id = ?').run(
    req.params.id,
    req.user.id
  );
  res.json(getBootstrapData(req.user.id));
});

// ---------- BODY METRICS ----------
router.post('/body-metrics', requireAuth, (req, res) => {
  const weightLb = Number(req.body?.weightLb);
  if (!weightLb || weightLb < 40 || weightLb > 900) {
    return res.status(400).json({ error: 'Please enter a valid body weight.' });
  }
  const date = String(req.body?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const now = Date.now();

  db.prepare(`
    INSERT INTO body_metrics (id, user_id, recorded_date, weight_lb, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, recorded_date) DO UPDATE SET weight_lb = excluded.weight_lb
  `).run(crypto.randomUUID(), req.user.id, date, Math.round(weightLb * 10) / 10, now);

  // Also update user's latest bodyWeightLb in settings
  const current = db.prepare('SELECT settings_json FROM users WHERE id = ?').get(req.user.id);
  const settings = { ...safeJsonParse(current.settings_json, {}), bodyWeightLb: Math.round(weightLb * 10) / 10 };
  db.prepare('UPDATE users SET settings_json = ? WHERE id = ?').run(
    JSON.stringify(settings),
    req.user.id
  );

  res.status(201).json(getBootstrapData(req.user.id));
});

// ---------- EXPORT ----------
router.get('/export', requireAuth, (req, res) => {
  const data = getBootstrapData(req.user.id);
  res.json(data);
});
