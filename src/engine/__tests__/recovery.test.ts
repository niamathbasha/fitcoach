import { describe, expect, it } from 'vitest';
import { MUSCLES } from '../../data/muscles';
import {
  computeMuscleRecovery,
  getFreshestMuscles,
  getHeatmapFill,
  getRecoveryColor,
} from '../recovery';
import { WorkoutSession } from '../../types';

const HOUR = 3600 * 1000;

function makeWorkout(completedAt: number, exercises: WorkoutSession['exercises']): WorkoutSession {
  return {
    id: 'w-' + completedAt,
    gymProfileId: 'gym-1',
    title: 'Test Session',
    splitType: 'push',
    startedAt: completedAt - 2400 * 1000,
    completedAt,
    durationSec: 2400,
    totalVolume: 5000,
    totalSets: 9,
    totalReps: 72,
    perceivedExertion: 8,
    notes: '',
    exercises,
    prs: [],
  };
}

describe('Muscle Recovery Engine', () => {
  const now = 1_750_000_000_000;

  it('returns 100% fresh recovery for all 16 muscles when no workouts exist', () => {
    const rec = computeMuscleRecovery([], {}, now);
    expect(Object.keys(rec)).toHaveLength(MUSCLES.length);
    for (const m of MUSCLES) {
      expect(rec[m.id].recoveryPct).toBe(100);
      expect(rec[m.id].status).toBe('fresh');
      expect(rec[m.id].hoursUntilFresh).toBe(0);
      expect(rec[m.id].lastTrainedAt).toBeNull();
    }
  });

  it('fatigues primary muscles more heavily than secondary muscles and leaves untrained muscles fresh', () => {
    const pushWorkout = makeWorkout(now - 2 * HOUR, [
      {
        exerciseId: 'barbell_bench_press', // primary: chest; secondary: triceps, shoulders
        name: 'Barbell Bench Press',
        sets: [
          { id: '1', isWarmup: true, weight: 95, reps: 8, durationSec: 0, rpe: 5, completed: true },
          { id: '2', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8.5, completed: true },
          { id: '3', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 9, completed: true },
          { id: '4', isWarmup: false, weight: 185, reps: 7, durationSec: 0, rpe: 9, completed: true },
          { id: '5', isWarmup: false, weight: 185, reps: 7, durationSec: 0, rpe: 9, completed: true },
        ],
      },
    ]);

    const rec = computeMuscleRecovery([pushWorkout], {}, now);
    expect(rec.chest.recoveryPct).toBeLessThan(65);
    expect(rec.chest.recoveryPct).toBeLessThan(rec.triceps.recoveryPct);
    expect(rec.triceps.recoveryPct).toBeLessThan(100);
    expect(rec.shoulders.recoveryPct).toBeLessThan(100);
    expect(rec.quads.recoveryPct).toBe(100);
    expect(rec.lats.recoveryPct).toBe(100);
    // Warmup set should not count in recentSets
    expect(rec.chest.recentSets).toBe(4);
  });

  it('recovers muscles progressively over time along exponential decay curve', () => {
    const sets = [
      { id: '1', isWarmup: false, weight: 225, reps: 6, durationSec: 0, rpe: 8.5, completed: true },
      { id: '2', isWarmup: false, weight: 225, reps: 6, durationSec: 0, rpe: 8.5, completed: true },
      { id: '3', isWarmup: false, weight: 225, reps: 6, durationSec: 0, rpe: 8.5, completed: true },
      { id: '4', isWarmup: false, weight: 225, reps: 6, durationSec: 0, rpe: 9, completed: true },
    ];
    const ex = [{ exerciseId: 'barbell_back_squat', name: 'Barbell Back Squat', sets }];

    const at2h = computeMuscleRecovery([makeWorkout(now - 2 * HOUR, ex)], {}, now);
    const at36h = computeMuscleRecovery([makeWorkout(now - 36 * HOUR, ex)], {}, now);
    const at96h = computeMuscleRecovery([makeWorkout(now - 96 * HOUR, ex)], {}, now);

    expect(at2h.quads.recoveryPct).toBeLessThan(at36h.quads.recoveryPct);
    expect(at36h.quads.recoveryPct).toBeLessThan(at96h.quads.recoveryPct);
    expect(at96h.quads.recoveryPct).toBeGreaterThanOrEqual(90);
  });

  it('applies manual recovery overrides when newer than last workout and ignores stale overrides', () => {
    const recentWorkout = makeWorkout(now - 6 * HOUR, [
      {
        exerciseId: 'barbell_bench_press',
        name: 'Barbell Bench Press',
        sets: [
          { id: '1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
          { id: '2', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
          { id: '3', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
        ],
      },
    ]);

    // Override made AFTER workout should take effect
    const withFreshOverride = computeMuscleRecovery(
      [recentWorkout],
      { chest: { recoveryPct: 20, updatedAt: now - 1000 } },
      now
    );
    expect(withFreshOverride.chest.recoveryPct).toBe(20);
    expect(withFreshOverride.chest.isOverridden).toBe(true);

    // Override made BEFORE workout should be ignored in favor of actual workout fatigue
    const withStaleOverride = computeMuscleRecovery(
      [recentWorkout],
      { chest: { recoveryPct: 100, updatedAt: now - 12 * HOUR } },
      now
    );
    expect(withStaleOverride.chest.recoveryPct).toBeLessThan(80);
    expect(withStaleOverride.chest.isOverridden).toBe(false);
  });

  it('selects freshest untrained muscles first and maps colors accurately', () => {
    const pushWorkout = makeWorkout(now - 4 * HOUR, [
      {
        exerciseId: 'barbell_bench_press',
        name: 'Barbell Bench Press',
        sets: [
          { id: '1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 9, completed: true },
          { id: '2', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 9, completed: true },
          { id: '3', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 9, completed: true },
          { id: '4', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 9, completed: true },
        ],
      },
    ]);

    const rec = computeMuscleRecovery([pushWorkout], {}, now);
    const freshest = getFreshestMuscles(rec, 4);
    expect(freshest).toHaveLength(4);
    expect(freshest).not.toContain('chest');

    expect(getRecoveryColor(90)).toBe('#22C55E');
    expect(getRecoveryColor(50)).toBe('#F59E0B');
    expect(getRecoveryColor(10)).toBe('#FF4D3D');
    expect(getHeatmapFill(25, true)).toBe('#FF4D3D');
    expect(getHeatmapFill(95, true)).toBe('#22C55E');
  });
});
