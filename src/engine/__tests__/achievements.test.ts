import { describe, expect, it } from 'vitest';
import {
  computeAllTimeTrophyCabinet,
  computeWorkoutAchievements,
} from '../achievements';
import { WorkoutSession } from '../../types';

const DAY = 24 * 3600 * 1000;

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  const now = Date.now();
  return {
    id: 'w-default',
    gymProfileId: 'g1',
    title: 'Push Power',
    splitType: 'push',
    startedAt: now - 3600_000,
    completedAt: now,
    durationSec: 2700,
    totalVolume: 9200,
    totalSets: 12,
    totalReps: 96,
    perceivedExertion: 8,
    notes: '',
    prs: [],
    exercises: [
      {
        exerciseId: 'barbell_bench_press',
        name: 'Barbell Bench Press',
        sets: [
          { id: '1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
        ],
      },
    ],
    ...overrides,
  };
}

describe('Trophy & Achievement Reward System', () => {
  it('awards All-Time Heaviest Lift gold trophy and All-Time Volume Record when breaking records', () => {
    const now = Date.now();
    const older = makeSession({
      id: 'w1',
      completedAt: now - 3 * DAY,
      totalVolume: 8500,
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [
            { id: '1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
          ],
        },
      ],
    });

    const latest = makeSession({
      id: 'w2',
      completedAt: now,
      totalVolume: 11200,
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [
            { id: '1', isWarmup: false, weight: 205, reps: 6, durationSec: 0, rpe: 8.5, completed: true },
          ],
        },
      ],
    });

    const report = computeWorkoutAchievements(latest, [latest, older], 'lb');
    expect(report.headline).toBe('NEW RECORD UNLOCKED!');
    expect(report.isVolumeRecord).toBe(true);
    expect(report.heaviestLift?.weightLb).toBe(205);
    expect(report.heaviestLift?.isAllTimeRecord).toBe(true);
    expect(report.trophies.some((t) => t.id === 'all-time-heaviest' && t.tier === 'gold')).toBe(true);
    expect(report.trophies.some((t) => t.id === 'volume-record' && t.tier === 'emerald')).toBe(true);
  });

  it('awards First Workout Unlocked milestone on a user’s very first workout', () => {
    const first = makeSession({ id: 'first-1' });
    const report = computeWorkoutAchievements(first, [first], 'lb');
    expect(report.totalWorkoutsCount).toBe(1);
    expect(report.trophies.some((t) => t.id === 'milestone-1')).toBe(true);
  });

  it('computes All-Time Trophy Cabinet accurately across workouts', () => {
    const now = Date.now();
    const w1 = makeSession({
      id: 'w1',
      title: 'Push Day',
      completedAt: now - 4 * DAY,
      totalVolume: 9000,
      prs: [{ exerciseId: 'barbell_bench_press', exerciseName: 'Bench', type: '1rm', value: 230, previousValue: 215 }],
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [{ id: 'a', isWarmup: false, weight: 195, reps: 6, durationSec: 0, rpe: 8, completed: true }],
        },
      ],
    });
    const w2 = makeSession({
      id: 'w2',
      title: 'Leg Day',
      completedAt: now - DAY,
      totalVolume: 14500,
      exercises: [
        {
          exerciseId: 'barbell_back_squat',
          name: 'Barbell Back Squat',
          sets: [{ id: 'b', isWarmup: false, weight: 275, reps: 5, durationSec: 0, rpe: 8.5, completed: true }],
        },
      ],
    });

    const cabinet = computeAllTimeTrophyCabinet([w2, w1]);
    expect(cabinet.heaviestWeightLb).toBe(275);
    expect(cabinet.heaviestExerciseName).toBe('Barbell Back Squat');
    expect(cabinet.highestVolumeLb).toBe(14500);
    expect(cabinet.highestVolumeTitle).toBe('Leg Day');
    expect(cabinet.totalPRs).toBe(1);
    expect(cabinet.totalWorkouts).toBe(2);
  });
});
