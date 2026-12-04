import { EXERCISES, EXERCISE_MAP, getExercisesForEquipment } from '../data/exercises';
import { MUSCLE_MAP } from '../data/muscles';
import {
  ActiveWorkout,
  ActiveWorkoutExercise,
  ExerciseDefinition,
  ExercisePreference,
  FitnessGoal,
  GymProfile,
  MuscleId,
  MuscleRecoveryState,
  SavedRoutine,
  SplitType,
  WorkoutSession,
  WorkoutSet,
} from '../types';
import { ExerciseStats } from './analytics';

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const GOAL_PARAMS: Record<
  FitnessGoal,
  {
    compoundSets: number;
    isoSets: number;
    compoundReps: number;
    isoReps: number;
    restMult: number;
    timedSec: number;
  }
> = {
  strength: { compoundSets: 4, isoSets: 3, compoundReps: 5, isoReps: 8, restMult: 1.25, timedSec: 45 },
  hypertrophy: { compoundSets: 3, isoSets: 3, compoundReps: 9, isoReps: 12, restMult: 1.0, timedSec: 45 },
  muscle_tone: { compoundSets: 3, isoSets: 3, compoundReps: 12, isoReps: 15, restMult: 0.85, timedSec: 50 },
  athletic: { compoundSets: 4, isoSets: 3, compoundReps: 8, isoReps: 12, restMult: 1.0, timedSec: 45 },
  weight_loss: { compoundSets: 3, isoSets: 3, compoundReps: 13, isoReps: 15, restMult: 0.75, timedSec: 50 },
};

const SPLIT_MUSCLE_POOLS: Record<Exclude<SplitType, 'fresh_muscles' | 'custom'>, MuscleId[]> = {
  push: ['chest', 'shoulders', 'triceps'],
  pull: ['lats', 'upper_back', 'biceps', 'traps'],
  legs: ['quads', 'hamstrings', 'glutes', 'calves'],
  upper: ['chest', 'lats', 'upper_back', 'shoulders', 'biceps', 'triceps'],
  lower: ['quads', 'hamstrings', 'glutes', 'calves', 'abs'],
  full_body: ['quads', 'chest', 'lats', 'hamstrings', 'shoulders', 'abs'],
};

const STARTING_WEIGHT_BY_LEVEL: Record<string, { compound: number; iso: number; bar: number }> = {
  beginner: { compound: 65, iso: 20, bar: 95 },
  intermediate: { compound: 115, iso: 35, bar: 145 },
  advanced: { compound: 165, iso: 50, bar: 205 },
};

function roundToIncrement(weight: number, inc = 5): number {
  return Math.max(0, Math.round(weight / inc) * inc);
}

/**
 * Recommends weight, reps, sets, warm-ups, and progressive overload note for an exercise
 * based on historical performance, fitness goal, and experience level.
 */
