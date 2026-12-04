import { EXERCISE_MAP } from '../data/exercises';
import { MuscleId, PersonalRecordEvent, WorkoutSession } from '../types';

export interface ExerciseHistoryEntry {
  workoutId: string;
  date: number;
  bestWeight: number;
  bestReps: number;
  best1RM: number;
  totalVolume: number;
  sets: { weight: number; reps: number; durationSec: number; rpe: number; isWarmup: boolean }[];
}

export interface ExerciseStats {
  exerciseId: string;
  best1RM: number;
  maxWeight: number;
  maxSetVolume: number;
  totalSessions: number;
  lastSession: ExerciseHistoryEntry | null;
  history: ExerciseHistoryEntry[]; // chronological oldest -> newest
}

export interface WorkoutHistoryGroup {
  key: string;
  title: string;
  splitType: string;
  sessions: WorkoutSession[]; // newest -> oldest
  sessionCount: number;
  lastCompletedAt: number;
  bestVolume: number;
  lastVolume: number;
  volumeDelta: number | null; // latest minus prior session of same workout
  avgDurationMin: number;
  totalPRs: number;
}

export interface StrengthScoreSummary {
  overall: number;
  push: number;
  pull: number;
  lower: number;
  core: number;
  trendDelta: number;
}

export function calcEpley1RM(weight: number, reps: number): number {
  if (!weight || weight <= 0 || !reps || reps <= 0) return 0;
  if (reps === 1) return Math.round(weight * 10) / 10;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export function buildExerciseStatsMap(
  workouts: WorkoutSession[]
): Record<string, ExerciseStats> {
  const map: Record<string, ExerciseStats> = {};
  // Process oldest to newest so history arrays are chronological
  const sorted = [...workouts].sort((a, b) => a.completedAt - b.completedAt);

  for (const w of sorted) {
    for (const ex of w.exercises) {
      const workingSets = ex.sets.filter((s) => s.completed && !s.isWarmup);
      if (!workingSets.length) continue;

      let best1RM = 0;
      let bestWeight = 0;
      let bestReps = 0;
      let totalVol = 0;
      let maxSetVol = 0;

      for (const s of workingSets) {
        const est = calcEpley1RM(s.weight, s.reps);
        if (est > best1RM) best1RM = est;
        if (s.weight > bestWeight) bestWeight = s.weight;
        if (s.reps > bestReps) bestReps = s.reps;
        const setVol = s.weight * s.reps;
        totalVol += setVol;
        if (setVol > maxSetVol) maxSetVol = setVol;
      }

      const entry: ExerciseHistoryEntry = {
        workoutId: w.id,
        date: w.completedAt,
        bestWeight,
        bestReps,
        best1RM,
        totalVolume: Math.round(totalVol),
        sets: workingSets.map((s) => ({
          weight: s.weight,
          reps: s.reps,
          durationSec: s.durationSec || 0,
          rpe: s.rpe || 8,
          isWarmup: s.isWarmup,
        })),
      };

      if (!map[ex.exerciseId]) {
        map[ex.exerciseId] = {
          exerciseId: ex.exerciseId,
          best1RM,
          maxWeight: bestWeight,
          maxSetVolume: maxSetVol,
          totalSessions: 1,
          lastSession: entry,
          history: [entry],
        };
      } else {
        const st = map[ex.exerciseId];
        st.best1RM = Math.max(st.best1RM, best1RM);
        st.maxWeight = Math.max(st.maxWeight, bestWeight);
        st.maxSetVolume = Math.max(st.maxSetVolume, maxSetVol);
        st.totalSessions += 1;
        st.lastSession = entry;
        st.history.push(entry);
      }
    }
  }

  return map;
}

export function detectWorkoutPRs(
  exercises: { exerciseId: string; name: string; sets: { isWarmup: boolean; completed: boolean; weight: number; reps: number }[] }[],
  priorStats: Record<string, ExerciseStats>
): PersonalRecordEvent[] {
  const prs: PersonalRecordEvent[] = [];

  for (const ex of exercises) {
    const working = ex.sets.filter((s) => s.completed && !s.isWarmup && s.weight > 0 && s.reps > 0);
    if (!working.length) continue;

    const prior = priorStats[ex.exerciseId];
    if (!prior) continue; // Only celebrate PRs when beating an existing record

    let sessionBest1RM = 0;
    let sessionMaxWeight = 0;
    for (const s of working) {
      const est = calcEpley1RM(s.weight, s.reps);
      if (est > sessionBest1RM) sessionBest1RM = est;
      if (s.weight > sessionMaxWeight) sessionMaxWeight = s.weight;
    }

    if (sessionBest1RM > prior.best1RM + 0.5) {
      prs.push({
        exerciseId: ex.exerciseId,
        exerciseName: ex.name,
        type: '1rm',
        value: Math.round(sessionBest1RM),
        previousValue: Math.round(prior.best1RM),
      });
    } else if (sessionMaxWeight > prior.maxWeight) {
      prs.push({
        exerciseId: ex.exerciseId,
        exerciseName: ex.name,
        type: 'weight',
        value: sessionMaxWeight,
        previousValue: prior.maxWeight,
      });
    }
  }

  return prs;
}

/**
 * Computes Fitbod-style mStrength / Strength Score (0–100 scale, uncapped for elite lifters)
 * normalized against user bodyweight using classic strength benchmarks.
 */
export function computeStrengthScore(
  statsMap: Record<string, ExerciseStats>,
  bodyWeightLb: number,
  workouts: WorkoutSession[]
): StrengthScoreSummary {
  const bw = Math.max(100, bodyWeightLb || 175);

  const benchmarkMultipliers: Record<string, { region: 'push' | 'pull' | 'lower' | 'core'; targetRatio: number }> = {
    barbell_bench_press: { region: 'push', targetRatio: 1.35 },
    incline_dumbbell_press: { region: 'push', targetRatio: 0.55 },
    barbell_overhead_press: { region: 'push', targetRatio: 0.85 },
    dumbbell_bench_press: { region: 'push', targetRatio: 0.6 },
    barbell_bent_over_row: { region: 'pull', targetRatio: 1.15 },
    lat_pulldown: { region: 'pull', targetRatio: 1.0 },
    seated_cable_row: { region: 'pull', targetRatio: 1.0 },
    one_arm_dumbbell_row: { region: 'pull', targetRatio: 0.5 },
    barbell_back_squat: { region: 'lower', targetRatio: 1.75 },
    barbell_deadlift: { region: 'lower', targetRatio: 2.0 },
    romanian_deadlift: { region: 'lower', targetRatio: 1.45 },
    leg_press: { region: 'lower', targetRatio: 2.8 },
    goblet_squat: { region: 'lower', targetRatio: 0.65 },
  };

  const regionScores: Record<'push' | 'pull' | 'lower' | 'core', number[]> = {
    push: [],
    pull: [],
    lower: [],
    core: [],
  };

  for (const [exId, st] of Object.entries(statsMap)) {
    const def = EXERCISE_MAP[exId];
    if (!def) continue;

    const bench = benchmarkMultipliers[exId];
    if (bench && st.best1RM > 0) {
      const score = Math.min(115, Math.round((st.best1RM / (bw * bench.targetRatio)) * 85));
      regionScores[bench.region].push(score);
    } else if (def.primaryMuscles.includes('abs') || def.primaryMuscles.includes('lower_back')) {
      const repBase = st.lastSession?.bestReps || 12;
      regionScores.core.push(Math.min(98, Math.round(45 + repBase * 2.4)));
    }
  }

  // Fallback scores if user hasn't logged a region yet
  const avg = (arr: number[], fallback: number) =>
    arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : fallback;

  const hasAny = workouts.length > 0;
  const push = avg(regionScores.push, hasAny ? 58 : 0);
  const pull = avg(regionScores.pull, hasAny ? 56 : 0);
  const lower = avg(regionScores.lower, hasAny ? 60 : 0);
  const core = avg(regionScores.core, hasAny ? 62 : 0);

  const overall = hasAny ? Math.round((push * 0.3 + pull * 0.3 + lower * 0.3 + core * 0.1)) : 0;

  // Estimate trend delta from multi-session progression
  let progressPoints = 0;
  for (const st of Object.values(statsMap)) {
    if (st.history.length >= 2) {
      const first = st.history[0].best1RM;
      const latest = st.history[st.history.length - 1].best1RM;
      if (first > 0 && latest > first) {
        progressPoints += ((latest - first) / first) * 18;
      }
    }
  }
  const trendDelta = hasAny ? Math.min(12, Math.round(progressPoints * 10) / 10) : 0;

  return { overall, push, pull, lower, core, trendDelta };
}

export function computeWeeklyStreak(workouts: WorkoutSession[], weeklyGoal: number): {
  currentStreakWeeks: number;
  thisWeekCount: number;
  totalVolumeThisWeek: number;
  weeklySeries: { label: string; volume: number; workouts: number }[];
} {
  const now = new Date();
  const getWeekStart = (d: Date) => {
    const copy = new Date(d);
    const day = (copy.getDay() + 6) % 7; // Monday = 0
    copy.setHours(0, 0, 0, 0);
    copy.setDate(copy.getDate() - day);
    return copy.getTime();
  };

  const thisWeekStart = getWeekStart(now);
  const WEEK_MS = 7 * 24 * 3600 * 1000;

  const weeklySeries: { label: string; volume: number; workouts: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const start = thisWeekStart - i * WEEK_MS;
    const end = start + WEEK_MS;
    const inWeek = workouts.filter((w) => w.completedAt >= start && w.completedAt < end);
    const d = new Date(start);
    const label = i === 0 ? 'This wk' : `${d.getMonth() + 1}/${d.getDate()}`;
    weeklySeries.push({
      label,
      volume: Math.round(inWeek.reduce((sum, w) => sum + w.totalVolume, 0)),
      workouts: inWeek.length,
    });
  }

  const thisWeekCount = weeklySeries[weeklySeries.length - 1].workouts;
  const totalVolumeThisWeek = weeklySeries[weeklySeries.length - 1].volume;

  let currentStreakWeeks = 0;
  for (let i = weeklySeries.length - 1; i >= 0; i--) {
    const wk = weeklySeries[i];
    if (i === weeklySeries.length - 1) {
      if (wk.workouts >= 1) currentStreakWeeks += 1;
    } else if (wk.workouts >= Math.min(weeklyGoal, 2)) {
      currentStreakWeeks += 1;
    } else {
      break;
    }
  }

  return { currentStreakWeeks, thisWeekCount, totalVolumeThisWeek, weeklySeries };
}

export function computeMuscleVolumeBreakdown(
  workouts: WorkoutSession[],
  days = 30
): { muscleId: MuscleId; sets: number }[] {
  const cutoff = Date.now() - days * 24 * 3600 * 1000;
  const counts: Partial<Record<MuscleId, number>> = {};

  for (const w of workouts) {
    if (w.completedAt < cutoff) continue;
    for (const ex of w.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      if (!def) continue;
      const workingSets = ex.sets.filter((s) => s.completed && !s.isWarmup).length;
      for (const m of def.primaryMuscles) {
        counts[m] = (counts[m] || 0) + workingSets;
      }
      for (const m of def.secondaryMuscles) {
        counts[m] = (counts[m] || 0) + workingSets * 0.5;
      }
    }
  }

  return (Object.entries(counts) as [MuscleId, number][])
    .map(([muscleId, sets]) => ({ muscleId, sets: Math.round(sets) }))
    .sort((a, b) => b.sets - a.sets);
}

/**
 * Computes standard barbell plate breakdown per side (for lb or kg).
 */
export function computePlatesPerSide(
  totalWeight: number,
  barWeight: number,
  unit: 'lb' | 'kg'
): { plates: number[]; achievableWeight: number; remainder: number } {
  const effectiveBar = unit === 'kg' ? Math.round(barWeight * 0.453592 / 2.5) * 2.5 : barWeight;
  if (totalWeight <= effectiveBar) {
    return { plates: [], achievableWeight: effectiveBar, remainder: 0 };
  }
  const available = unit === 'kg' ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
  let perSide = (totalWeight - effectiveBar) / 2;
  const plates: number[] = [];

  for (const plate of available) {
    while (perSide >= plate - 0.01) {
      plates.push(plate);
      perSide -= plate;
    }
  }

  const loaded = effectiveBar + plates.reduce((s, p) => s + p, 0) * 2;
  return {
    plates,
    achievableWeight: Math.round(loaded * 10) / 10,
    remainder: Math.round(perSide * 2 * 10) / 10,
  };
}

export function formatWeight(weightLb: number, unit: 'lb' | 'kg'): number {
  if (unit === 'kg') {
    return Math.round(weightLb * 0.453592 * 2) / 2;
  }
  return Math.round(weightLb * 2) / 2;
}

export function toStorageLb(displayWeight: number, unit: 'lb' | 'kg'): number {
  if (unit === 'kg') {
    return Math.round((displayWeight / 0.453592) * 2) / 2;
  }
  return displayWeight;
}

export function normalizeWorkoutTitleKey(title: string): string {
  return (title || 'Workout').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Groups completed workouts by workout name so users can track full history & progression
 * of each individual workout (e.g., "Push Day", "Upper Body Power", Coach Workouts).
 */
export function buildWorkoutHistoryGroups(workouts: WorkoutSession[]): WorkoutHistoryGroup[] {
  const buckets = new Map<string, WorkoutSession[]>();
  const newestFirst = [...workouts].sort((a, b) => b.completedAt - a.completedAt);

  for (const w of newestFirst) {
    const key = normalizeWorkoutTitleKey(w.title);
    const list = buckets.get(key);
    if (list) list.push(w);
    else buckets.set(key, [w]);
  }

  const groups: WorkoutHistoryGroup[] = [];
  for (const [key, sessions] of buckets.entries()) {
    const latest = sessions[0];
    const prior = sessions[1] || null;
    const bestVolume = sessions.reduce((best, s) => Math.max(best, s.totalVolume || 0), 0);
    const avgDurationMin = Math.max(
      1,
      Math.round(
        sessions.reduce((sum, s) => sum + (s.durationSec || 0), 0) / sessions.length / 60
      )
    );
    const totalPRs = sessions.reduce((sum, s) => sum + (s.prs?.length || 0), 0);

    groups.push({
      key,
      title: latest.title,
      splitType: latest.splitType,
      sessions,
      sessionCount: sessions.length,
      lastCompletedAt: latest.completedAt,
      bestVolume,
      lastVolume: latest.totalVolume || 0,
      volumeDelta: prior ? Math.round((latest.totalVolume || 0) - (prior.totalVolume || 0)) : null,
      avgDurationMin,
      totalPRs,
    });
  }

  return groups.sort((a, b) => b.lastCompletedAt - a.lastCompletedAt);
}

/**
 * Returns all past sessions matching a given workout title (newest -> oldest).
 */
export function getWorkoutHistoryForTitle(
  workouts: WorkoutSession[],
  title: string
): WorkoutSession[] {
  const key = normalizeWorkoutTitleKey(title);
  return workouts
    .filter((w) => normalizeWorkoutTitleKey(w.title) === key)
    .sort((a, b) => b.completedAt - a.completedAt);
}
