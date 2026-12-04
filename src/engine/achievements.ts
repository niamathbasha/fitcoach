import { WorkoutSession } from '../types';
import { calcEpley1RM, formatWeight } from './analytics';

export type TrophyTier = 'gold' | 'silver' | 'crimson' | 'emerald';

export interface WorkoutTrophy {
  id: string;
  tier: TrophyTier;
  icon: 'trophy' | 'crown' | 'flame' | 'zap' | 'medal';
  title: string;
  subtitle: string;
  metric: string;
}

export interface HeaviestLiftSummary {
  exerciseName: string;
  weightLb: number;
  reps: number;
  isAllTimeRecord: boolean;
}

export interface WorkoutAchievementReport {
  trophies: WorkoutTrophy[];
  heaviestLift: HeaviestLiftSummary | null;
  isVolumeRecord: boolean;
  totalWorkoutsCount: number;
  headline: string;
}

/**
 * Computes trophies & achievements earned for a completed workout compared against
 * all prior logged workouts.
 */
export function computeWorkoutAchievements(
  workout: WorkoutSession,
  allWorkouts: WorkoutSession[],
  unit: 'lb' | 'kg' = 'lb'
): WorkoutAchievementReport {
  const priorWorkouts = allWorkouts.filter(
    (w) => w.id !== workout.id && w.completedAt < workout.completedAt
  );

  // Build historical max weight & 1RM per exercise strictly before this workout
  const priorMaxByEx: Record<string, { maxWeight: number; best1RM: number }> = {};
  let priorGlobalMaxWeight = 0;
  let priorMaxSessionVolume = 0;

  for (const w of priorWorkouts) {
    if (w.totalVolume > priorMaxSessionVolume) {
      priorMaxSessionVolume = w.totalVolume;
    }
    for (const ex of w.exercises) {
      for (const s of ex.sets) {
        if (!s.completed || s.isWarmup || s.weight <= 0) continue;
        if (s.weight > priorGlobalMaxWeight) priorGlobalMaxWeight = s.weight;
        const est = calcEpley1RM(s.weight, s.reps);
        const cur = priorMaxByEx[ex.exerciseId];
        if (!cur) {
          priorMaxByEx[ex.exerciseId] = { maxWeight: s.weight, best1RM: est };
        } else {
          cur.maxWeight = Math.max(cur.maxWeight, s.weight);
          cur.best1RM = Math.max(cur.best1RM, est);
        }
      }
    }
  }

  // Analyze this workout's lifts
  let heaviestLift: HeaviestLiftSummary | null = null;
  const exerciseWeightPRs: { name: string; weightLb: number; prevWeightLb: number; reps: number }[] = [];
  const exercise1RMPRs: { name: string; est1RM: number; prev1RM: number }[] = [];

  for (const ex of workout.exercises) {
    const working = ex.sets.filter((s) => s.completed && !s.isWarmup && s.weight > 0);
    if (!working.length) continue;

    let sessionMaxW = 0;
    let sessionMaxWReps = 0;
    let sessionBest1RM = 0;

    for (const s of working) {
      if (s.weight > sessionMaxW || (s.weight === sessionMaxW && s.reps > sessionMaxWReps)) {
        sessionMaxW = s.weight;
        sessionMaxWReps = s.reps;
      }
      const est = calcEpley1RM(s.weight, s.reps);
      if (est > sessionBest1RM) sessionBest1RM = est;
    }

    if (!heaviestLift || sessionMaxW > heaviestLift.weightLb) {
      heaviestLift = {
        exerciseName: ex.name,
        weightLb: sessionMaxW,
        reps: sessionMaxWReps,
        isAllTimeRecord: priorGlobalMaxWeight > 0 ? sessionMaxW > priorGlobalMaxWeight : true,
      };
    }

    const prior = priorMaxByEx[ex.exerciseId];
    if (prior) {
      if (sessionMaxW > prior.maxWeight) {
        exerciseWeightPRs.push({
          name: ex.name,
          weightLb: sessionMaxW,
          prevWeightLb: prior.maxWeight,
          reps: sessionMaxWReps,
        });
      } else if (sessionBest1RM > prior.best1RM + 0.5) {
        exercise1RMPRs.push({
          name: ex.name,
          est1RM: Math.round(sessionBest1RM),
          prev1RM: Math.round(prior.best1RM),
        });
      }
    }
  }

  const trophies: WorkoutTrophy[] = [];

  // 1. All-Time Global Highest Weight Trophy
  if (heaviestLift && heaviestLift.weightLb > 0) {
    const wtDisp = formatWeight(heaviestLift.weightLb, unit);
    if (priorGlobalMaxWeight > 0 && heaviestLift.weightLb > priorGlobalMaxWeight) {
      const prevDisp = formatWeight(priorGlobalMaxWeight, unit);
      trophies.push({
        id: 'all-time-heaviest',
        tier: 'gold',
        icon: 'trophy',
        title: 'All-Time Heaviest Lift',
        subtitle: `${heaviestLift.exerciseName} (beat ${prevDisp} ${unit})`,
        metric: `${wtDisp} ${unit} × ${heaviestLift.reps}`,
      });
    } else if (exerciseWeightPRs.length > 0) {
      const topPR = exerciseWeightPRs.sort((a, b) => b.weightLb - a.weightLb)[0];
      trophies.push({
        id: 'exercise-weight-pr',
        tier: 'gold',
        icon: 'trophy',
        title: 'Highest Weight Trophy',
        subtitle: `${topPR.name} (prev ${formatWeight(topPR.prevWeightLb, unit)} ${unit})`,
        metric: `${formatWeight(topPR.weightLb, unit)} ${unit} × ${topPR.reps}`,
      });
    } else {
      trophies.push({
        id: 'session-heavyweight',
        tier: 'gold',
        icon: 'trophy',
        title: 'Heavyweight Lift',
        subtitle: heaviestLift.exerciseName,
        metric: `${wtDisp} ${unit} × ${heaviestLift.reps}`,
      });
    }
  }

  // 2. Estimated 1RM Crown Trophy
  if (exercise1RMPRs.length > 0) {
    const top1RM = exercise1RMPRs.sort((a, b) => b.est1RM - a.est1RM)[0];
    trophies.push({
      id: 'new-1rm-crown',
      tier: 'crimson',
      icon: 'crown',
      title: 'New 1RM Record',
      subtitle: `${top1RM.name} (+${formatWeight(top1RM.est1RM - top1RM.prev1RM, unit)} ${unit})`,
      metric: `${formatWeight(top1RM.est1RM, unit)} ${unit} 1RM`,
    });
  } else if (workout.prs && workout.prs.length > 0 && !trophies.some((t) => t.id === 'exercise-weight-pr')) {
    const pr = workout.prs[0];
    trophies.push({
      id: 'pr-unlocked',
      tier: 'crimson',
      icon: 'crown',
      title: 'Personal Record',
      subtitle: pr.exerciseName,
      metric: `${formatWeight(pr.value, unit)} ${unit}`,
    });
  }

  // 3. Volume Titan Trophy
  const isVolumeRecord = priorMaxSessionVolume > 0 && workout.totalVolume > priorMaxSessionVolume;
  if (isVolumeRecord) {
    trophies.push({
      id: 'volume-record',
      tier: 'emerald',
      icon: 'flame',
      title: 'All-Time Volume Record',
      subtitle: `Beat previous best of ${formatWeight(priorMaxSessionVolume, unit).toLocaleString()} ${unit}`,
      metric: `${formatWeight(workout.totalVolume, unit).toLocaleString()} ${unit}`,
    });
  } else if (workout.totalVolume >= 10000) {
    const tierK = workout.totalVolume >= 20000 ? '20K Club' : workout.totalVolume >= 15000 ? '15K Club' : '10K Club';
    trophies.push({
      id: 'volume-club',
      tier: 'emerald',
      icon: 'flame',
      title: `Volume Titan · ${tierK}`,
      subtitle: `${workout.totalSets} working sets completed`,
      metric: `${formatWeight(workout.totalVolume, unit).toLocaleString()} ${unit}`,
    });
  }

  // 4. Consistency / Milestone Trophy
  const totalWorkoutsCount = priorWorkouts.length + 1;
  const milestones = [1, 5, 10, 25, 50, 100];
  if (milestones.includes(totalWorkoutsCount)) {
    trophies.push({
      id: `milestone-${totalWorkoutsCount}`,
      tier: 'silver',
      icon: 'medal',
      title: totalWorkoutsCount === 1 ? 'First Workout Unlocked' : `${totalWorkoutsCount} Workouts Milestone`,
      subtitle: 'Consistency builds strength',
      metric: `#${totalWorkoutsCount}`,
    });
  } else if (workout.perceivedExertion >= 8 && workout.totalSets >= 8) {
    trophies.push({
      id: 'high-intensity',
      tier: 'silver',
      icon: 'zap',
      title: 'Beast Mode Finisher',
      subtitle: `${workout.totalSets} sets pushed at high intensity`,
      metric: `RPE ${workout.perceivedExertion}/10`,
    });
  }

  // Guarantee at least one badge even for bodyweight/timed sessions
  if (trophies.length === 0) {
    trophies.push({
      id: 'session-complete',
      tier: 'gold',
      icon: 'trophy',
      title: 'Session Champion',
      subtitle: `${workout.exercises.length} exercises completed`,
      metric: `${workout.totalSets} sets`,
    });
  }

  const hasRecord =
    trophies.some((t) =>
      ['all-time-heaviest', 'exercise-weight-pr', 'new-1rm-crown', 'volume-record', 'pr-unlocked'].includes(t.id)
    );

  const headline = hasRecord
    ? 'NEW RECORD UNLOCKED!'
    : totalWorkoutsCount === 1
      ? 'FIRST WORKOUT COMPLETE!'
      : 'WORKOUT CRUSHED!';

  return {
    trophies: trophies.slice(0, 4),
    heaviestLift,
    isVolumeRecord,
    totalWorkoutsCount,
    headline,
  };
}