export function buildRecommendedExercise(
  def: ExerciseDefinition,
  gym: GymProfile,
  statsMap: Record<string, ExerciseStats>,
  supersetGroup: string | null = null
): ActiveWorkoutExercise {
  const gp = GOAL_PARAMS[gym.goal] || GOAL_PARAMS.hypertrophy;
  const isCompound = def.category === 'compound';
  const workingSetCount = isCompound ? gp.compoundSets : gp.isoSets;
  let targetReps = isCompound ? gp.compoundReps : gp.isoReps;
  let targetWeight = 0;
  let progressionNote = 'Recommended starting load';

  const stats = statsMap[def.id];
  const prev = stats?.lastSession || null;

  if (def.metricType === 'timed') {
    const prevDur = prev?.sets[0]?.durationSec || prev?.sets[0]?.reps || gp.timedSec;
    targetReps = Math.min(300, Math.max(15, prevDur));
    progressionNote = prev ? `Defaulted to last hold (${targetReps}s)` : 'Core / conditioning interval';
  } else if (def.metricType === 'bodyweight_reps') {
    if (prev && prev.sets.length > 0) {
      const avgReps = Math.round(prev.sets.reduce((s, x) => s + x.reps, 0) / prev.sets.length);
      const avgRpe = prev.sets.reduce((s, x) => s + (x.rpe || 8), 0) / prev.sets.length;
      targetReps = avgReps;
      if (avgRpe <= 8.2) {
        progressionNote = `Defaulted to last (${avgReps} reps) · Try +1 rep today`;
      } else {
        progressionNote = `Matched last session (${avgReps} reps)`;
      }
    } else {
      targetReps = gym.experience === 'beginner' ? 8 : gym.experience === 'advanced' ? 14 : 10;
      progressionNote = 'Bodyweight target';
    }
  } else {
    // Weighted exercise: default to exact weights used earlier, with progressive overload cue
    if (prev && prev.sets.length > 0) {
      const topSet = prev.sets.reduce((best, cur) => (cur.weight >= best.weight ? cur : best), prev.sets[0]);
      const avgRpe = prev.sets.reduce((s, x) => s + (x.rpe || 8), 0) / prev.sets.length;
      const allHitMin = prev.sets.every((s) => s.reps >= Math.max(4, targetReps - 1));
      const inc = def.barWeight > 0 ? 5 : topSet.weight >= 50 ? 5 : 2.5;

      // Default to last used weight & reps
      targetWeight = topSet.weight;
      targetReps = topSet.reps;

      if (allHitMin && avgRpe <= 8.3) {
        progressionNote = `Defaulted to last (${topSet.weight} lb × ${topSet.reps}) · Try +${inc} lb today`;
      } else if (avgRpe <= 8.8) {
        progressionNote = `Defaulted to last (${topSet.weight} lb × ${topSet.reps}) · Try +1 rep today`;
      } else {
        progressionNote = `Matched last (${topSet.weight} lb × ${topSet.reps}, high RPE)`;
      }
    } else {
      // Cold-start intelligent estimate by equipment & experience
      const base = STARTING_WEIGHT_BY_LEVEL[gym.experience] || STARTING_WEIGHT_BY_LEVEL.intermediate;
      if (def.barWeight >= 45) {
        targetWeight = def.primaryMuscles.some((m) => m === 'quads' || m === 'glutes' || m === 'hamstrings')
          ? roundToIncrement(base.bar * 1.15, 5)
          : roundToIncrement(base.bar * 0.85, 5);
      } else if (def.equipment.includes('dumbbells') || def.equipment.includes('kettlebells')) {
        targetWeight = isCompound ? roundToIncrement(base.compound * 0.45, 5) : roundToIncrement(base.iso * 0.65, 2.5);
      } else {
        targetWeight = isCompound ? roundToIncrement(base.compound * 0.85, 5) : roundToIncrement(base.iso * 1.4, 5);
      }
      targetWeight = Math.max(def.barWeight || 10, targetWeight);
    }
  }

  const sets: WorkoutSet[] = [];

  // Auto-generate warm-up sets for heavy primary compounds when enabled
  if (gym.warmupEnabled && isCompound && def.metricType === 'weight_reps' && targetWeight >= 95) {
    const wu1 = Math.max(def.barWeight || 20, roundToIncrement(targetWeight * 0.5, 5));
    const wu2 = Math.max(wu1, roundToIncrement(targetWeight * 0.72, 5));
    sets.push({
      id: uid(),
      isWarmup: true,
      weight: wu1,
      reps: 8,
      durationSec: 0,
      rpe: 5,
      completed: false,
    });
    if (wu2 > wu1 && targetWeight >= 135) {
      sets.push({
        id: uid(),
        isWarmup: true,
        weight: wu2,
        reps: 5,
        durationSec: 0,
        rpe: 6,
        completed: false,
      });
    }
  }

  const effectiveSetCount = prev && prev.sets.length > 0 ? prev.sets.length : workingSetCount;

  for (let i = 0; i < effectiveSetCount; i++) {
    const prevSet = prev?.sets[i] || (prev?.sets.length ? prev.sets[prev.sets.length - 1] : undefined);
    const setWeight =
      prevSet !== undefined && def.metricType !== 'timed' ? prevSet.weight : targetWeight;
    const setReps =
      def.metricType === 'timed'
        ? 0
        : prevSet !== undefined && prevSet.reps > 0
          ? prevSet.reps
          : targetReps;
    const setDuration =
      def.metricType === 'timed'
        ? prevSet?.durationSec || targetReps
        : 0;

    sets.push({
      id: uid(),
      isWarmup: false,
      weight: setWeight,
      reps: setReps,
      durationSec: setDuration,
      rpe: prevSet?.rpe || 8,
      completed: false,
      previousWeight: prevSet?.weight,
      previousReps: prevSet?.reps,
    });
  }

  return {
    instanceId: uid(),
    exerciseId: def.id,
    name: def.name,
    supersetGroup,
    restSec: Math.round((def.defaultRestSec * gp.restMult) / 15) * 15,
    progressionNote,
    sets,
  };
}

