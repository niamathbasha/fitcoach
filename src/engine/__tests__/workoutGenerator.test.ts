import { describe, expect, it } from 'vitest';
import { EQUIPMENT_MAP } from '../../data/equipment';
import { EXERCISES, EXERCISE_MAP } from '../../data/exercises';
import { MUSCLE_MAP } from '../../data/muscles';
import { buildExerciseStatsMap } from '../analytics';
import { computeMuscleRecovery } from '../recovery';
import {
  buildRecommendedExercise,
  buildWorkoutFromRoutine,
  buildWorkoutFromSession,
  generateSmartWorkout,
  getSimilarExercises,
  searchExercises,
} from '../workoutGenerator';
import { GymProfile, SavedRoutine, WorkoutSession } from '../../types';

function makeGym(overrides: Partial<GymProfile> = {}): GymProfile {
  return {
    id: 'gym-test',
    name: 'Test Gym',
    isActive: true,
    equipment: [
      'barbell',
      'dumbbells',
      'flat_bench',
      'incline_bench',
      'squat_rack',
      'pullup_bar',
      'cable_machine',
      'lat_pulldown',
      'leg_press',
      'leg_curl',
      'calf_machine',
    ],
    splitPreference: 'fresh_muscles',
    goal: 'hypertrophy',
    experience: 'intermediate',
    durationMin: 45,
    warmupEnabled: true,
    supersetsEnabled: true,
    cardioEnabled: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('Exercise Library Data Integrity', () => {
  it('contains 100+ unique exercises with valid muscles, equipment, and form instructions', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(100);
    const seen = new Set<string>();
    for (const ex of EXERCISES) {
      expect(seen.has(ex.id)).toBe(false);
      seen.add(ex.id);
      expect(ex.name.trim().length).toBeGreaterThan(2);
      expect(ex.primaryMuscles.length).toBeGreaterThan(0);
      for (const m of [...ex.primaryMuscles, ...ex.secondaryMuscles]) {
        expect(MUSCLE_MAP[m]).toBeDefined();
      }
      for (const eq of ex.equipment) {
        expect(EQUIPMENT_MAP[eq]).toBeDefined();
      }
      expect(ex.instructions.length).toBeGreaterThanOrEqual(2);
      expect(ex.tip.length).toBeGreaterThan(5);
    }
  });
});

describe('Smart Workout Generator & Progressive Overload Engine', () => {
  const freshRecovery = computeMuscleRecovery([], {});

  it('strictly respects Gym Profile equipment constraints (bodyweight-only & dumbbell-only)', () => {
    const bwGym = makeGym({ name: 'Travel Bodyweight', equipment: [], splitPreference: 'full_body' });
    const bwWorkout = generateSmartWorkout({
      gym: bwGym,
      recovery: freshRecovery,
      statsMap: {},
      preferences: {},
    });

    expect(bwWorkout.exercises.length).toBeGreaterThanOrEqual(3);
    for (const ex of bwWorkout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      expect(def.equipment).toEqual([]);
    }

    const dbGym = makeGym({
      name: 'Home Dumbbells',
      equipment: ['dumbbells', 'flat_bench'],
      splitPreference: 'push',
    });
    const dbWorkout = generateSmartWorkout({
      gym: dbGym,
      recovery: freshRecovery,
      statsMap: {},
      preferences: {},
    });

    expect(dbWorkout.exercises.length).toBeGreaterThanOrEqual(3);
    for (const ex of dbWorkout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      for (const req of def.equipment) {
        expect(['dumbbells', 'flat_bench']).toContain(req);
      }
    }
  });

  it('defaults starting workout sets to exact earlier per-set weights while suggesting +5 lb overload', () => {
    const now = Date.now();
    const priorWorkouts: WorkoutSession[] = [
      {
        id: 'prev-1',
        gymProfileId: 'gym-test',
        title: 'Push',
        splitType: 'push',
        startedAt: now - 3 * 86400000,
        completedAt: now - 3 * 86400000,
        durationSec: 2400,
        totalVolume: 4725,
        totalSets: 3,
        totalReps: 27,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { id: '1', isWarmup: false, weight: 155, reps: 10, durationSec: 0, rpe: 7.5, completed: true },
              { id: '2', isWarmup: false, weight: 175, reps: 9, durationSec: 0, rpe: 8, completed: true },
              { id: '3', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
            ],
          },
        ],
      },
    ];

    const statsMap = buildExerciseStatsMap(priorWorkouts);
    const gym = makeGym({ warmupEnabled: true, goal: 'hypertrophy' });
    const rec = buildRecommendedExercise(EXERCISE_MAP.barbell_bench_press, gym, statsMap);

    const warmups = rec.sets.filter((s) => s.isWarmup);
    const working = rec.sets.filter((s) => !s.isWarmup);

    // Warm-up sets generated for heavy primary barbell lift
    expect(warmups.length).toBeGreaterThanOrEqual(1);
    expect(warmups[0].weight).toBeLessThan(working[0].weight);

    // Working sets default to exact earlier per-set pyramid weights & reps
    expect(working.map((s) => [s.weight, s.reps])).toEqual([
      [155, 10],
      [175, 9],
      [185, 8],
    ]);
    expect(rec.progressionNote).toContain('+5 lb');

    // buildWorkoutFromSession clones exact earlier session weights unchecked
    const cloned = buildWorkoutFromSession(priorWorkouts[0], gym);
    expect(cloned.title).toBe('Push');
    expect(cloned.exercises[0].sets.map((s) => [s.weight, s.reps, s.completed])).toEqual([
      [155, 10, false],
      [175, 9, false],
      [185, 8, false],
    ]);
  });

  it('holds weight steady when previous session had very high RPE (>= 9)', () => {
    const now = Date.now();
    const statsMap = buildExerciseStatsMap([
      {
        id: 'prev-hard',
        gymProfileId: 'gym-test',
        title: 'Push',
        splitType: 'push',
        startedAt: now - 86400000,
        completedAt: now - 86400000,
        durationSec: 2400,
        totalVolume: 3600,
        totalSets: 3,
        totalReps: 18,
        perceivedExertion: 9,
        notes: '',
        prs: [],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { id: '1', isWarmup: false, weight: 200, reps: 6, durationSec: 0, rpe: 9.5, completed: true },
              { id: '2', isWarmup: false, weight: 200, reps: 6, durationSec: 0, rpe: 9.5, completed: true },
            ],
          },
        ],
      },
    ]);

    const rec = buildRecommendedExercise(
      EXERCISE_MAP.barbell_bench_press,
      makeGym({ warmupEnabled: false }),
      statsMap
    );
    expect(rec.sets.every((s) => !s.isWarmup)).toBe(true);
    expect(rec.sets[0].weight).toBe(200);
    expect(rec.sets[0].reps).toBe(6);
  });

  it('honors excluded exercise preferences and supports custom muscle targeting', () => {
    const gym = makeGym({ splitPreference: 'push' });
    const workout = generateSmartWorkout({
      gym,
      recovery: freshRecovery,
      statsMap: {},
      preferences: { barbell_bench_press: 'exclude' },
      splitOverride: 'push',
    });

    expect(workout.exercises.some((e) => e.exerciseId === 'barbell_bench_press')).toBe(false);

    const customWorkout = generateSmartWorkout({
      gym,
      recovery: freshRecovery,
      statsMap: {},
      preferences: {},
      splitOverride: 'custom',
      customMuscles: ['biceps', 'triceps'],
    });

    expect(customWorkout.targetMuscles).toEqual(['biceps', 'triceps']);
    expect(customWorkout.exercises.length).toBeGreaterThanOrEqual(2);
  });

  it('builds a workout from a saved routine and finds similar swap exercises', () => {
    const gym = makeGym();
    const routine: SavedRoutine = {
      id: 'rt-1',
      name: 'Arm Day',
      description: 'Biceps & Triceps',
      createdAt: Date.now(),
      exercises: [
        { exerciseId: 'incline_dumbbell_curl', sets: 4, reps: 12, supersetGroup: 'A' },
        { exerciseId: 'cable_tricep_pushdown', sets: 4, reps: 12, supersetGroup: 'A' },
      ],
    };

    const built = buildWorkoutFromRoutine(routine, gym, {});
    expect(built.title).toBe('Arm Day');
    expect(built.exercises).toHaveLength(2);
    expect(built.exercises[0].sets.filter((s) => !s.isWarmup)).toHaveLength(4);
    expect(built.exercises[0].supersetGroup).toBe('A');

    const swaps = getSimilarExercises('barbell_bench_press', gym.equipment);
    expect(swaps.length).toBeGreaterThan(0);
    expect(swaps.every((s) => s.id !== 'barbell_bench_press')).toBe(true);
    expect(swaps[0].primaryMuscles).toContain('chest');

    const searchRes = searchExercises('squat', 'quads', gym.equipment);
    expect(searchRes.some((e) => e.id === 'barbell_back_squat')).toBe(true);
  });
});
