import { EQUIPMENT_LIST, GYM_PRESETS } from '../data/equipment';
import {
  ActiveWorkout,
  BootstrapPayload,
  EquipmentId,
  ExercisePreference,
  GymProfile,
  PersonalRecordEvent,
  SavedRoutineExercise,
  UserSettings,
} from '../types';

const STORAGE_KEY = 'fitcoach_static_db_v2';

interface StoredAccount {
  id: string;
  email: string;
  passwordHash: string; // Salted PBKDF2 hash — never stored in plaintext
  name: string;
  settings: UserSettings;
  createdAt: number;
  gyms: GymProfile[];
  workouts: BootstrapPayload['workouts'];
  routines: BootstrapPayload['routines'];
  muscleOverrides: BootstrapPayload['muscleOverrides'];
  exercisePreferences: BootstrapPayload['exercisePreferences'];
  bodyMetrics: BootstrapPayload['bodyMetrics'];
  activeWorkout: ActiveWorkout | null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashLocalPassword(password: string, existingSalt?: string): Promise<string> {
  const saltBytes = existingSalt
    ? new Uint8Array((existingSalt.match(/.{1,2}/g) || []).map((h) => parseInt(h, 16)))
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const saltHex = existingSalt || bytesToHex(saltBytes);

  if (globalThis.crypto?.subtle) {
    const enc = new TextEncoder();
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    return `pbkdf2:${saltHex}:${bytesToHex(new Uint8Array(derived))}`;
  }

  // Fallback for non-subtle environments (never plaintext)
  let h = 2166136261;
  const input = `${saltHex}:${password}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv:${saltHex}:${(h >>> 0).toString(16)}`;
}

async function verifyLocalPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 3) return false;
  const [, salt] = parts;
  const recomputed = await hashLocalPassword(password, salt);
  if (recomputed.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < recomputed.length; i++) {
    diff |= recomputed.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function validateStrongPassword(password: string): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

interface LocalDatabase {
  currentUserId: string | null;
  accounts: Record<string, StoredAccount>;
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function readDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.accounts) {
        return parsed as LocalDatabase;
      }
    }
  } catch {
    // ignore storage parse error
  }
  return { currentUserId: null, accounts: {} };
}

function writeDb(db: LocalDatabase) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore quota error
  }
}

function defaultSettings(): UserSettings {
  return {
    unit: 'lb',
    theme: 'dark',
    defaultRestSec: 90,
    soundEnabled: true,
    bodyWeightLb: 175,
    weeklyGoal: 4,
  };
}

function makeDefaultGyms(): GymProfile[] {
  const now = Date.now();
  return [
    {
      id: uid(),
      name: 'Commercial Gym',
      isActive: true,
      equipment: EQUIPMENT_LIST.map((e) => e.id),
      splitPreference: 'fresh_muscles',
      goal: 'hypertrophy',
      experience: 'intermediate',
      durationMin: 45,
      warmupEnabled: true,
      supersetsEnabled: true,
      cardioEnabled: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: uid(),
      name: 'Home Dumbbell Gym',
      isActive: false,
      equipment: [...GYM_PRESETS[1].equipment],
      splitPreference: 'upper_lower' as GymProfile['splitPreference'],
      goal: 'hypertrophy',
      experience: 'intermediate',
      durationMin: 35,
      warmupEnabled: false,
      supersetsEnabled: true,
      cardioEnabled: false,
      createdAt: now + 1,
      updatedAt: now + 1,
    },
  ];
}