/**
 * Fitbod-style Smart Workout Generator:
 * - Picks target muscles from Fresh Muscle Recovery (or chosen split / custom muscles)
 * - Filters by active Gym Profile equipment & user exercise preferences (more/less/exclude)
 * - Orders primary heavy compounds first, secondary accessories next, and pairs isolations into Supersets
 */
export function generateSmartWorkout(params: {
  gym: GymProfile;
  recovery: Record<MuscleId, MuscleRecoveryState>;
  statsMap: Record<string, ExerciseStats>;
  preferences: Record<string, ExercisePreference>;
  splitOverride?: SplitType;
  customMuscles?: MuscleId[];
  seedOffset?: number;
}): ActiveWorkout {
  const { gym, recovery, statsMap, preferences, splitOverride, customMuscles, seedOffset = 0 } = params;
  const split = splitOverride || gym.splitPreference || 'fresh_muscles';

  // 1. Determine Target Muscles
  let targetMuscles: MuscleId[] = [];
  let title = '';

  if (split === 'custom' && customMuscles && customMuscles.length > 0) {
    targetMuscles = [...customMuscles];
    title = customMuscles
      .slice(0, 3)
      .map((m) => MUSCLE_MAP[m].shortName)
      .join(', ');
  } else if (split === 'fresh_muscles') {
    // Score logical training clusters (Push, Pull, Lower) by average freshness of their primary muscles
    const clusters: { name: string; muscles: MuscleId[] }[] = [
      { name: 'Back, Lats & Biceps', muscles: ['lats', 'upper_back', 'biceps', 'traps'] },
      { name: 'Chest, Shoulders & Triceps', muscles: ['chest', 'shoulders', 'triceps'] },
      { name: 'Quads, Glutes & Hamstrings', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
      { name: 'Upper Body Fresh Focus', muscles: ['chest', 'lats', 'shoulders', 'biceps', 'triceps'] },
    ];
    const ranked = clusters
      .map((c) => {
        const avg = c.muscles.reduce((s, m) => s + (recovery[m]?.recoveryPct ?? 100), 0) / c.muscles.length;
        return { ...c, avg };
      })
      .sort((a, b) => b.avg - a.avg);

    const bestCluster = ranked[seedOffset % Math.min(2, ranked.length)];
    targetMuscles = bestCluster.muscles;
    title = `Fresh Muscles — ${bestCluster.name}`;
  } else {
    targetMuscles = SPLIT_MUSCLE_POOLS[split as Exclude<SplitType, 'fresh_muscles' | 'custom'>] || [
      'chest',
      'lats',
      'quads',
    ];
    const splitTitles: Record<string, string> = {
      push: 'Push — Chest, Shoulders & Triceps',
      pull: 'Pull — Back, Lats & Biceps',
      legs: 'Legs — Quads, Hamstrings & Glutes',
      upper: 'Upper Body Strength',
      lower: 'Lower Body Power',
      full_body: 'Full Body Conditioning',
    };
    title = splitTitles[split] || 'Smart Workout';
  }

  // 2. Determine Exercise Count based on Workout Duration
  const targetCount = Math.max(3, Math.min(8, Math.round(gym.durationMin / 8.5)));

  // 3. Filter exercises by gym equipment and exclusions
  const available = getExercisesForEquipment(gym.equipment).filter(
    (ex) => preferences[ex.id] !== 'exclude'
  );

  const selected: ExerciseDefinition[] = [];
  const usedIds = new Set<string>();
  const usedPatterns = new Set<string>();

  const scoreExercise = (ex: ExerciseDefinition, desiredMuscle: MuscleId, wantCompound: boolean): number => {
    let score = 0;
    if (ex.primaryMuscles.includes(desiredMuscle)) score += 40;
    else if (ex.secondaryMuscles.includes(desiredMuscle)) score += 12;

    if (wantCompound && ex.category === 'compound') score += 25;
    if (!wantCompound && ex.category === 'isolation') score += 18;

    // Prefer barbell/dumbbell/cable over pure bodyweight when gym has equipment
    if (gym.equipment.length > 0 && ex.equipment.length > 0) score += 14;
    if (ex.equipment.includes('barbell') && wantCompound) score += 8;

    // Freshness bonus for all primary muscles involved
    const avgFresh =
      ex.primaryMuscles.reduce((s, m) => s + (recovery[m]?.recoveryPct ?? 100), 0) /
      ex.primaryMuscles.length;
    score += avgFresh * 0.2;

    // Avoid repeating same movement pattern back-to-back
    if (usedPatterns.has(ex.movementPattern) && ex.movementPattern !== 'isolation') score -= 18;

    // User preferences
    const pref = preferences[ex.id];
    if (pref === 'more') score += 26;
    if (pref === 'less') score -= 24;

    // Variety rotation when regenerating
    const hash = (ex.id.charCodeAt(0) * 17 + ex.id.charCodeAt(ex.id.length - 1) * 31 + seedOffset * 13) % 19;
    score += hash;

    return score;
  };

  // Pick exercises cycling through target muscles: first pass compounds, second pass accessories/isolations
  for (let pass = 0; pass < 3 && selected.length < targetCount; pass++) {
    const wantCompound = pass === 0;
    for (const muscle of targetMuscles) {
      if (selected.length >= targetCount) break;
      const candidates = available
        .filter((ex) => !usedIds.has(ex.id) && ex.category !== 'cardio' && ex.primaryMuscles.includes(muscle))
        .map((ex) => ({ ex, score: scoreExercise(ex, muscle, wantCompound) }))
        .sort((a, b) => b.score - a.score);

      if (candidates.length > 0) {
        const pick = candidates[0].ex;
        selected.push(pick);
        usedIds.add(pick.id);
        usedPatterns.add(pick.movementPattern);
      }
    }
  }

  // Optional core finisher if room and not already included
  if (selected.length < targetCount && !targetMuscles.includes('abs')) {
    const coreCandidates = available.filter((ex) => !usedIds.has(ex.id) && ex.primaryMuscles.includes('abs'));
    if (coreCandidates.length > 0) {
      const pick = coreCandidates[seedOffset % coreCandidates.length];
      selected.push(pick);
      usedIds.add(pick.id);
    }
  }

  // Optional cardio finisher when enabled in gym profile
  if (gym.cardioEnabled) {
    const cardioCandidates = available.filter((ex) => !usedIds.has(ex.id) && ex.category === 'cardio');
    if (cardioCandidates.length > 0) {
      selected.push(cardioCandidates[seedOffset % cardioCandidates.length]);
    }
  }

  // Sort: primary compounds first, then isolations, then core, then cardio
  const orderRank = (ex: ExerciseDefinition) => {
    if (ex.category === 'compound') return 0;
    if (ex.category === 'bodyweight') return 1;
    if (ex.category === 'isolation') return 2;
    if (ex.category === 'core') return 3;
    return 4;
  };
  selected.sort((a, b) => orderRank(a) - orderRank(b));

  // Build active workout exercises + intelligent Superset pairing on trailing isolations/accessories
  const built: ActiveWorkoutExercise[] = selected.map((def, idx) => {
    // Only give warm-ups to the first 1-2 primary compounds
    const gymForEx = idx < 2 ? gym : { ...gym, warmupEnabled: false };
    return buildRecommendedExercise(def, gymForEx, statsMap, null);
  });

  if (gym.supersetsEnabled && built.length >= 4) {
    // Pair last two non-cardio accessory/isolation exercises with distinct primary muscles into Superset A
    const lastIdx = built.length - 1;
    const prevIdx = built.length - 2;
    const exA = EXERCISE_MAP[built[prevIdx].exerciseId];
    const exB = EXERCISE_MAP[built[lastIdx].exerciseId];
    if (exA && exB && exA.category !== 'cardio' && exB.category !== 'cardio') {
      const overlaps = exA.primaryMuscles.some((m) => exB.primaryMuscles.includes(m));
      if (!overlaps) {
        built[prevIdx].supersetGroup = 'A';
        built[lastIdx].supersetGroup = 'A';
      }
    }
  }

  return {
    id: uid(),
    gymProfileId: gym.id,
    title,
    splitType: split,
    targetMuscles,
    startedAt: null,
    exercises: built,
  };
}

export function buildWorkoutFromRoutine(
  routine: SavedRoutine,
  gym: GymProfile,
  statsMap: Record<string, ExerciseStats>
): ActiveWorkout {
  const targetSet = new Set<MuscleId>();
  const exercises: ActiveWorkoutExercise[] = [];

  for (const item of routine.exercises) {
    const def = EXERCISE_MAP[item.exerciseId];
    if (!def) continue;
    def.primaryMuscles.forEach((m) => targetSet.add(m));
    const rec = buildRecommendedExercise(def, gym, statsMap, item.supersetGroup || null);
    // Adjust working set count to match saved routine
    const warmups = rec.sets.filter((s) => s.isWarmup);
    const working = rec.sets.filter((s) => !s.isWarmup);
    while (working.length < item.sets) {
      const template = working[working.length - 1] || {
        isWarmup: false,
        weight: 0,
        reps: item.reps || 10,
        durationSec: 0,
        rpe: 8,
        completed: false,
      };
      working.push({ ...template, id: uid(), completed: false });
    }
    rec.sets = [...warmups, ...working.slice(0, item.sets)];
    exercises.push(rec);
  }

  return {
    id: uid(),
    gymProfileId: gym.id,
    title: routine.name,
    splitType: 'custom',
    targetMuscles: Array.from(targetSet),
    startedAt: null,
    exercises,
  };
}

/**
 * Starts a fresh ActiveWorkout cloned from a previous WorkoutSession, pre-filling every set
 * with the exact weights, reps, and durations used in that session (unchecked & ready to log).
 */
export function buildWorkoutFromSession(
  session: WorkoutSession,
  gym: GymProfile
): ActiveWorkout {
  const gp = GOAL_PARAMS[gym.goal] || GOAL_PARAMS.hypertrophy;
  const targetSet = new Set<MuscleId>();
  const exercises: ActiveWorkoutExercise[] = [];

  for (const ex of session.exercises) {
    const def = EXERCISE_MAP[ex.exerciseId];
    if (def) {
      def.primaryMuscles.forEach((m) => targetSet.add(m));
    }
    const sets: WorkoutSet[] = ex.sets.map((s) => ({
      id: uid(),
      isWarmup: Boolean(s.isWarmup),
      weight: s.weight || 0,
      reps: s.reps || 0,
      durationSec: s.durationSec || 0,
      rpe: s.rpe || 8,
      completed: false,
      previousWeight: s.isWarmup ? undefined : s.weight,
      previousReps: s.isWarmup ? undefined : s.reps,
    }));

    const working = sets.filter((s) => !s.isWarmup);
    const topSet = working.reduce(
      (best, cur) => (cur.weight >= best.weight ? cur : best),
      working[0] || sets[0]
    );

    exercises.push({
      instanceId: uid(),
      exerciseId: ex.exerciseId,
      name: ex.name || def?.name || ex.exerciseId,
      supersetGroup: ex.supersetGroup || null,
      restSec: def ? Math.round((def.defaultRestSec * gp.restMult) / 15) * 15 : 90,
      progressionNote: topSet
        ? topSet.weight > 0
          ? `Loaded earlier weights (${topSet.weight} lb × ${topSet.reps})`
          : `Loaded earlier session (${topSet.reps} reps)`
        : undefined,
      sets,
    });
  }

  return {
    id: uid(),
    gymProfileId: gym.id,
    title: session.title,
    splitType: (session.splitType as SplitType) || 'custom',
    targetMuscles: Array.from(targetSet),
    startedAt: null,
    exercises,
  };
}

export function getSimilarExercises(
  exerciseId: string,
  availableEquipment: string[],
  excludeIds: string[] = []
): ExerciseDefinition[] {
  const current = EXERCISE_MAP[exerciseId];
  if (!current) return [];
  const excluded = new Set([exerciseId, ...excludeIds]);
  const pool = getExercisesForEquipment(availableEquipment).filter((ex) => !excluded.has(ex.id));

  return pool
    .map((ex) => {
      let score = 0;
      for (const m of current.primaryMuscles) {
        if (ex.primaryMuscles.includes(m)) score += 40;
        else if (ex.secondaryMuscles.includes(m)) score += 10;
      }
      if (ex.movementPattern === current.movementPattern) score += 25;
      if (ex.category === current.category) score += 15;
      return { ex, score };
    })
    .filter((item) => item.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((item) => item.ex);
}

export function searchExercises(
  query: string,
  muscleFilter: MuscleId | 'all',
  equipmentOnly: string[] | null
): ExerciseDefinition[] {
  const q = query.trim().toLowerCase();
  const base = equipmentOnly ? getExercisesForEquipment(equipmentOnly) : EXERCISES;
  return base.filter((ex) => {
    if (muscleFilter !== 'all') {
      const hits =
        ex.primaryMuscles.includes(muscleFilter) || ex.secondaryMuscles.includes(muscleFilter);
      if (!hits) return false;
    }
    if (!q) return true;
    return (
      ex.name.toLowerCase().includes(q) ||
      ex.primaryMuscles.some((m) => MUSCLE_MAP[m].name.toLowerCase().includes(q)) ||
      ex.category.toLowerCase().includes(q)
    );
  });
}
