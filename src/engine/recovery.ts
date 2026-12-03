import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLES, MUSCLE_MAP } from '../data/muscles';
import { MuscleId, MuscleOverride, MuscleRecoveryState, WorkoutSession } from '../types';

const HOUR_MS = 3600 * 1000;

/**
 * Computes Fitbod-style real-time recovery percentage (0–100%) for all 16 muscles.
 * Uses primary (100% stimulus) & secondary (42% stimulus) volume, RPE intensity factor,
 * and exponential recovery curves tuned to each muscle's recovery window (42–80h).
 */
export function computeMuscleRecovery(
  workouts: WorkoutSession[],
  overrides: Record<string, MuscleOverride> = {},
  nowMs: number = Date.now()
): Record<MuscleId, MuscleRecoveryState> {
  const result = {} as Record<MuscleId, MuscleRecoveryState>;
  const lookbackMs = 120 * HOUR_MS; // 5-day active fatigue window

  // Track fatigue accumulated per muscle
  const fatigueByMuscle: Record<MuscleId, number> = {} as Record<MuscleId, number>;
  const lastTrainedByMuscle: Record<MuscleId, number | null> = {} as Record<MuscleId, number | null>;
  const recentSetsByMuscle: Record<MuscleId, number> = {} as Record<MuscleId, number>;

  for (const m of MUSCLES) {
    fatigueByMuscle[m.id] = 0;
    lastTrainedByMuscle[m.id] = null;
    recentSetsByMuscle[m.id] = 0;
  }

  for (const workout of workouts) {
    const ageMs = nowMs - workout.completedAt;
    if (ageMs < 0) continue;

    for (const loggedEx of workout.exercises) {
      const def = EXERCISE_MAP[loggedEx.exerciseId];
      if (!def) continue;

      const workingSets = loggedEx.sets.filter((s) => s.completed && !s.isWarmup);
      if (!workingSets.length) continue;

      const avgRpe =
        workingSets.reduce((sum, s) => sum + (s.rpe || 8), 0) / workingSets.length;
      const intensityMult = 0.72 + Math.max(0, Math.min(4, avgRpe - 6)) * 0.14; // ~0.72 to 1.28

      const applyStimulus = (muscleId: MuscleId, roleWeight: number) => {
        if (!lastTrainedByMuscle[muscleId] || workout.completedAt > lastTrainedByMuscle[muscleId]!) {
          lastTrainedByMuscle[muscleId] = workout.completedAt;
        }
        if (ageMs > lookbackMs) return;

        const info = MUSCLE_MAP[muscleId];
        const ageHours = ageMs / HOUR_MS;
        // Exponential recovery curve: at age = fullRecoveryHours, remaining fatigue is ~8%
        const decay = Math.exp((-2.5 * ageHours) / info.fullRecoveryHours);
        // Each hard primary set adds ~11-15% fatigue depending on muscle size
        const setImpact = info.size === 'small' ? 14 : info.size === 'medium' ? 12.5 : 11.5;
        const stimulus = workingSets.length * setImpact * roleWeight * intensityMult * decay;

        fatigueByMuscle[muscleId] = Math.min(100, fatigueByMuscle[muscleId] + stimulus);
        if (ageHours <= 72) {
          recentSetsByMuscle[muscleId] += Math.round(workingSets.length * roleWeight * 10) / 10;
        }
      };

      for (const pm of def.primaryMuscles) applyStimulus(pm, 1.0);
      for (const sm of def.secondaryMuscles) applyStimulus(sm, 0.42);
    }
  }

  for (const m of MUSCLES) {
    let recoveryPct = Math.round(Math.max(0, Math.min(100, 100 - fatigueByMuscle[m.id])));
    let isOverridden = false;

    const override = overrides[m.id];
    if (override) {
      const lastTrained = lastTrainedByMuscle[m.id] || 0;
      // Only honor override if it was made after the last workout hitting that muscle
      if (override.updatedAt >= lastTrained) {
        const hoursSinceOverride = Math.max(0, (nowMs - override.updatedAt) / HOUR_MS);
        const remainingDeficit = (100 - override.recoveryPct) * Math.exp((-2.2 * hoursSinceOverride) / m.fullRecoveryHours);
        recoveryPct = Math.round(Math.max(0, Math.min(100, 100 - remainingDeficit)));
        isOverridden = hoursSinceOverride < m.fullRecoveryHours;
      }
    }

    const status: MuscleRecoveryState['status'] =
      recoveryPct >= 75 ? 'fresh' : recoveryPct >= 40 ? 'recovering' : 'fatigued';

    // Estimate hours until muscle reaches >= 85% fresh
    let hoursUntilFresh = 0;
    if (recoveryPct < 85) {
      const deficit = Math.max(1, 100 - recoveryPct);
      // Solve deficit * exp(-2.5 * t / fullRecoveryHours) = 15
      hoursUntilFresh = Math.max(
        1,
        Math.round((m.fullRecoveryHours / 2.5) * Math.log(deficit / 15))
      );
    }

    result[m.id] = {
      muscleId: m.id,
      recoveryPct,
      status,
      lastTrainedAt: lastTrainedByMuscle[m.id],
      hoursUntilFresh,
      recentSets: Math.round(recentSetsByMuscle[m.id]),
      isOverridden,
    };
  }

  return result;
}

export function getRecoveryColor(pct: number): string {
  if (pct >= 80) return '#22C55E'; // Fresh green
  if (pct >= 60) return '#84CC16'; // Mostly fresh lime
  if (pct >= 40) return '#F59E0B'; // Recovering amber
  if (pct >= 20) return '#F97316'; // Fatigued orange
  return '#FF4D3D'; // Deeply fatigued Fitbod coral-red
}

export function getHeatmapFill(pct: number, isDark = true): string {
  // Fitbod-style visual mapping: fresh = vibrant red/coral? Actually in Fitbod,
  // sore/fatigued muscles glow vibrant red/coral, recovering = muted orange/rose, fresh = cool slate/emerald!
  // Let's make fatigued = intense coral-red (#FF4D3D), recovering = warm amber (#F59E0B), fresh = crisp emerald-teal (#22C55E) or subtle fresh tint so recovery status is unmistakable at a glance.
  if (pct <= 35) return '#FF4D3D';
  if (pct <= 55) return '#F97316';
  if (pct <= 74) return '#EAB308';
  if (pct <= 89) return isDark ? '#2B935A' : '#22C55E';
  return isDark ? '#22C55E' : '#16A34A';
}

export function getFreshestMuscles(
  recovery: Record<MuscleId, MuscleRecoveryState>,
  count = 4
): MuscleId[] {
  const priorityOrder: MuscleId[] = [
    'chest',
    'lats',
    'upper_back',
    'quads',
    'hamstrings',
    'glutes',
    'shoulders',
    'biceps',
    'triceps',
    'abs',
    'calves',
    'traps',
    'lower_back',
  ];
  return [...priorityOrder]
    .sort((a, b) => {
      const diff = recovery[b].recoveryPct - recovery[a].recoveryPct;
      if (Math.abs(diff) > 6) return diff;
      const aLast = recovery[a].lastTrainedAt || 0;
      const bLast = recovery[b].lastTrainedAt || 0;
      return aLast - bLast; // Longest untrained first
    })
    .slice(0, count);
}