export interface AllTimeTrophyCabinet {
  heaviestWeightLb: number;
  heaviestExerciseName: string;
  heaviestReps: number;
  highestVolumeLb: number;
  highestVolumeTitle: string;
  totalPRs: number;
  totalWorkouts: number;
}

export function computeAllTimeTrophyCabinet(workouts: WorkoutSession[]): AllTimeTrophyCabinet {
  let heaviestWeightLb = 0;
  let heaviestExerciseName = '';
  let heaviestReps = 0;
  let highestVolumeLb = 0;
  let highestVolumeTitle = '';
  let totalPRs = 0;

  for (const w of workouts) {
    totalPRs += w.prs?.length || 0;
    if (w.totalVolume > highestVolumeLb) {
      highestVolumeLb = w.totalVolume;
      highestVolumeTitle = w.title;
    }
    for (const ex of w.exercises) {
      for (const s of ex.sets) {
        if (!s.completed || s.isWarmup || s.weight <= 0) continue;
        if (s.weight > heaviestWeightLb) {
          heaviestWeightLb = s.weight;
          heaviestExerciseName = ex.name;
          heaviestReps = s.reps;
        }
      }
    }
  }

  return {
    heaviestWeightLb,
    heaviestExerciseName,
    heaviestReps,
    highestVolumeLb,
    highestVolumeTitle,
    totalPRs,
    totalWorkouts: workouts.length,
  };
}
