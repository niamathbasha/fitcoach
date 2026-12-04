import crypto from 'node:crypto';
import express from 'express';
import { db } from './db.js';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  getUserFromRequest,
  hashPassword,
  isConfiguredAdminEmail,
  requireAdmin,
  requireAuth,
  revokeOtherSessions,
  safeJsonParse,
  setSessionCookie,
  verifyAgainstDummy,
  verifyPassword,
} from './auth.js';
import {
  createRateLimiter,
  sanitizeText,
  validateEmail,
  validatePassword,
} from './security.js';
import { createDefaultGymsForUser, ensureDemoAccount } from './seedDemo.js';

export const router = express.Router();

const VALID_MUSCLES = new Set([
  'chest',
  'shoulders',
  'biceps',
  'forearms',
  'abs',
  'upper_back',
  'lats',
  'lower_back',
  'traps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'adductors',
  'abductors',
]);

const VALID_PREFS = new Set(['normal', 'more', 'less', 'exclude']);
const VALID_SPLITS = new Set([
  'fresh_muscles',
  'push',
  'pull',
  'legs',
  'upper',
  'lower',
  'full_body',
  'custom',
]);
const VALID_GOALS = new Set(['hypertrophy', 'strength', 'muscle_tone', 'athletic', 'weight_loss']);
const VALID_LEVELS = new Set(['beginner', 'intermediate', 'advanced']);

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.FITCOACH_AUTH_RATE_LIMIT) || 15,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const apiRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: Number(process.env.FITCOACH_API_RATE_LIMIT) || 240,
  message: 'Rate limit exceeded. Please slow down.',
});

router.use(apiRateLimit);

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

function formatPublishedWorkout(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    splitType: row.split_type || 'full_body',
    difficulty: row.difficulty || 'intermediate',
    durationMin: Number(row.duration_min) || 45,
    exercises: safeJsonParse(row.exercises_json, []),
    isPublished: Boolean(row.is_published),
    createdBy: row.created_by || null,
    createdByName: row.created_by_name || 'Coach',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getPublishedWorkoutsForRole(isAdmin) {
  const sql = isAdmin
    ? 'SELECT * FROM published_workouts ORDER BY created_at DESC'
    : 'SELECT * FROM published_workouts WHERE is_published = 1 ORDER BY created_at DESC';
  return db.prepare(sql).all().map(formatPublishedWorkout);
}

function getBootstrapData(userId) {
  const userRow = db
    .prepare('SELECT id, email, name, role, settings_json, created_at FROM users WHERE id = ?')
    .get(userId);

  if (!userRow) return null;
  const role = userRow.role === 'admin' ? 'admin' : 'user';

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

  const publishedWorkouts = getPublishedWorkoutsForRole(role === 'admin');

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
    .prepare(
      'SELECT id, recorded_date, weight_lb FROM body_metrics WHERE user_id = ? ORDER BY recorded_date ASC'
    )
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
      role,
      settings: { ...defaultSettings, ...safeJsonParse(userRow.settings_json, {}) },
      createdAt: userRow.created_at,
    },
    gyms,
    workouts,
    routines,
    publishedWorkouts,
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

function sanitizeSettingsPatch(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  if (raw.unit === 'lb' || raw.unit === 'kg') out.unit = raw.unit;
  if (raw.theme === 'dark' || raw.theme === 'light') out.theme = raw.theme;
  if (typeof raw.soundEnabled === 'boolean') out.soundEnabled = raw.soundEnabled;
  if (typeof raw.defaultRestSec === 'number' && raw.defaultRestSec >= 15 && raw.defaultRestSec <= 300) {
    out.defaultRestSec = Math.round(raw.defaultRestSec);
  }
  if (typeof raw.bodyWeightLb === 'number' && raw.bodyWeightLb >= 40 && raw.bodyWeightLb <= 900) {
    out.bodyWeightLb = Math.round(raw.bodyWeightLb * 10) / 10;
  }
  if (typeof raw.weeklyGoal === 'number' && raw.weeklyGoal >= 1 && raw.weeklyGoal <= 7) {
    out.weeklyGoal = Math.round(raw.weeklyGoal);
  }
  return out;
}

// ---------- AUTH ----------
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: Date.now() });
});

router.post('/auth/register', authRateLimit, (req, res) => {
  const email = sanitizeText(req.body?.email, 254).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const name = sanitizeText(req.body?.name, 80) || 'Athlete';

  if (!validateEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ error: passwordError });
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

  const role = isConfiguredAdminEmail(email) ? 'admin' : 'user';
  db.prepare(
    'INSERT INTO users (id, email, password_hash, name, role, settings_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(userId, email, hashPassword(password), name, role, JSON.stringify(initialSettings), now);

  createDefaultGymsForUser(userId);

  const session = createSession(userId);
  setSessionCookie(req, res, session.token);
  res.status(201).json(getBootstrapData(userId));
});

