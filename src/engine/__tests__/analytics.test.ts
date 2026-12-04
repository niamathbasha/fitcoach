import { describe, expect, it } from 'vitest';
import {
  buildExerciseStatsMap,
  buildWorkoutHistoryGroups,
  calcEpley1RM,
  computeMuscleVolumeBreakdown,
  computePlatesPerSide,
  computeStrengthScore,
  computeWeeklyStreak,
  detectWorkoutPRs,
  formatWeight,
  getWorkoutHistoryForTitle,
  toStorageLb,
} from '../analytics';
import { WorkoutSession } from '../../types';

const DAY = 24 * 3600 * 1000;

describe('Analytics, 1RM, PRs & Plate Calculator Engine', () => {
  it('computes Epley estimated 1RM accurately including edge cases', () => {
    expect(calcEpley1RM(0, 10)).toBe(0);
    expect(calcEpley1RM(135, 0)).toBe(0);
    expect(calcEpley1RM(225, 1)).toBe(225);
    // 200 * (1 + 10/30) = 266.7
    expect(calcEpley1RM(200, 10)).toBeCloseTo(266.7, 1);
    // 180 * (1 + 5/30) = 210
    expect(calcEpley1RM(180, 5)).toBe(210);
  });

  it('builds chronological exercise stats and excludes warmups & incomplete sets', () => {
    const now = Date.now();
    const sessions: WorkoutSession[] = [
      {
        id: 'w2',
        gymProfileId: 'g1',
        title: 'Push 2',
        splitType: 'push',
        startedAt: now - DAY,
        completedAt: now - DAY,
        durationSec: 2400,
        totalVolume: 4200,
        totalSets: 3,
        totalReps: 24,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { id: 'w', isWarmup: true, weight: 95, reps: 10, durationSec: 0, rpe: 5, completed: true },
              { id: 's1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
              { id: 's2', isWarmup: false, weight: 205, reps: 8, durationSec: 0, rpe: 9, completed: false },
            ],
          },
        ],
      },
      {
        id: 'w1',
        gymProfileId: 'g1',
        title: 'Push 1',
        splitType: 'push',
        startedAt: now - 5 * DAY,
        completedAt: now - 5 * DAY,
        durationSec: 2400,
        totalVolume: 3600,
        totalSets: 3,
        totalReps: 24,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { id: 's0', isWarmup: false, weight: 175, reps: 8, durationSec: 0, rpe: 8, completed: true },
            ],
          },
        ],
      },
    ];

    const stats = buildExerciseStatsMap(sessions);
    const bench = stats.barbell_bench_press;
    expect(bench).toBeDefined();
    expect(bench.totalSessions).toBe(2);
    // Chronological order: older session (175) first, newer (185) second
    expect(bench.history[0].bestWeight).toBe(175);
    expect(bench.history[1].bestWeight).toBe(185);
    // Incomplete 205 lb set must be ignored
    expect(bench.maxWeight).toBe(185);
    expect(bench.best1RM).toBe(calcEpley1RM(185, 8));
  });

  it('detects 1RM PRs when beating historical records and ignores first-time exercises', () => {
    const now = Date.now();
    const prior = buildExerciseStatsMap([
      {
        id: 'w1',
        gymProfileId: 'g1',
        title: 'Push',
        splitType: 'push',
        startedAt: now - 3 * DAY,
        completedAt: now - 3 * DAY,
        durationSec: 1800,
        totalVolume: 1400,
        totalSets: 1,
        totalReps: 8,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { id: 'a', isWarmup: false, weight: 175, reps: 8, durationSec: 0, rpe: 8, completed: true },
            ],
          },
        ],
      },
    ]);

    const prs = detectWorkoutPRs(
      [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          sets: [
            { isWarmup: false, completed: true, weight: 185, reps: 8 },
          ],
        },
        {
          exerciseId: 'barbell_back_squat', // Never done before -> should not trigger PR
          name: 'Barbell Back Squat',
          sets: [
            { isWarmup: false, completed: true, weight: 225, reps: 5 },
          ],
        },
      ],
      prior
    );

    expect(prs).toHaveLength(1);
    expect(prs[0].exerciseId).toBe('barbell_bench_press');
    expect(prs[0].type).toBe('1rm');
    expect(prs[0].value).toBeGreaterThan(prs[0].previousValue);
  });

  it('computes Strength Score, weekly streaks, and 30-day muscle volume breakdown', () => {
    const now = Date.now();
    const workouts: WorkoutSession[] = [
      {
        id: 'w1',
        gymProfileId: 'g1',
        title: 'Full',
        splitType: 'full_body',
        startedAt: now - 2 * DAY,
        completedAt: now - 2 * DAY,
        durationSec: 2700,
        totalVolume: 12000,
        totalSets: 9,
        totalReps: 66,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { id: '1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
              { id: '2', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
            ],
          },
          {
            exerciseId: 'barbell_back_squat',
            name: 'Barbell Back Squat',
            sets: [
              { id: '3', isWarmup: false, weight: 245, reps: 6, durationSec: 0, rpe: 8, completed: true },
              { id: '4', isWarmup: false, weight: 245, reps: 6, durationSec: 0, rpe: 8, completed: true },
            ],
          },
          {
            exerciseId: 'barbell_bent_over_row',
            name: 'Barbell Bent-Over Row',
            sets: [
              { id: '5', isWarmup: false, weight: 165, reps: 8, durationSec: 0, rpe: 8, completed: true },
            ],
          },
        ],
      },
    ];

    const stats = buildExerciseStatsMap(workouts);
    const score = computeStrengthScore(stats, 175, workouts);
    expect(score.overall).toBeGreaterThan(50);
    expect(score.push).toBeGreaterThan(50);
    expect(score.pull).toBeGreaterThan(50);
    expect(score.lower).toBeGreaterThan(50);

    const streak = computeWeeklyStreak(workouts, 4);
    expect(streak.weeklySeries).toHaveLength(6);
    expect(streak.thisWeekCount).toBeGreaterThanOrEqual(0);

    const vol = computeMuscleVolumeBreakdown(workouts, 30);
    const chestEntry = vol.find((v) => v.muscleId === 'chest');
    expect(chestEntry?.sets).toBe(2);
  });

  it('calculates exact barbell plates per side for both lb and kg', () => {
    const p225 = computePlatesPerSide(225, 45, 'lb');
    expect(p225.plates).toEqual([45, 45]);
    expect(p225.achievableWeight).toBe(225);
    expect(p225.remainder).toBe(0);

    const p185 = computePlatesPerSide(185, 45, 'lb');
    expect(p185.plates).toEqual([45, 25]);
    expect(p185.achievableWeight).toBe(185);

    const empty = computePlatesPerSide(45, 45, 'lb');
    expect(empty.plates).toEqual([]);

    const kg100 = computePlatesPerSide(100, 45, 'kg'); // 45 lb -> 20 kg bar -> 40 kg/side -> [25, 15]
    expect(kg100.achievableWeight).toBe(100);
    expect(kg100.plates.reduce((s, p) => s + p, 0)).toBe(40);
  });

  it('converts weights cleanly between lb and kg', () => {
    expect(formatWeight(220, 'lb')).toBe(220);
    expect(formatWeight(220, 'kg')).toBeCloseTo(100, 0);
    expect(toStorageLb(100, 'kg')).toBeCloseTo(220.5, 0);
  });

  it('tracks per-workout history groups with session count, best volume, and progression delta', () => {
    const now = Date.now();
    const sessions: WorkoutSession[] = [
      {
        id: 'p1',
        gymProfileId: 'g1',
        title: 'Push Day',
        splitType: 'push',
        startedAt: now - 7 * DAY,
        completedAt: now - 7 * DAY,
        durationSec: 2400,
        totalVolume: 8000,
        totalSets: 12,
        totalReps: 96,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [],
      },
      {
        id: 'p2',
        gymProfileId: 'g1',
        title: '  push   day ',
        splitType: 'push',
        startedAt: now - 2 * DAY,
        completedAt: now - 2 * DAY,
        durationSec: 3000,
        totalVolume: 8650,
        totalSets: 12,
        totalReps: 100,
        perceivedExertion: 8,
        notes: '',
        prs: [],
        exercises: [],
      },
      {
        id: 'l1',
        gymProfileId: 'g1',
        title: 'Leg Power',
        splitType: 'legs',
        startedAt: now - DAY,
        completedAt: now - DAY,
        durationSec: 2700,
        totalVolume: 12000,
        totalSets: 14,
        totalReps: 110,
        perceivedExertion: 9,
        notes: '',
        prs: [],
        exercises: [],
      },
    ];

    const groups = buildWorkoutHistoryGroups(sessions);
    expect(groups).toHaveLength(2);
    expect(groups[0].title).toBe('Leg Power');
    expect(groups[0].volumeDelta).toBeNull();

    const pushGroup = groups.find((g) => g.key === 'push day');
    expect(pushGroup).toBeDefined();
    expect(pushGroup!.sessionCount).toBe(2);
    expect(pushGroup!.bestVolume).toBe(8650);
    expect(pushGroup!.volumeDelta).toBe(650);
    expect(pushGroup!.avgDurationMin).toBe(45);

    const byTitle = getWorkoutHistoryForTitle(sessions, 'Push Day');
    expect(byTitle.map((s) => s.id)).toEqual(['p2', 'p1']);
  });
});
