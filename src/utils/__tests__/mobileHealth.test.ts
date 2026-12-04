import { describe, expect, it } from 'vitest';
import {
  buildAppleHealthShortcutUrl,
  buildMobileHealthPayload,
  buildMobileShareText,
  buildWorkoutIcs,
  buildWorkoutTcx,
  estimateActiveCalories,
  mapSplitToHealthWorkoutType,
} from '../mobileHealth';

describe('Mobile Health Workout Sync Utilities', () => {
  it('maps FitCoach split types to Apple Health / Health Connect workout categories', () => {
    expect(mapSplitToHealthWorkoutType('push')).toBe('Traditional Strength Training');
    expect(mapSplitToHealthWorkoutType('full_body')).toBe('Functional Strength Training');
    expect(mapSplitToHealthWorkoutType('cardio')).toBe('High Intensity Interval Training');
  });

  it('estimates realistic active calories scaling with duration, bodyweight, and RPE', () => {
    const light = estimateActiveCalories({
      durationSec: 2700,
      bodyWeightLb: 175,
      perceivedExertion: 6,
      totalSets: 12,
    });
    const hard = estimateActiveCalories({
      durationSec: 2700,
      bodyWeightLb: 175,
      perceivedExertion: 9,
      totalSets: 18,
    });
    expect(light).toBeGreaterThan(150);
    expect(hard).toBeGreaterThan(light);
  });

  it('generates valid TCX XML, ICS calendar, Apple Health Shortcut URL, and share text', () => {
    const completedAt = Date.UTC(2026, 11, 3, 18, 0, 0);
    const payload = buildMobileHealthPayload(
      {
        title: 'Push — Chest & Triceps',
        splitType: 'push',
        startedAt: completedAt - 2700 * 1000,
        completedAt,
        durationSec: 2700,
        totalVolume: 12450,
        totalSets: 14,
        totalReps: 112,
        perceivedExertion: 8,
        exercises: [
          { exerciseId: 'barbell_bench_press', name: 'Barbell Bench Press', sets: [] },
        ],
      },
      180
    );

    expect(payload.durationMin).toBe(45);
    expect(payload.workoutType).toBe('Traditional Strength Training');
    expect(payload.activeCalories).toBeGreaterThan(200);

    const tcx = buildWorkoutTcx(payload);
    expect(tcx).toContain('<TrainingCenterDatabase');
    expect(tcx).toContain('<TotalTimeSeconds>2700</TotalTimeSeconds>');
    expect(tcx).toContain(`<Calories>${payload.activeCalories}</Calories>`);
    expect(tcx).toContain('Push — Chest &amp; Triceps');

    const ics = buildWorkoutIcs(payload);
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20261203T171500Z');
    expect(ics).toContain('DTEND:20261203T180000Z');
    expect(ics).toContain('Traditional Strength Training');

    const shortcutUrl = buildAppleHealthShortcutUrl(payload);
    expect(shortcutUrl.startsWith('shortcuts://run-shortcut?name=Log%20FitCoach%20Workout')).toBe(
      true
    );
    expect(decodeURIComponent(shortcutUrl)).toContain('"minutes":45');
    expect(decodeURIComponent(shortcutUrl)).toContain('"type":"Traditional Strength Training"');

    const summary = buildMobileShareText(payload, 'lb');
    expect(summary).toContain('Time Spent: 45 min');
    expect(summary).toContain('Traditional Strength Training');
  });
});