router.post('/auth/login', authRateLimit, (req, res) => {
  const email = sanitizeText(req.body?.email, 254).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password || password.length > 128) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row) {
    // Keep response timing constant when user does not exist
    verifyAgainstDummy(password);
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (!verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  // Promote configured ADMIN_EMAILS automatically on login
  if (isConfiguredAdminEmail(email) && row.role !== 'admin') {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(row.id);
  }

  const session = createSession(row.id);
  setSessionCookie(req, res, session.token);
  res.json(getBootstrapData(row.id));
});

router.post('/auth/change-password', authRateLimit, requireAuth, (req, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const pwdErr = validatePassword(newPassword);
  if (pwdErr) {
    return res.status(400).json({ error: pwdErr });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    req.user.id
  );
  // Revoke all other active sessions after a password change
  revokeOtherSessions(req.user.id, req.user.token);
  res.json({ ok: true });
});

router.post('/auth/demo', (_req, res) => {
  const demoUserId = ensureDemoAccount();
  const session = createSession(demoUserId);
  setSessionCookie(_req, res, session.token);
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

router.delete('/account', requireAuth, (req, res) => {
  if (req.user.email === 'demo@fitcoach.app') {
    return res.status(400).json({ error: 'Demo account cannot be deleted.' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------- BOOTSTRAP & PROFILE ----------
router.get('/bootstrap', requireAuth, (req, res) => {
  res.json(getBootstrapData(req.user.id));
});

router.put('/profile', requireAuth, (req, res) => {
  const current = db.prepare('SELECT name, role, settings_json FROM users WHERE id = ?').get(req.user.id);
  const mergedSettings = {
    ...safeJsonParse(current.settings_json, {}),
    ...sanitizeSettingsPatch(req.body?.settings),
  };
  const cleanName = sanitizeText(req.body?.name, 80);
  const nextName = cleanName || current.name;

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
      role: current.role === 'admin' ? 'admin' : 'user',
      settings: mergedSettings,
      createdAt: req.user.createdAt,
    },
    syncedAt: Date.now(),
  });
});

// ---------- GYM PROFILES ----------
router.post('/gyms', requireAuth, (req, res) => {
  const existingCount = db
    .prepare('SELECT COUNT(*) as c FROM gym_profiles WHERE user_id = ?')
    .get(req.user.id);
  if (existingCount && existingCount.c >= 20) {
    return res.status(400).json({ error: 'Maximum of 20 gym profiles reached.' });
  }

  const now = Date.now();
  const id = crypto.randomUUID();
  const b = req.body || {};
  const makeActive = b.isActive !== false;
  const equipment = Array.isArray(b.equipment)
    ? b.equipment.filter((x) => typeof x === 'string').slice(0, 50)
    : [];
  const split = VALID_SPLITS.has(b.splitPreference) ? b.splitPreference : 'fresh_muscles';
  const goal = VALID_GOALS.has(b.goal) ? b.goal : 'hypertrophy';
  const experience = VALID_LEVELS.has(b.experience) ? b.experience : 'intermediate';
  const durationMin = Math.max(10, Math.min(240, Number(b.durationMin) || 45));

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
    sanitizeText(b.name, 80) || 'My Gym',
    makeActive ? 1 : 0,
    JSON.stringify(equipment),
    split,
    goal,
    experience,
    durationMin,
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
  const nextName = b.name !== undefined ? sanitizeText(b.name, 80) || existing.name : existing.name;
  const nextEquipment = Array.isArray(b.equipment)
    ? JSON.stringify(b.equipment.filter((x) => typeof x === 'string').slice(0, 50))
    : existing.equipment_json;
  const nextSplit =
    b.splitPreference !== undefined && VALID_SPLITS.has(b.splitPreference)
      ? b.splitPreference
      : existing.split_preference;
  const nextGoal =
    b.goal !== undefined && VALID_GOALS.has(b.goal) ? b.goal : existing.goal;
  const nextExp =
    b.experience !== undefined && VALID_LEVELS.has(b.experience)
      ? b.experience
      : existing.experience;
  const nextDur =
    b.durationMin !== undefined
      ? Math.max(10, Math.min(240, Number(b.durationMin) || 45))
      : existing.duration_min;

  db.prepare(`
    UPDATE gym_profiles
    SET name = ?, equipment_json = ?, split_preference = ?, goal = ?,
        experience = ?, duration_min = ?, warmup_enabled = ?,
        supersets_enabled = ?, cardio_enabled = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    nextName,
    nextEquipment,
    nextSplit,
    nextGoal,
    nextExp,
    nextDur,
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
  const rawExercises = Array.isArray(b.exercises) ? b.exercises.slice(0, 40) : [];
  const notes = sanitizeText(b.notes, 2000);
  const title = sanitizeText(b.title, 120) || 'Strength Workout';
  const splitType = sanitizeText(b.splitType, 40) || 'fresh_muscles';

  const workoutId = crypto.randomUUID();
  const completedAt = Number(b.completedAt) || Date.now();
  const durationSec = Math.max(60, Math.min(86400, Number(b.durationSec) || 1800));
  const startedAt = Number(b.startedAt) || completedAt - durationSec * 1000;
  const rpeOverall = Math.max(1, Math.min(10, Math.round(Number(b.perceivedExertion) || 7)));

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

  for (const ex of rawExercises) {
    const doneSets = (Array.isArray(ex.sets) ? ex.sets : [])
      .slice(0, 30)
      .filter((s) => s && s.completed);
    if (!doneSets.length) continue;

    const cleanSets = doneSets.map((s) => {
      const wt = Math.max(0, Math.min(2500, Number(s.weight) || 0));
      const reps = Math.max(0, Math.min(1000, Math.round(Number(s.reps) || 0)));
      const dur = Math.max(0, Math.min(7200, Math.round(Number(s.durationSec) || 0)));
      const rpe = Math.max(1, Math.min(10, Number(s.rpe) || 8));
      const isWarmup = Boolean(s.isWarmup);
      if (!isWarmup) {
        totalVolume += wt * reps;
        totalSets += 1;
        totalReps += reps;
      }
      return {
        id: sanitizeText(s.id, 64) || crypto.randomUUID(),
        isWarmup,
        weight: wt,
        reps,
        durationSec: dur,
        rpe,
        completed: true,
      };
    });

    completedExercises.push({
      exerciseId: sanitizeText(ex.exerciseId, 80),
      name: sanitizeText(ex.name, 100),
      supersetGroup: ex.supersetGroup ? sanitizeText(ex.supersetGroup, 8) : null,
      sets: cleanSets,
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
    b.gymProfileId ? sanitizeText(b.gymProfileId, 64) : null,
    title,
    splitType,
    startedAt,
    completedAt,
    durationSec,
    Math.round(totalVolume),
    totalSets,
    totalReps,
    rpeOverall,
    notes,
    JSON.stringify(completedExercises),
    JSON.stringify(Array.isArray(b.prs) ? b.prs.slice(0, 40) : [])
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

  db.prepare('DELETE FROM active_workouts WHERE user_id = ?').run(req.user.id);

  if (Array.isArray(b.trainedMuscles)) {
    const delOverride = db.prepare(
      'DELETE FROM muscle_overrides WHERE user_id = ? AND muscle_id = ?'
    );
    for (const m of b.trainedMuscles) {
      if (VALID_MUSCLES.has(m)) delOverride.run(req.user.id, m);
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
  if (!VALID_MUSCLES.has(muscleId)) {
    return res.status(400).json({ error: 'Invalid muscle group.' });
  }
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
  const exerciseId = sanitizeText(req.params.exerciseId, 80);
  const preference = String(req.body?.preference || 'normal');
  if (!exerciseId || !VALID_PREFS.has(preference)) {
    return res.status(400).json({ error: 'Invalid exercise preference.' });
  }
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
  const name = sanitizeText(b.name, 80);
  if (!name) return res.status(400).json({ error: 'Routine name is required' });

  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare(
    'INSERT INTO saved_routines (id, user_id, name, description, exercises_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    req.user.id,
    name,
    sanitizeText(b.description, 240),
    JSON.stringify(Array.isArray(b.exercises) ? b.exercises.slice(0, 40) : []),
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
  if (!Number.isFinite(weightLb) || weightLb < 40 || weightLb > 900) {
    return res.status(400).json({ error: 'Please enter a valid body weight (40–900 lb).' });
  }
  const rawDate = sanitizeText(req.body?.date, 10) || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD).' });
  }
  const now = Date.now();

  db.prepare(`
    INSERT INTO body_metrics (id, user_id, recorded_date, weight_lb, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, recorded_date) DO UPDATE SET weight_lb = excluded.weight_lb
  `).run(crypto.randomUUID(), req.user.id, rawDate, Math.round(weightLb * 10) / 10, now);

  const current = db.prepare('SELECT settings_json FROM users WHERE id = ?').get(req.user.id);
  const settings = {
    ...safeJsonParse(current.settings_json, {}),
    bodyWeightLb: Math.round(weightLb * 10) / 10,
  };
  db.prepare('UPDATE users SET settings_json = ? WHERE id = ?').run(
    JSON.stringify(settings),
    req.user.id
  );

  res.status(201).json(getBootstrapData(req.user.id));
});

// ---------- EXPORT & IMPORT ----------
router.get('/export', requireAuth, (req, res) => {
  const data = getBootstrapData(req.user.id);
  res.json(data);
});

router.post('/import', requireAuth, (req, res) => {
  const b = req.body || {};

  if (Array.isArray(b.workouts)) {
    const existing = new Set(
      db
        .prepare('SELECT completed_at FROM workout_sessions WHERE user_id = ?')
        .all(req.user.id)
        .map((r) => Number(r.completed_at))
    );
    const ins = db.prepare(`
      INSERT INTO workout_sessions (
        id, user_id, gym_profile_id, title, split_type, started_at, completed_at,
        duration_sec, total_volume, total_sets, total_reps, perceived_exertion,
        notes, exercises_json, prs_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const w of b.workouts.slice(0, 100)) {
      if (!w || !w.completedAt || existing.has(Number(w.completedAt))) continue;
      const completedAt = Number(w.completedAt);
      const durationSec = Math.max(60, Math.min(86400, Number(w.durationSec) || 1800));
      ins.run(
        crypto.randomUUID(),
        req.user.id,
        null,
        sanitizeText(w.title, 120) || 'Imported Workout',
        sanitizeText(w.splitType, 40) || 'custom',
        Number(w.startedAt) || completedAt - durationSec * 1000,
        completedAt,
        durationSec,
        Math.max(0, Number(w.totalVolume) || 0),
        Math.max(0, Number(w.totalSets) || 0),
        Math.max(0, Number(w.totalReps) || 0),
        Math.max(1, Math.min(10, Number(w.perceivedExertion) || 7)),
        sanitizeText(w.notes, 2000),
        JSON.stringify(Array.isArray(w.exercises) ? w.exercises.slice(0, 40) : []),
        JSON.stringify(Array.isArray(w.prs) ? w.prs.slice(0, 40) : [])
      );
      existing.add(completedAt);
    }
  }

  if (Array.isArray(b.routines)) {
    const existingNames = new Set(
      db
        .prepare('SELECT name FROM saved_routines WHERE user_id = ?')
        .all(req.user.id)
        .map((r) => String(r.name).toLowerCase())
    );
    const insRt = db.prepare(
      'INSERT INTO saved_routines (id, user_id, name, description, exercises_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const r of b.routines.slice(0, 50)) {
      const nm = sanitizeText(r?.name, 80);
      if (!nm || existingNames.has(nm.toLowerCase())) continue;
      insRt.run(
        crypto.randomUUID(),
        req.user.id,
        nm,
        sanitizeText(r?.description, 240),
        JSON.stringify(sanitizeRoutineExercises(r?.exercises)),
        Number(r?.createdAt) || Date.now()
      );
      existingNames.add(nm.toLowerCase());
    }
  }

  if (Array.isArray(b.bodyMetrics)) {
    const insBw = db.prepare(`
      INSERT INTO body_metrics (id, user_id, recorded_date, weight_lb, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, recorded_date) DO UPDATE SET weight_lb = excluded.weight_lb
    `);
    for (const m of b.bodyMetrics.slice(0, 200)) {
      const dt = sanitizeText(m?.date, 10);
      const wt = Number(m?.weightLb);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || !Number.isFinite(wt) || wt < 40 || wt > 900) continue;
      insBw.run(crypto.randomUUID(), req.user.id, dt, Math.round(wt * 10) / 10, Date.now());
    }
  }

  res.json(getBootstrapData(req.user.id));
});

// ---------- PUBLISHED WORKOUTS (SHARED LIBRARY FOR ALL USERS) ----------
router.get('/published-workouts', requireAuth, (req, res) => {
  res.json({
    publishedWorkouts: getPublishedWorkoutsForRole(req.user.role === 'admin'),
    syncedAt: Date.now(),
  });
});

function sanitizeRoutineExercises(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .filter((item) => item && typeof item.exerciseId === 'string' && item.exerciseId.trim())
    .map((item) => ({
      exerciseId: sanitizeText(item.exerciseId, 80),
      sets: Math.max(1, Math.min(12, Math.round(Number(item.sets) || 3))),
      reps: Math.max(1, Math.min(200, Math.round(Number(item.reps) || 10))),
      supersetGroup: item.supersetGroup ? sanitizeText(item.supersetGroup, 4) : null,
    }));
}

// ---------- ADMIN PORTAL ROUTES (STRICTLY ADMIN-ONLY) ----------
router.post('/admin/workouts', requireAdmin, (req, res) => {
  const b = req.body || {};
  const title = sanitizeText(b.title, 100);
  if (!title) {
    return res.status(400).json({ error: 'Workout title is required.' });
  }
  const exercises = sanitizeRoutineExercises(b.exercises);
  if (exercises.length === 0) {
    return res.status(400).json({ error: 'Add at least one exercise to publish a workout.' });
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const splitType = VALID_SPLITS.has(b.splitType) ? b.splitType : 'full_body';
  const difficulty = VALID_LEVELS.has(b.difficulty) ? b.difficulty : 'intermediate';
  const durationMin = Math.max(10, Math.min(240, Math.round(Number(b.durationMin) || 45)));
  const isPublished = b.isPublished === false ? 0 : 1;

  db.prepare(`
    INSERT INTO published_workouts (
      id, title, description, split_type, difficulty, duration_min,
      exercises_json, is_published, created_by, created_by_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    title,
    sanitizeText(b.description, 300),
    splitType,
    difficulty,
    durationMin,
    JSON.stringify(exercises),
    isPublished,
    req.user.id,
    sanitizeText(req.user.name, 80) || 'Coach',
    now,
    now
  );

  res.status(201).json({
    publishedWorkouts: getPublishedWorkoutsForRole(true),
    syncedAt: now,
  });
});

router.put('/admin/workouts/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM published_workouts WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Published workout not found.' });
  }

  const b = req.body || {};
  const now = Date.now();
  const nextTitle = b.title !== undefined ? sanitizeText(b.title, 100) || existing.title : existing.title;
  const nextDesc =
    b.description !== undefined ? sanitizeText(b.description, 300) : existing.description;
  const nextSplit =
    b.splitType !== undefined && VALID_SPLITS.has(b.splitType) ? b.splitType : existing.split_type;
  const nextDiff =
    b.difficulty !== undefined && VALID_LEVELS.has(b.difficulty)
      ? b.difficulty
      : existing.difficulty;
  const nextDur =
    b.durationMin !== undefined
      ? Math.max(10, Math.min(240, Math.round(Number(b.durationMin) || 45)))
      : existing.duration_min;
  const nextExercises =
    b.exercises !== undefined
      ? JSON.stringify(sanitizeRoutineExercises(b.exercises))
      : existing.exercises_json;
  const nextPublished =
    b.isPublished !== undefined ? (b.isPublished ? 1 : 0) : existing.is_published;

  db.prepare(`
    UPDATE published_workouts
    SET title = ?, description = ?, split_type = ?, difficulty = ?, duration_min = ?,
        exercises_json = ?, is_published = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextTitle,
    nextDesc,
    nextSplit,
    nextDiff,
    nextDur,
    nextExercises,
    nextPublished,
    now,
    req.params.id
  );

  res.json({
    publishedWorkouts: getPublishedWorkoutsForRole(true),
    syncedAt: now,
  });
});

router.delete('/admin/workouts/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM published_workouts WHERE id = ?').run(req.params.id);
  res.json({
    publishedWorkouts: getPublishedWorkoutsForRole(true),
    syncedAt: Date.now(),
  });
});

router.get('/admin/users', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.created_at, COUNT(w.id) AS workout_count
       FROM users u
       LEFT JOIN workout_sessions w ON w.user_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at DESC`
    )
    .all();

  res.json({
    users: rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role === 'admin' ? 'admin' : 'user',
      workoutCount: Number(r.workout_count) || 0,
      createdAt: r.created_at,
    })),
    syncedAt: Date.now(),
  });
});

router.put('/admin/users/:id/role', requireAdmin, (req, res) => {
  const nextRole = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'user' ? 'user' : null;
  if (!nextRole) {
    return res.status(400).json({ error: 'Role must be "user" or "admin".' });
  }
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.params.id);
  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (target.role === 'admin' && nextRole === 'user') {
    const adminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get();
    if (adminCount && adminCount.c <= 1) {
      return res.status(400).json({ error: 'Cannot demote the last remaining admin.' });
    }
  }

  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, target.id);

  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.created_at, COUNT(w.id) AS workout_count
       FROM users u
       LEFT JOIN workout_sessions w ON w.user_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at DESC`
    )
    .all();

  res.json({
    users: rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role === 'admin' ? 'admin' : 'user',
      workoutCount: Number(r.workout_count) || 0,
      createdAt: r.created_at,
    })),
    syncedAt: Date.now(),
  });
});
