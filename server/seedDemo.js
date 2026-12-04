import crypto from 'node:crypto';
import { db } from './db.js';
import { hashPassword } from './auth.js';

export const FULL_GYM_EQUIPMENT = [
  'barbell',
  'dumbbells',
  'kettlebells',
  'ez_bar',
  'flat_bench',
  'incline_bench',
  'squat_rack',
  'pullup_bar',
  'dip_bars',
  'cable_machine',
  'lat_pulldown',
  'leg_press',
  'leg_extension',
  'leg_curl',
  'smith_machine',
  'pec_deck',
  'chest_press_machine',
  'seated_row_machine',
  'calf_machine',
  'resistance_bands',
  'ab_wheel',
  'rowing_machine',
  'treadmill',
  'stationary_bike',
];

export const HOME_GYM_EQUIPMENT = [
  'dumbbells',
  'kettlebells',
  'flat_bench',
  'incline_bench',
  'pullup_bar',
  'resistance_bands',
  'ab_wheel',
];

export function createDefaultGymsForUser(userId) {
  const now = Date.now();
  const commercialId = crypto.randomUUID();
  const homeId = crypto.randomUUID();

  const stmt = db.prepare(`
    INSERT INTO gym_profiles (
      id, user_id, name, is_active, equipment_json, split_preference,
      goal, experience, duration_min, warmup_enabled, supersets_enabled,
      cardio_enabled, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    commercialId,
    userId,
    'Commercial Gym',
    1,
    JSON.stringify(FULL_GYM_EQUIPMENT),
    'fresh_muscles',
    'hypertrophy',
    'intermediate',
    45,
    1,
    1,
    0,
    now,
    now
  );

  stmt.run(
    homeId,
    userId,
    'Home Dumbbell Gym',
    0,
    JSON.stringify(HOME_GYM_EQUIPMENT),
    'upper_lower',
    'hypertrophy',
    'intermediate',
    35,
    0,
    1,
    0,
    now,
    now
  );

  return { commercialId, homeId };
}

function epley1RM(weight, reps) {
  if (!weight || weight <= 0 || !reps || reps <= 0) return 0;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export function ensureSeedPublishedWorkouts(authorId, authorName = 'Coach Alex') {
  const existing = db.prepare('SELECT COUNT(*) as c FROM published_workouts').get();
  if (existing && existing.c > 0) return;

  const now = Date.now();
  const stmt = db.prepare(`
    INSERT INTO published_workouts (
      id, title, description, split_type, difficulty, duration_min,
      exercises_json, is_published, created_by, created_by_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    crypto.randomUUID(),
    'Coach Hypertrophy Push',
    'High-volume chest, shoulder & tricep builder with an arm-finisher superset.',
    'push',
    'intermediate',
    45,
    JSON.stringify([
      { exerciseId: 'barbell_bench_press', sets: 4, reps: 8 },
      { exerciseId: 'incline_dumbbell_press', sets: 3, reps: 10 },
      { exerciseId: 'seated_dumbbell_shoulder_press', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell_lateral_raise', sets: 3, reps: 14, supersetGroup: 'A' },
      { exerciseId: 'cable_tricep_pushdown', sets: 3, reps: 12, supersetGroup: 'A' },
    ]),
    1,
    authorId || null,
    authorName,
    now - 86400000 * 3,
    now - 86400000 * 3
  );

  stmt.run(
    crypto.randomUUID(),
    'Athletic Lower Body Power',
    'Balanced quad, hamstring & glute strength session with unilateral stability work.',
    'legs',
    'intermediate',
    50,
    JSON.stringify([
      { exerciseId: 'barbell_back_squat', sets: 4, reps: 6 },
      { exerciseId: 'romanian_deadlift', sets: 3, reps: 10 },
      { exerciseId: 'bulgarian_split_squat', sets: 3, reps: 10 },
      { exerciseId: 'lying_leg_curl', sets: 3, reps: 12, supersetGroup: 'A' },
      { exerciseId: 'standing_calf_raise', sets: 3, reps: 15, supersetGroup: 'A' },
    ]),
    1,
    authorId || null,
    authorName,
    now - 86400000 * 2,
    now - 86400000 * 2
  );
}

export function ensureDemoAccount() {
  const email = 'demo@fitcoach.app';
  const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
  if (existing) {
    if (existing.role !== 'admin') {
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
    }
    const cnt = db
      .prepare('SELECT COUNT(*) as c FROM workout_sessions WHERE user_id = ?')
      .get(existing.id);
    if (cnt && cnt.c > 0) {
      ensureSeedPublishedWorkouts(existing.id, 'Alex Rivera');
      return existing.id;
    }
    // Partial seed cleanup
    db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
  }

  const userId = crypto.randomUUID();
  const now = Date.now();
  const settings = {
    unit: 'lb',
    theme: 'dark',
    defaultRestSec: 90,
    soundEnabled: true,
    bodyWeightLb: 176,
    weeklyGoal: 4,
  };

  db.prepare(
    "INSERT INTO users (id, email, password_hash, name, role, settings_json, created_at) VALUES (?, ?, ?, ?, 'admin', ?, ?)"
  ).run(userId, email, hashPassword('fitcoach123'), 'Alex Rivera', JSON.stringify(settings), now - 86400000 * 25);

  ensureSeedPublishedWorkouts(userId, 'Alex Rivera');

  const { commercialId } = createDefaultGymsForUser(userId);

  const HOUR = 3600 * 1000;
  const DAY = 24 * HOUR;

  const sampleWorkouts = [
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

  const insertWorkout = db.prepare(`
    INSERT INTO workout_sessions (
      id, user_id, gym_profile_id, title, split_type, started_at, completed_at,
      duration_sec, total_volume, total_sets, total_reps, perceived_exertion,
      notes, exercises_json, prs_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSet = db.prepare(`
    INSERT INTO exercise_sets (
      id, workout_id, user_id, exercise_id, set_index, is_warmup,
      weight, reps, duration_sec, rpe, estimated_1rm, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const w of sampleWorkouts) {
    const workoutId = crypto.randomUUID();
    const completedAt = now - w.hoursAgo * HOUR;
    const startedAt = completedAt - w.durationSec * 1000;
    let totalVolume = 0;
    let totalSets = 0;
    let totalReps = 0;

    const pendingSetRows = [];
    const formattedExercises = w.exercises.map((ex) => {
      const sets = ex.sets.map((s, idx) => {
        const est1rm = epley1RM(s.weight, s.reps);
        if (!s.isWarmup) {
          totalVolume += s.weight * s.reps;
          totalSets += 1;
          totalReps += s.reps;
        }
        pendingSetRows.push([
          crypto.randomUUID(),
          workoutId,
          userId,
          ex.exerciseId,
          idx,
          s.isWarmup ? 1 : 0,
          s.weight,
          s.reps,
          0,
          s.rpe,
          est1rm,
          completedAt,
        ]);
        return {
          id: crypto.randomUUID(),
          isWarmup: s.isWarmup,
          weight: s.weight,
          reps: s.reps,
          durationSec: 0,
          rpe: s.rpe,
          completed: true,
        };
      });
      return {
        exerciseId: ex.exerciseId,
        name: ex.name,
        sets,
      };
    });

    insertWorkout.run(
      workoutId,
      userId,
      commercialId,
      w.title,
      w.splitType,
      startedAt,
      completedAt,
      w.durationSec,
      Math.round(totalVolume),
      totalSets,
      totalReps,
      w.rpe,
      w.notes,
      JSON.stringify(formattedExercises),
      JSON.stringify([])
    );

    for (const row of pendingSetRows) {
      insertSet.run(...row);
    }
  }

  // Saved routines
  const insertRoutine = db.prepare(
    'INSERT INTO saved_routines (id, user_id, name, description, exercises_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertRoutine.run(
    crypto.randomUUID(),
    userId,
    'Upper Body Power',
    'Heavy compounds + arm supersets for chest, back & shoulders',
    JSON.stringify([
      { exerciseId: 'barbell_bench_press', sets: 4, reps: 6 },
      { exerciseId: 'barbell_bent_over_row', sets: 4, reps: 8 },
      { exerciseId: 'barbell_overhead_press', sets: 3, reps: 8 },
      { exerciseId: 'lat_pulldown', sets: 3, reps: 10 },
      { exerciseId: 'ez_bar_curl', sets: 3, reps: 12, supersetGroup: 'A' },
      { exerciseId: 'cable_tricep_pushdown', sets: 3, reps: 12, supersetGroup: 'A' },
    ]),
    now - DAY * 10
  );
  insertRoutine.run(
    crypto.randomUUID(),
    userId,
    '30-Min Dumbbell Blast',
    'High-efficiency full body dumbbell session for home gym days',
    JSON.stringify([
      { exerciseId: 'goblet_squat', sets: 3, reps: 12 },
      { exerciseId: 'incline_dumbbell_press', sets: 3, reps: 10 },
      { exerciseId: 'one_arm_dumbbell_row', sets: 3, reps: 10 },
      { exerciseId: 'dumbbell_romanian_deadlift', sets: 3, reps: 12 },
      { exerciseId: 'dumbbell_lateral_raise', sets: 3, reps: 15 },
    ]),
    now - DAY * 5
  );

  // Body weight trend
  const bwStmt = db.prepare(
    'INSERT OR REPLACE INTO body_metrics (id, user_id, recorded_date, weight_lb, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const weights = [179.4, 178.8, 178.2, 177.6, 177.1, 176.5, 176.0];
  weights.forEach((wt, idx) => {
    const dt = new Date(now - (weights.length - 1 - idx) * 3 * DAY);
    const dateKey = dt.toISOString().slice(0, 10);
    bwStmt.run(crypto.randomUUID(), userId, dateKey, wt, dt.getTime());
  });

  return userId;
}
