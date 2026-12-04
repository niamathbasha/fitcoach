import { describe, expect, it } from 'vitest';
import {
  buildMobileWorkoutShareUrl,
  encodeTransferCode,
  parseSharedWorkoutsFromHash,
  parseTransferBackup,
} from '../mobileSync';
import { PublishedWorkout } from '../../types';

describe('Mobile Sync & Transfer Utilities', () => {
  const sampleCoachWorkout: PublishedWorkout = {
    id: 'cw-1',
    title: 'Mobile Push Express 💪',
    description: 'Fast 30-min push day',
    splitType: 'push',
    difficulty: 'intermediate',
    durationMin: 30,
    exercises: [
      { exerciseId: 'barbell_bench_press', sets: 3, reps: 8 },
      { exerciseId: 'dumbbell_lateral_raise', sets: 3, reps: 14, supersetGroup: 'A' },
    ],
    isPublished: true,
    createdBy: 'owner-1',
    createdByName: 'Niamath',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  };

  it('encodes and decodes FC2 transfer codes with Unicode safely', () => {
    const code = encodeTransferCode({
      publishedWorkouts: [sampleCoachWorkout],
      workouts: [],
      routines: [],
    });
    expect(code.startsWith('FC2:')).toBe(true);

    const decoded = parseTransferBackup(code);
    expect(decoded.publishedWorkouts).toHaveLength(1);
    expect(decoded.publishedWorkouts?.[0].title).toBe('Mobile Push Express 💪');
  });

  it('parses raw exported JSON backups and rejects invalid input', () => {
    const json = JSON.stringify({ workouts: [], routines: [], gyms: [] });
    const parsed = parseTransferBackup(json);
    expect(parsed.workouts).toEqual([]);

    expect(() => parseTransferBackup('not-valid-json')).toThrow(/Invalid FitCoach backup/i);
    expect(() => parseTransferBackup('{}')).toThrow(/does not contain FitCoach/i);
  });

  it('builds and parses mobile #import-workout share links', () => {
    const url = buildMobileWorkoutShareUrl(
      [sampleCoachWorkout],
      'https://niamathbasha.github.io/fitcoach/'
    );
    expect(url).toContain('https://niamathbasha.github.io/fitcoach/#import-workout=');

    const hash = url.slice(url.indexOf('#'));
    const imported = parseSharedWorkoutsFromHash(hash);
    expect(imported).toHaveLength(1);
    expect(imported?.[0].title).toBe('Mobile Push Express 💪');
    expect(imported?.[0].exercises).toHaveLength(2);

    expect(parseSharedWorkoutsFromHash('#other=123')).toBeNull();
  });
});