function createDemoAccount(): StoredAccount {
  const now = Date.now();
  const HOUR = 3600 * 1000;
  const DAY = 24 * HOUR;
  const gyms = makeDefaultGyms();
  gyms[1].splitPreference = 'upper';
  const commercialId = gyms[0].id;

  const rawWorkouts = [
    {
      hoursAgo: 18,
      title: 'Push — Chest, Shoulders & Triceps',
      splitType: 'push',
      durationSec: 2880,
      rpe: 8,
      notes: 'Bench felt super locked in. Ready to bump +5 lb next week.',
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [
            { isWarmup: true, weight: 95, reps: 8, rpe: 5 },
            { isWarmup: false, weight: 175, reps: 8, rpe: 7.5 },
            { isWarmup: false, weight: 175, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 175, reps: 7, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'incline_dumbbell_press',
          name: 'Incline Dumbbell Press',
          sets: [
            { isWarmup: false, weight: 65, reps: 10, rpe: 7.5 },
            { isWarmup: false, weight: 65, reps: 10, rpe: 8 },
            { isWarmup: false, weight: 65, reps: 9, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'dumbbell_lateral_raise',
          name: 'Dumbbell Lateral Raise',
          sets: [
            { isWarmup: false, weight: 22.5, reps: 14, rpe: 8 },
            { isWarmup: false, weight: 22.5, reps: 13, rpe: 8.5 },
            { isWarmup: false, weight: 22.5, reps: 12, rpe: 9 },
          ],
        },
        {
          exerciseId: 'cable_tricep_pushdown',
          name: 'Cable Tricep Pushdown',
          sets: [
            { isWarmup: false, weight: 65, reps: 12, rpe: 8 },
            { isWarmup: false, weight: 65, reps: 12, rpe: 8.5 },
            { isWarmup: false, weight: 65, reps: 11, rpe: 9 },
          ],
        },
      ],
    },
    {
      hoursAgo: 46,
      title: 'Lower Body — Quads, Glutes & Hamstrings',
      splitType: 'lower',
      durationSec: 3120,
      rpe: 8,
      notes: 'Solid depth on squats, strong RDL hinge.',
      exercises: [
        {
          exerciseId: 'barbell_back_squat',
          name: 'Barbell Back Squat',
          sets: [
            { isWarmup: true, weight: 135, reps: 6, rpe: 5 },
            { isWarmup: false, weight: 225, reps: 6, rpe: 7.5 },
            { isWarmup: false, weight: 225, reps: 6, rpe: 8 },
            { isWarmup: false, weight: 225, reps: 6, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'romanian_deadlift',
          name: 'Barbell Romanian Deadlift',
          sets: [
            { isWarmup: false, weight: 185, reps: 10, rpe: 7.5 },
            { isWarmup: false, weight: 185, reps: 10, rpe: 8 },
            { isWarmup: false, weight: 185, reps: 9, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'bulgarian_split_squat',
          name: 'Bulgarian Split Squat',
          sets: [
            { isWarmup: false, weight: 40, reps: 10, rpe: 8 },
            { isWarmup: false, weight: 40, reps: 10, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'standing_calf_raise',
          name: 'Standing Calf Raise',
          sets: [
            { isWarmup: false, weight: 135, reps: 15, rpe: 8 },
            { isWarmup: false, weight: 135, reps: 15, rpe: 8.5 },
            { isWarmup: false, weight: 135, reps: 14, rpe: 9 },
          ],
        },
      ],
    },
    {
      hoursAgo: 96,
      title: 'Pull — Back, Lats & Biceps',
      splitType: 'pull',
      durationSec: 2760,
      rpe: 7,
      notes: 'Great lat engagement on pulldowns and rows.',
      exercises: [
        {
          exerciseId: 'barbell_bent_over_row',
          name: 'Barbell Bent-Over Row',
          sets: [
            { isWarmup: false, weight: 155, reps: 8, rpe: 7.5 },
            { isWarmup: false, weight: 155, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 155, reps: 8, rpe: 8 },
          ],
        },
        {
          exerciseId: 'lat_pulldown',
          name: 'Wide-Grip Lat Pulldown',
          sets: [
            { isWarmup: false, weight: 135, reps: 10, rpe: 7.5 },
            { isWarmup: false, weight: 135, reps: 10, rpe: 8 },
            { isWarmup: false, weight: 135, reps: 10, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'cable_face_pull',
          name: 'Cable Face Pull',
          sets: [
            { isWarmup: false, weight: 50, reps: 15, rpe: 7.5 },
            { isWarmup: false, weight: 50, reps: 15, rpe: 8 },
            { isWarmup: false, weight: 50, reps: 15, rpe: 8 },
          ],
        },
        {
          exerciseId: 'incline_dumbbell_curl',
          name: 'Incline Dumbbell Curl',
          sets: [
            { isWarmup: false, weight: 30, reps: 12, rpe: 8 },
            { isWarmup: false, weight: 30, reps: 11, rpe: 8.5 },
            { isWarmup: false, weight: 30, reps: 10, rpe: 9 },
          ],
        },
      ],
    },
    {
      hoursAgo: 150,
      title: 'Push — Chest & Shoulders',
      splitType: 'push',
      durationSec: 2700,
      rpe: 8,
      notes: 'Progressive overload on bench press.',
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [
            { isWarmup: false, weight: 170, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 170, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 170, reps: 8, rpe: 8.5 },
          ],
        },
        {
          exerciseId: 'barbell_overhead_press',
          name: 'Barbell Overhead Press',
          sets: [
            { isWarmup: false, weight: 105, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 105, reps: 8, rpe: 8.5 },
            { isWarmup: false, weight: 105, reps: 7, rpe: 9 },
          ],
        },
        {
          exerciseId: 'cable_chest_fly',
          name: 'Cable Chest Fly',
          sets: [
            { isWarmup: false, weight: 35, reps: 12, rpe: 8 },
            { isWarmup: false, weight: 35, reps: 12, rpe: 8.5 },
            { isWarmup: false, weight: 35, reps: 12, rpe: 8.5 },
          ],
        },
      ],
    },
    {
      hoursAgo: 210,
      title: 'Lower Body Strength',
      splitType: 'lower',
      durationSec: 3000,
      rpe: 8,
      notes: 'Hit all reps at 215 lb squat.',
      exercises: [
        {
          exerciseId: 'barbell_back_squat',
          name: 'Barbell Back Squat',
          sets: [
            { isWarmup: false, weight: 215, reps: 6, rpe: 7.5 },
            { isWarmup: false, weight: 215, reps: 6, rpe: 8 },
            { isWarmup: false, weight: 215, reps: 6, rpe: 8 },
          ],
        },
        {
          exerciseId: 'romanian_deadlift',
          name: 'Barbell Romanian Deadlift',
          sets: [
            { isWarmup: false, weight: 175, reps: 10, rpe: 7.5 },
            { isWarmup: false, weight: 175, reps: 10, rpe: 8 },
            { isWarmup: false, weight: 175, reps: 10, rpe: 8 },
          ],
        },
        {
          exerciseId: 'hanging_leg_raise',
          name: 'Hanging Leg Raise',
          sets: [
            { isWarmup: false, weight: 0, reps: 12, rpe: 8 },
            { isWarmup: false, weight: 0, reps: 12, rpe: 8.5 },
            { isWarmup: false, weight: 0, reps: 10, rpe: 9 },
          ],
        },
      ],
    },
    {
      hoursAgo: 280,
      title: 'Pull — Back & Arms',
      splitType: 'pull',
      durationSec: 2640,
      rpe: 7,
      notes: '',
      exercises: [
        {
          exerciseId: 'barbell_bent_over_row',
          name: 'Barbell Bent-Over Row',
          sets: [
            { isWarmup: false, weight: 150, reps: 8, rpe: 7.5 },
            { isWarmup: false, weight: 150, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 150, reps: 8, rpe: 8 },
          ],
        },
        {
          exerciseId: 'pull_up',
          name: 'Pull-Up',
          sets: [
            { isWarmup: false, weight: 0, reps: 9, rpe: 8 },
            { isWarmup: false, weight: 0, reps: 8, rpe: 8.5 },
            { isWarmup: false, weight: 0, reps: 8, rpe: 9 },
          ],
        },
        {
          exerciseId: 'ez_bar_curl',
          name: 'EZ-Bar Bicep Curl',
          sets: [
            { isWarmup: false, weight: 75, reps: 10, rpe: 8 },
            { isWarmup: false, weight: 75, reps: 10, rpe: 8.5 },
            { isWarmup: false, weight: 75, reps: 9, rpe: 9 },
          ],
        },
      ],
    },
    {
      hoursAgo: 350,
      title: 'Push — Foundation',
      splitType: 'push',
      durationSec: 2580,
      rpe: 7,
      notes: '',
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [
            { isWarmup: false, weight: 165, reps: 8, rpe: 7.5 },
            { isWarmup: false, weight: 165, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 165, reps: 8, rpe: 8 },
          ],
        },
        {
          exerciseId: 'barbell_overhead_press',
          name: 'Barbell Overhead Press',
          sets: [
            { isWarmup: false, weight: 100, reps: 8, rpe: 7.5 },
            { isWarmup: false, weight: 100, reps: 8, rpe: 8 },
            { isWarmup: false, weight: 100, reps: 8, rpe: 8.5 },
          ],
        },
      ],
    },
  ];

  const workouts = rawWorkouts.map((w) => {
    const completedAt = now - w.hoursAgo * HOUR;
    let totalVolume = 0;
    let totalSets = 0;
    let totalReps = 0;

    const exercises = w.exercises.map((ex) => ({
      exerciseId: ex.exerciseId,
      name: ex.name,
      sets: ex.sets.map((s) => {
        if (!s.isWarmup) {
          totalVolume += s.weight * s.reps;
          totalSets += 1;
          totalReps += s.reps;
        }
        return {
          id: uid(),
          isWarmup: s.isWarmup,
          weight: s.weight,
          reps: s.reps,
          durationSec: 0,
          rpe: s.rpe,
          completed: true,
        };
      }),
    }));

    return {
      id: uid(),
      gymProfileId: commercialId,
      title: w.title,
      splitType: w.splitType,
      startedAt: completedAt - w.durationSec * 1000,
      completedAt,
      durationSec: w.durationSec,
      totalVolume: Math.round(totalVolume),
      totalSets,
      totalReps,
      perceivedExertion: w.rpe,
      notes: w.notes,
      exercises,
      prs: [],
    };
  });

  const weights = [179.4, 178.8, 178.2, 177.6, 177.1, 176.5, 176.0];
  const bodyMetrics = weights.map((wt, idx) => {
    const dt = new Date(now - (weights.length - 1 - idx) * 3 * DAY);
    return { id: uid(), date: dt.toISOString().slice(0, 10), weightLb: wt };
  });

  return {
    id: 'demo-user',
    email: 'demo@fitcoach.app',
    passwordHash: 'demo-sandbox-only',
    name: 'Alex Rivera',
    settings: { ...defaultSettings(), bodyWeightLb: 176 },
    createdAt: now - 25 * DAY,
    gyms,
    workouts,
    routines: [
      {
        id: uid(),
        name: 'Upper Body Power',
        description: 'Heavy compounds + arm supersets for chest, back & shoulders',
        createdAt: now - 10 * DAY,
        exercises: [
          { exerciseId: 'barbell_bench_press', sets: 4, reps: 6 },
          { exerciseId: 'barbell_bent_over_row', sets: 4, reps: 8 },
          { exerciseId: 'barbell_overhead_press', sets: 3, reps: 8 },
          { exerciseId: 'lat_pulldown', sets: 3, reps: 10 },
          { exerciseId: 'ez_bar_curl', sets: 3, reps: 12, supersetGroup: 'A' },
          { exerciseId: 'cable_tricep_pushdown', sets: 3, reps: 12, supersetGroup: 'A' },
        ],
      },
      {
        id: uid(),
        name: '30-Min Dumbbell Blast',
        description: 'High-efficiency full body dumbbell session for home gym days',
        createdAt: now - 5 * DAY,
        exercises: [
          { exerciseId: 'goblet_squat', sets: 3, reps: 12 },
          { exerciseId: 'incline_dumbbell_press', sets: 3, reps: 10 },
          { exerciseId: 'one_arm_dumbbell_row', sets: 3, reps: 10 },
          { exerciseId: 'dumbbell_romanian_deadlift', sets: 3, reps: 12 },
          { exerciseId: 'dumbbell_lateral_raise', sets: 3, reps: 15 },
        ],
      },
    ],
    muscleOverrides: {},
    exercisePreferences: {},
    bodyMetrics,
    activeWorkout: null,
  };
}

function toBootstrap(acc: StoredAccount): BootstrapPayload {
  return {
    user: {
      id: acc.id,
      email: acc.email,
      name: acc.name,
      settings: acc.settings,
      createdAt: acc.createdAt,
    },
    gyms: acc.gyms,
    workouts: acc.workouts,
    routines: acc.routines,
    muscleOverrides: acc.muscleOverrides,
    exercisePreferences: acc.exercisePreferences,
    bodyMetrics: acc.bodyMetrics,
    activeWorkout: acc.activeWorkout,
    syncedAt: Date.now(),
  };
}

function requireCurrentAccount(db: LocalDatabase): StoredAccount {
  if (!db.currentUserId || !db.accounts[db.currentUserId]) {
    throw new Error('Not signed in');
  }
  return db.accounts[db.currentUserId];
}

export const localStore = {
  getMe: async (): Promise<BootstrapPayload> => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    return toBootstrap(acc);
  },

  loginDemo: async (): Promise<BootstrapPayload> => {
    const db = readDb();
    if (!db.accounts['demo-user']) {
      db.accounts['demo-user'] = createDemoAccount();
    }
    db.currentUserId = 'demo-user';
    writeDb(db);
    return toBootstrap(db.accounts['demo-user']);
  },

  register: async (name: string, email: string, password: string): Promise<BootstrapPayload> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    const pwdErr = validateStrongPassword(password);
    if (pwdErr) {
      throw new Error(pwdErr);
    }
    const db = readDb();
    const exists = Object.values(db.accounts).some((a) => a.email === cleanEmail);
    if (exists) {
      throw new Error('An account with that email already exists.');
    }
    const gyms = makeDefaultGyms();
    gyms[1].splitPreference = 'upper';
    const passwordHash = await hashLocalPassword(password);
    const acc: StoredAccount = {
      id: uid(),
      email: cleanEmail,
      passwordHash,
      name: name.trim().slice(0, 80) || 'Athlete',
      settings: defaultSettings(),
      createdAt: Date.now(),
      gyms,
      workouts: [],
      routines: [],
      muscleOverrides: {},
      exercisePreferences: {},
      bodyMetrics: [],
      activeWorkout: null,
    };
    db.accounts[acc.id] = acc;
    db.currentUserId = acc.id;
    writeDb(db);
    return toBootstrap(acc);
  },

  login: async (email: string, password: string): Promise<BootstrapPayload> => {
    const cleanEmail = email.trim().toLowerCase();
    const db = readDb();
    const acc = Object.values(db.accounts).find((a) => a.email === cleanEmail);
    if (!acc || !(await verifyLocalPassword(password, acc.passwordHash))) {
      throw new Error('Invalid email or password.');
    }
    db.currentUserId = acc.id;
    writeDb(db);
    return toBootstrap(acc);
  },

  logout: async (): Promise<{ ok: boolean }> => {
    const db = readDb();
    db.currentUserId = null;
    writeDb(db);
    return { ok: true };
  },

  updateProfile: async (payload: { name?: string; settings?: Partial<UserSettings> }) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    if (payload.name && payload.name.trim()) acc.name = payload.name.trim();
    if (payload.settings) acc.settings = { ...acc.settings, ...payload.settings };
    writeDb(db);
    return {
      user: {
        id: acc.id,
        email: acc.email,
        name: acc.name,
        settings: acc.settings,
        createdAt: acc.createdAt,
      },
      syncedAt: Date.now(),
    };
  },

  createGym: async (gym: Partial<GymProfile>) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    const now = Date.now();
    acc.gyms = acc.gyms.map((g) => ({ ...g, isActive: false }));
    acc.gyms.push({
      id: uid(),
      name: (gym.name || 'My Gym').trim(),
      isActive: true,
      equipment: (gym.equipment || []) as EquipmentId[],
      splitPreference: gym.splitPreference || 'fresh_muscles',
      goal: gym.goal || 'hypertrophy',
      experience: gym.experience || 'intermediate',
      durationMin: gym.durationMin || 45,
      warmupEnabled: gym.warmupEnabled !== false,
      supersetsEnabled: gym.supersetsEnabled !== false,
      cardioEnabled: Boolean(gym.cardioEnabled),
      createdAt: now,
      updatedAt: now,
    });
    writeDb(db);
    return { gyms: acc.gyms, syncedAt: now };
  },

  updateGym: async (id: string, patch: Partial<GymProfile>) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    const now = Date.now();
    acc.gyms = acc.gyms.map((g) => (g.id === id ? { ...g, ...patch, updatedAt: now } : g));
    writeDb(db);
    return { gyms: acc.gyms, syncedAt: now };
  },

  activateGym: async (id: string) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    acc.gyms = acc.gyms.map((g) => ({ ...g, isActive: g.id === id }));
    writeDb(db);
    return { gyms: acc.gyms, syncedAt: Date.now() };
  },

  deleteGym: async (id: string) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    if (acc.gyms.length <= 1) throw new Error('You must keep at least one gym profile.');
    acc.gyms = acc.gyms.filter((g) => g.id !== id);
    if (!acc.gyms.some((g) => g.isActive) && acc.gyms[0]) acc.gyms[0].isActive = true;
    writeDb(db);
    return { gyms: acc.gyms, syncedAt: Date.now() };
  },

  saveActiveWorkout: async (workout: ActiveWorkout | null) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    acc.activeWorkout = workout;
    writeDb(db);
    return { ok: true, syncedAt: Date.now() };
  },

  logWorkout: async (payload: {
    gymProfileId: string | null;
    title: string;
    splitType: string;
    startedAt: number;
    completedAt: number;
    durationSec: number;
    perceivedExertion: number;
    notes: string;
    exercises: ActiveWorkout['exercises'];
    prs: PersonalRecordEvent[];
    trainedMuscles: string[];
  }): Promise<BootstrapPayload> => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    let totalVolume = 0;
    let totalSets = 0;
    let totalReps = 0;

    const completedExercises = payload.exercises
      .map((ex) => {
        const doneSets = ex.sets.filter((s) => s.completed);
        for (const s of doneSets) {
          if (!s.isWarmup) {
            totalVolume += (s.weight || 0) * (s.reps || 0);
            totalSets += 1;
            totalReps += s.reps || 0;
          }
        }
        return {
          exerciseId: ex.exerciseId,
          name: ex.name,
          supersetGroup: ex.supersetGroup || null,
          sets: doneSets,
        };
      })
      .filter((ex) => ex.sets.length > 0);

    acc.workouts.unshift({
      id: uid(),
      gymProfileId: payload.gymProfileId,
      title: payload.title,
      splitType: payload.splitType,
      startedAt: payload.startedAt,
      completedAt: payload.completedAt,
      durationSec: payload.durationSec,
      totalVolume: Math.round(totalVolume),
      totalSets,
      totalReps,
      perceivedExertion: payload.perceivedExertion,
      notes: payload.notes,
      exercises: completedExercises,
      prs: payload.prs || [],
    });

    acc.activeWorkout = null;
    for (const m of payload.trainedMuscles || []) {
      delete acc.muscleOverrides[m];
    }

    writeDb(db);
    return toBootstrap(acc);
  },

  deleteWorkout: async (id: string): Promise<BootstrapPayload> => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    acc.workouts = acc.workouts.filter((w) => w.id !== id);
    writeDb(db);
    return toBootstrap(acc);
  },

  setMuscleRecovery: async (muscleId: string, recoveryPct: number, reset = false) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    if (reset) {
      delete acc.muscleOverrides[muscleId];
    } else {
      acc.muscleOverrides[muscleId] = { recoveryPct, updatedAt: Date.now() };
    }
    writeDb(db);
    return toBootstrap(acc);
  },

  setExercisePreference: async (exerciseId: string, preference: ExercisePreference) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    if (preference === 'normal') {
      delete acc.exercisePreferences[exerciseId];
    } else {
      acc.exercisePreferences[exerciseId] = preference;
    }
    writeDb(db);
    return toBootstrap(acc);
  },

  saveRoutine: async (name: string, description: string, exercises: SavedRoutineExercise[]) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    acc.routines.unshift({
      id: uid(),
      name,
      description,
      exercises,
      createdAt: Date.now(),
    });
    writeDb(db);
    return toBootstrap(acc);
  },

  deleteRoutine: async (id: string) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    acc.routines = acc.routines.filter((r) => r.id !== id);
    writeDb(db);
    return toBootstrap(acc);
  },

  logBodyWeight: async (weightLb: number, date?: string) => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    const dt = (date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const rounded = Math.round(weightLb * 10) / 10;
    const existing = acc.bodyMetrics.find((m) => m.date === dt);
    if (existing) {
      existing.weightLb = rounded;
    } else {
      acc.bodyMetrics.push({ id: uid(), date: dt, weightLb: rounded });
      acc.bodyMetrics.sort((a, b) => a.date.localeCompare(b.date));
    }
    acc.settings.bodyWeightLb = rounded;
    writeDb(db);
    return toBootstrap(acc);
  },

  exportData: async () => {
    const db = readDb();
    const acc = requireCurrentAccount(db);
    return toBootstrap(acc);
  },
};
