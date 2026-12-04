import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BookmarkPlus,
  Building2,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Info,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLE_MAP, PRIMARY_DISPLAY_MUSCLES } from '../data/muscles';
import {
  calcEpley1RM,
  detectWorkoutPRs,
  ExerciseStats,
  formatWeight,
  getWorkoutHistoryForTitle,
  toStorageLb,
} from '../engine/analytics';
import { getRecoveryColor } from '../engine/recovery';
import {
  buildRecommendedExercise,
  getSimilarExercises,
  searchExercises,
} from '../engine/workoutGenerator';
import {
  ActiveWorkout,
  ActiveWorkoutExercise,
  ExerciseDefinition,
  ExercisePreference,
  FitnessGoal,
  GymProfile,
  MuscleId,
  MuscleRecoveryState,
  PersonalRecordEvent,
  PublishedWorkout,
  SavedRoutineExercise,
  SplitType,
  WorkoutSession,
} from '../types';
import { BodyHeatmap } from './BodyHeatmap';
import { ExerciseDetailModal } from './ExerciseDetailModal';
import { PlateCalculatorModal } from './PlateCalculatorModal';

interface WorkoutTabProps {
  workout: ActiveWorkout;
  workouts: WorkoutSession[];
  activeGym: GymProfile;
  gyms: GymProfile[];
  publishedWorkouts: PublishedWorkout[];
  recovery: Record<MuscleId, MuscleRecoveryState>;
  statsMap: Record<string, ExerciseStats>;
  preferences: Record<string, ExercisePreference>;
  unit: 'lb' | 'kg';
  isDark: boolean;
  soundEnabled: boolean;
  onUpdateWorkout: (next: ActiveWorkout) => void;
  onRegenerate: (opts?: { splitOverride?: SplitType; customMuscles?: MuscleId[] }) => void;
  onSwitchGym: (gymId: string) => Promise<void>;
  onUpdateGymQuick: (patch: Partial<GymProfile>) => Promise<void>;
  onFinishWorkout: (payload: {
    durationSec: number;
    perceivedExertion: number;
    notes: string;
    prs: PersonalRecordEvent[];
  }) => Promise<void>;
  onSaveRoutine: (name: string, description: string, exercises: SavedRoutineExercise[]) => Promise<void>;
  onLoadPublishedWorkout: (w: PublishedWorkout) => void;
  onRepeatWorkout: (session: WorkoutSession) => void;
  onDeleteWorkout: (id: string) => Promise<void>;
  onRemoveActiveWorkout: () => void;
  onSetPreference: (exerciseId: string, pref: ExercisePreference) => Promise<void>;
}

const SPLIT_LABELS: Record<SplitType, string> = {
  fresh_muscles: 'Fresh Muscles',
  push: 'Push',
  pull: 'Pull',
  legs: 'Legs',
  upper: 'Upper Body',
  lower: 'Lower Body',
  full_body: 'Full Body',
  custom: 'Targeted',
};

const GOAL_LABELS: Record<FitnessGoal, string> = {
  hypertrophy: 'Hypertrophy',
  strength: 'Strength',
  muscle_tone: 'Muscle Tone',
  athletic: 'Athletic',
  weight_loss: 'Fat Loss',
};

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio context restriction
  }
}

export const WorkoutTab: React.FC<WorkoutTabProps> = ({
  workout,
  workouts,
  activeGym,
  gyms,
  publishedWorkouts,
  recovery,
  statsMap,
  preferences,
  unit,
  isDark,
  soundEnabled,
  onUpdateWorkout,
  onRegenerate,
  onSwitchGym,
  onUpdateGymQuick,
  onFinishWorkout,
  onSaveRoutine,
  onLoadPublishedWorkout,
  onRepeatWorkout,
  onDeleteWorkout,
  onRemoveActiveWorkout,
  onSetPreference,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (workout.exercises[0]) init[workout.exercises[0].instanceId] = true;
    return init;
  });

  // Modals & sheets
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyScope, setHistoryScope] = useState<'this' | 'all'>('this');
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [swapTargetIndex, setSwapTargetIndex] = useState<number | null>(null);
  const [detailEx, setDetailEx] = useState<ExerciseDefinition | null>(null);
  const [plateModal, setPlateModal] = useState<{ weight: number; barWeight: number } | null>(null);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showRoutineModal, setShowRoutineModal] = useState(false);

  const liveCoachWorkouts = useMemo(
    () => publishedWorkouts.filter((w) => w.isPublished),
    [publishedWorkouts]
  );

  const thisWorkoutHistory = useMemo(
    () => getWorkoutHistoryForTitle(workouts, workout.title),
    [workouts, workout.title]
  );

  const openHistoryModal = () => {
    setHistoryScope(thisWorkoutHistory.length > 0 ? 'this' : 'all');
    setShowHistoryModal(true);
  };

  // Add exercise search state
  const [addQuery, setAddQuery] = useState('');
  const [addMuscle, setAddMuscle] = useState<MuscleId | 'all'>('all');

  // Custom muscle picker in Config modal
  const [pickedMuscles, setPickedMuscles] = useState<MuscleId[]>(workout.targetMuscles || []);

  // Finish modal fields
  const [finishRpe, setFinishRpe] = useState(8);
  const [finishNotes, setFinishNotes] = useState('');
  const [finishing, setFinishing] = useState(false);

  // Save routine modal fields
  const [routineName, setRoutineName] = useState(workout.title);
  const [routineDesc, setRoutineDesc] = useState('');

  // Floating Rest Timer
  const [restRemaining, setRestRemaining] = useState(0);
  const [restLabel, setRestLabel] = useState('');

  // Live Elapsed Session Clock
  const [elapsedSec, setElapsedSec] = useState(0);

  // Auto-expand first exercise whenever workout ID changes
  useEffect(() => {
    if (workout.exercises[0]) {
      setExpandedIds({ [workout.exercises[0].instanceId]: true });
    }
    setPickedMuscles(workout.targetMuscles || []);
    setRoutineName(workout.title);
  }, [workout.id]);

  // Rest timer ticker
  useEffect(() => {
    if (restRemaining <= 0) return;
    const id = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          if (soundEnabled) playChime();
          try {
            navigator.vibrate?.(200);
          } catch {
            // ignore
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemaining > 0, soundEnabled]);

  // Elapsed workout clock ticker
  useEffect(() => {
    if (!workout.startedAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - workout.startedAt!) / 1000)));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [workout.startedAt]);

  const progressStats = useMemo(() => {
    let totalSets = 0;
    let doneSets = 0;
    let totalVolume = 0;
    let totalReps = 0;

    for (const ex of workout.exercises) {
      for (const s of ex.sets) {
        totalSets += 1;
        if (s.completed) {
          doneSets += 1;
          if (!s.isWarmup) {
            totalVolume += s.weight * s.reps;
            totalReps += s.reps;
          }
        }
      }
    }
    return { totalSets, doneSets, totalVolume: Math.round(totalVolume), totalReps };
  }, [workout]);

  const livePRs = useMemo(
    () => detectWorkoutPRs(workout.exercises, statsMap),
    [workout.exercises, statsMap]
  );

  const toggleExpand = (instanceId: string) => {
    setExpandedIds((prev) => ({ ...prev, [instanceId]: !prev[instanceId] }));
  };

  const updateExercise = (
    exIdx: number,
    updater: (ex: ActiveWorkoutExercise) => ActiveWorkoutExercise
  ) => {
    const nextExercises = workout.exercises.map((ex, i) => (i === exIdx ? updater(ex) : ex));
    onUpdateWorkout({ ...workout, exercises: nextExercises });
  };

  const toggleSetComplete = (exIdx: number, setIdx: number) => {
    const ex = workout.exercises[exIdx];
    const target = ex.sets[setIdx];
    const nextDone = !target.completed;

    // Check if this set beats historical 1RM PR
    const prior = statsMap[ex.exerciseId];
    let isPR = false;
    if (nextDone && !target.isWarmup && prior && target.weight > 0 && target.reps > 0) {
      const est = calcEpley1RM(target.weight, target.reps);
      if (est > prior.best1RM + 0.5) isPR = true;
    }

    const nextExercises = workout.exercises.map((item, i) => {
      if (i !== exIdx) return item;
      return {
        ...item,
        sets: item.sets.map((s, si) =>
          si === setIdx ? { ...s, completed: nextDone, isPR } : s
        ),
      };
    });

    onUpdateWorkout({
      ...workout,
      startedAt: workout.startedAt || Date.now(),
      exercises: nextExercises,
    });

    if (nextDone) {
      setRestRemaining(ex.restSec || 90);
      setRestLabel(ex.name);
    }
  };

  const handleSetFieldChange = (
    exIdx: number,
    setIdx: number,
    field: 'weight' | 'reps' | 'durationSec' | 'rpe' | 'isWarmup',
    rawValue: number | boolean
  ) => {
    updateExercise(exIdx, (ex) => ({
      ...ex,
      sets: ex.sets.map((s, i) => {
        if (i !== setIdx) return s;
        if (field === 'weight') {
          return { ...s, weight: toStorageLb(Number(rawValue) || 0, unit) };
        }
        return { ...s, [field]: rawValue };
      }),
    }));
  };

  const addSetToExercise = (exIdx: number) => {
    updateExercise(exIdx, (ex) => {
      const last = ex.sets[ex.sets.length - 1] || {
        isWarmup: false,
        weight: 0,
        reps: 10,
        durationSec: 0,
        rpe: 8,
      };
      return {
        ...ex,
        sets: [
          ...ex.sets,
          {
            ...last,
            id: Math.random().toString(36).slice(2, 10),
            isWarmup: false,
            completed: false,
            isPR: false,
          },
        ],
      };
    });
  };

  const removeLastSet = (exIdx: number) => {
    updateExercise(exIdx, (ex) => {
      if (ex.sets.length <= 1) return ex;
      return { ...ex, sets: ex.sets.slice(0, -1) };
    });
  };

  const moveExercise = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= workout.exercises.length) return;
    const copy = [...workout.exercises];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onUpdateWorkout({ ...workout, exercises: copy });
  };

  const removeExercise = (idx: number) => {
    const copy = workout.exercises.filter((_, i) => i !== idx);
    onUpdateWorkout({ ...workout, exercises: copy });
  };

  const swapExercise = (idx: number, newDef: ExerciseDefinition) => {
    const current = workout.exercises[idx];
    const replacement = buildRecommendedExercise(
      newDef,
      { ...activeGym, warmupEnabled: false },
      statsMap,
      current.supersetGroup || null
    );
    const copy = workout.exercises.map((ex, i) => (i === idx ? replacement : ex));
    onUpdateWorkout({ ...workout, exercises: copy });
    setExpandedIds((prev) => ({ ...prev, [replacement.instanceId]: true }));
    setSwapTargetIndex(null);
  };

  const appendExercise = (def: ExerciseDefinition) => {
    const built = buildRecommendedExercise(
      def,
      { ...activeGym, warmupEnabled: false },
      statsMap,
      null
    );
    onUpdateWorkout({
      ...workout,
      exercises: [...workout.exercises, built],
    });
    setExpandedIds((prev) => ({ ...prev, [built.instanceId]: true }));
    setShowAddModal(false);
    setAddQuery('');
  };

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const swapCandidates = useMemo(() => {
    if (swapTargetIndex === null) return [];
    const cur = workout.exercises[swapTargetIndex];
    if (!cur) return [];
    return getSimilarExercises(
      cur.exerciseId,
      activeGym.equipment,
      workout.exercises.map((e) => e.exerciseId)
    );
  }, [swapTargetIndex, workout.exercises, activeGym.equipment]);

  const addCandidates = useMemo(
    () => searchExercises(addQuery, addMuscle, null).slice(0, 40),
    [addQuery, addMuscle]
  );

  const handleConfirmFinish = async () => {
    setFinishing(true);
    try {
      const durationSec = elapsedSec >= 60 ? elapsedSec : Math.max(600, progressStats.doneSets * 120);
      await onFinishWorkout({
        durationSec,
        perceivedExertion: finishRpe,
        notes: finishNotes,
        prs: livePRs,
      });
      setShowFinishModal(false);
      setFinishNotes('');
      setRestRemaining(0);
    } finally {
      setFinishing(false);
    }
  };

  const handleConfirmSaveRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineName.trim()) return;
    const exercises: SavedRoutineExercise[] = workout.exercises.map((ex) => {
      const working = ex.sets.filter((s) => !s.isWarmup);
      return {
        exerciseId: ex.exerciseId,
        sets: Math.max(1, working.length),
        reps: working[0]?.reps || 10,
        supersetGroup: ex.supersetGroup || null,
      };
    });
    await onSaveRoutine(routineName.trim(), routineDesc.trim(), exercises);
    setShowRoutineModal(false);
    setRoutineDesc('');
  };

  return (
    <div className="stack-md">
      {/* Header & Gym Switcher */}
      <div className="page-header" style={{ marginBottom: 6 }}>
        <div style={{ minWidth: 0 }}>
          <h1 className="page-title">{workout.title}</h1>
          <p className="page-subtitle">
            {workout.exercises.length} exercises · ~{activeGym.durationMin} min ·{' '}
            {GOAL_LABELS[activeGym.goal]}
            {workout.startedAt ? ` · Live ${formatClock(elapsedSec)}` : ''}
            {thisWorkoutHistory.length > 0
              ? ` · Done ${thisWorkoutHistory.length}×`
              : ''}
          </p>
        </div>
        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          <button
            className="icon-btn"
            title="View workout history"
            onClick={openHistoryModal}
            id="btn-workout-history"
          >
            <History size={16} />
          </button>
          <button
            className="icon-btn"
            title="Save workout as reusable routine"
            onClick={() => setShowRoutineModal(true)}
          >
            <BookmarkPlus size={16} />
          </button>
          <button
            className="icon-btn"
            title="Regenerate fresh workout variations"
            onClick={() => onRegenerate()}
            id="btn-regenerate-workout"
          >
            <RefreshCw size={16} />
          </button>
          <button
            className="icon-btn"
            title="Remove whole workout"
            onClick={() => setShowDiscardModal(true)}
            id="btn-remove-workout-icon"
          >
            <Trash2 size={16} color="var(--fatigued)" />
          </button>
        </div>
      </div>

      {/* Fitbod-style Horizontal Quick Config Strip */}
      <div className="workout-config-strip">
        <label className="config-pill" style={{ cursor: 'pointer' }}>
          <Building2 size={14} color="var(--accent)" />
          <select
            value={activeGym.id}
            onChange={(e) => onSwitchGym(e.target.value)}
            style={{
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontWeight: 600,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            {gyms.map((g) => (
              <option key={g.id} value={g.id} style={{ background: 'var(--bg-elevated)' }}>
                {g.name}
              </option>
            ))}
          </select>
        </label>

        <button
          className="config-pill"
          onClick={openHistoryModal}
          id="btn-workout-history-pill"
        >
          <History size={13} color="var(--accent)" />
          History ({workouts.length})
        </button>

        {liveCoachWorkouts.length > 0 && (
          <button
            className="config-pill"
            onClick={() => setShowCoachModal(true)}
            id="btn-coach-plans"
          >
            <Sparkles size={13} color="var(--accent)" />
            Coach Plans ({liveCoachWorkouts.length})
          </button>
        )}

        <button className="config-pill" onClick={() => setShowConfigModal(true)}>
          <SlidersHorizontal size={13} color="var(--accent)" />
          <span className="label">Split:</span> {SPLIT_LABELS[workout.splitType]}
        </button>

        <button className="config-pill" onClick={() => setShowConfigModal(true)}>
          <Clock size={13} /> {activeGym.durationMin}m
        </button>

        <button className="config-pill" onClick={() => setShowConfigModal(true)}>
          <Sparkles size={13} />
          {activeGym.warmupEnabled ? 'Warm-ups On' : 'No Warm-ups'}
        </button>

        <button className="config-pill" onClick={() => setShowConfigModal(true)}>
          <Repeat size={13} />
          {activeGym.supersetsEnabled ? 'Supersets On' : 'Straight Sets'}
        </button>
      </div>

      {/* Target Muscles Preview + Live Session Progress */}
      <div className="card card-compact">
        <div className="row" style={{ alignItems: 'center', gap: 14 }}>
          <div style={{ width: 118, flexShrink: 0 }}>
            <BodyHeatmap
              recovery={recovery}
              highlightedMuscles={workout.targetMuscles}
              isDark={isDark}
              compact
            />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="xs-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                Target Muscles
              </span>
              <span className="xs-muted tabular">
                {progressStats.doneSets}/{progressStats.totalSets} sets
              </span>
            </div>

            <div className="row-wrap" style={{ marginBottom: 10, gap: 5 }}>
              {workout.targetMuscles.slice(0, 5).map((m) => {
                const pct = recovery[m]?.recoveryPct ?? 100;
                return (
                  <span key={m} className="pill-tag pill-neutral tabular">
                    {MUSCLE_MAP[m]?.shortName || m}{' '}
                    <span style={{ color: getRecoveryColor(pct) }}>{pct}%</span>
                  </span>
                );
              })}
            </div>

            <div className="progress-track">
              <div
                className={`progress-fill ${progressStats.doneSets === progressStats.totalSets && progressStats.totalSets > 0 ? 'fresh' : ''}`}
                style={{
                  width: `${progressStats.totalSets ? Math.round((progressStats.doneSets / progressStats.totalSets) * 100) : 0}%`,
                }}
              />
            </div>

            <div className="row-between" style={{ marginTop: 8, fontSize: 12 }}>
              <span className="muted tabular">
                Vol: <strong>{formatWeight(progressStats.totalVolume, unit).toLocaleString()} {unit}</strong>
              </span>
              {livePRs.length > 0 && (
                <span className="pill-tag pill-pr">
                  <Award size={11} /> {livePRs.length} New PR{livePRs.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Exercise Cards */}
      <div className="stack-sm">
        {workout.exercises.map((ex, exIdx) => {
          const def = EXERCISE_MAP[ex.exerciseId];
          const isExpanded = !!expandedIds[ex.instanceId];
          const doneCount = ex.sets.filter((s) => s.completed).length;
          const allDone = doneCount === ex.sets.length && ex.sets.length > 0;
          const workingSets = ex.sets.filter((s) => !s.isWarmup);
          const isTimed = def?.metricType === 'timed';
          const isBodyweight = def?.metricType === 'bodyweight_reps';
          const firstWorking = workingSets[0] || ex.sets[0];

          return (
            <div
              key={ex.instanceId}
              className={`exercise-card ${ex.supersetGroup ? 'superset-grouped' : ''}`}
            >
              <div className="exercise-card-header" onClick={() => toggleExpand(ex.instanceId)}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  {ex.supersetGroup && (
                    <div className="superset-badge">
                      <Repeat size={11} /> Superset {ex.supersetGroup}
                    </div>
                  )}
                  <div className="row" style={{ gap: 7 }}>
                    <h3 className="exercise-name">{ex.name}</h3>
                    {allDone && (
                      <span className="pill-tag pill-fresh">
                        <Check size={11} /> Done
                      </span>
                    )}
                  </div>
                  <div className="exercise-meta tabular">
                    <span>
                      {workingSets.length} sets
                      {ex.sets.length > workingSets.length
                        ? ` (+${ex.sets.length - workingSets.length} warm-up)`
                        : ''}
                    </span>
                    <span>·</span>
                    <span>
                      {isTimed
                        ? `${firstWorking?.durationSec || 45}s`
                        : isBodyweight
                          ? `${firstWorking?.reps || 10} reps`
                          : `${formatWeight(firstWorking?.weight || 0, unit)} ${unit} × ${firstWorking?.reps || 10}`}
                    </span>
                    <span>·</span>
                    <span>
                      {doneCount}/{ex.sets.length} logged
                    </span>
                  </div>
                  {ex.progressionNote && (
                    <div className="progression-banner">
                      <TrendingUp size={12} /> {ex.progressionNote}
                    </div>
                  )}
                </div>

                <div className="row" style={{ gap: 4 }}>
                  {def && (
                    <button
                      className="icon-btn"
                      title="Instructions & 1RM history"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailEx(def);
                      }}
                    >
                      <Info size={15} />
                    </button>
                  )}
                  <button
                    className="icon-btn"
                    title="Swap for similar exercise"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSwapTargetIndex(exIdx);
                    }}
                  >
                    <RefreshCw size={14} />
                  </button>
                  <button className="icon-btn" aria-label="Toggle exercise sets">
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="set-table">
                  <div className="set-table-head">
                    <span>Set</span>
                    <span>Prev</span>
                    <span>{isBodyweight ? `+Wt (${unit})` : `Weight (${unit})`}</span>
                    <span>{isTimed ? 'Sec' : 'Reps'}</span>
                    <span>RPE</span>
                    <span>Log</span>
                  </div>

                  {ex.sets.map((s, sIdx) => {
                    const displayWt = formatWeight(s.weight, unit);
                    const prevLabel =
                      s.previousWeight !== undefined && s.previousReps !== undefined
                        ? s.previousWeight > 0
                          ? `${formatWeight(s.previousWeight, unit)}×${s.previousReps}`
                          : `${s.previousReps}r`
                        : '—';

                    // Compute working set number (excluding warmups)
                    const workingNum =
                      ex.sets.slice(0, sIdx + 1).filter((x) => !x.isWarmup).length;

                    return (
                      <div key={s.id} className={`set-row ${s.completed ? 'completed' : ''}`}>
                        <button
                          type="button"
                          className={`set-index-btn ${s.isWarmup ? 'warmup' : ''}`}
                          title="Tap to toggle Warm-up / Working set"
                          onClick={() => handleSetFieldChange(exIdx, sIdx, 'isWarmup', !s.isWarmup)}
                        >
                          {s.isWarmup ? 'W' : workingNum}
                        </button>

                        <div className="set-prev">
                          {s.isPR ? (
                            <span className="pill-tag pill-pr" style={{ fontSize: 10 }}>
                              PR!
                            </span>
                          ) : (
                            prevLabel
                          )}
                        </div>

                        <input
                          type="number"
                          inputMode="decimal"
                          step={unit === 'kg' ? 1.25 : 2.5}
                          min={0}
                          className="set-input"
                          value={displayWt === 0 && isBodyweight ? '' : displayWt}
                          placeholder={isBodyweight ? 'BW' : '0'}
                          onChange={(e) =>
                            handleSetFieldChange(exIdx, sIdx, 'weight', Number(e.target.value))
                          }
                        />

                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          className="set-input"
                          value={isTimed ? s.durationSec : s.reps}
                          onChange={(e) =>
                            handleSetFieldChange(
                              exIdx,
                              sIdx,
                              isTimed ? 'durationSec' : 'reps',
                              Math.max(0, parseInt(e.target.value, 10) || 0)
                            )
                          }
                        />

                        <select
                          className="rpe-select"
                          value={s.rpe || 8}
                          onChange={(e) =>
                            handleSetFieldChange(exIdx, sIdx, 'rpe', Number(e.target.value))
                          }
                          aria-label="RPE effort"
                        >
                          {[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          className={`set-check-btn ${s.completed ? 'done' : ''}`}
                          onClick={() => toggleSetComplete(exIdx, sIdx)}
                          aria-label={s.completed ? 'Mark set incomplete' : 'Complete set'}
                        >
                          <Check size={17} />
                        </button>
                      </div>
                    );
                  })}

                  <div className="set-actions-bar">
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => addSetToExercise(exIdx)}
                      >
                        <Plus size={13} /> Set
                      </button>
                      {ex.sets.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => removeLastSet(exIdx)}
                        >
                          Remove
                        </button>
                      )}
                      {def && def.barWeight > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setPlateModal({
                              weight: formatWeight(firstWorking?.weight || 135, unit),
                              barWeight: def.barWeight,
                            })
                          }
                        >
                          <Calculator size={13} /> Plates
                        </button>
                      )}
                    </div>

                    <div className="row" style={{ gap: 4 }}>
                      <select
                        className="rpe-select"
                        style={{ width: 64, height: 30, fontSize: 11.5 }}
                        value={ex.restSec}
                        onChange={(e) =>
                          updateExercise(exIdx, (item) => ({
                            ...item,
                            restSec: Number(e.target.value),
                          }))
                        }
                        title="Rest timer duration"
                      >
                        {[45, 60, 75, 90, 120, 150, 180].map((sec) => (
                          <option key={sec} value={sec}>
                            {sec}s
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        disabled={exIdx === 0}
                        onClick={() => moveExercise(exIdx, -1)}
                        title="Move up"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        disabled={exIdx === workout.exercises.length - 1}
                        onClick={() => moveExercise(exIdx, 1)}
                        title="Move down"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        onClick={() => removeExercise(exIdx)}
                        title="Remove exercise"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Exercise & Finish Workout Buttons */}
      <div className="stack-sm" style={{ marginTop: 4 }}>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={() => setShowAddModal(true)}
        >
          <Plus size={16} /> Add Exercise
        </button>

        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          disabled={progressStats.doneSets === 0}
          onClick={() => setShowFinishModal(true)}
          id="btn-finish-workout"
        >
          Finish Workout ({progressStats.doneSets} {progressStats.doneSets === 1 ? 'set' : 'sets'}{' '}
          logged)
        </button>

        <button
          type="button"
          className="btn btn-danger btn-block btn-sm"
          onClick={() => setShowDiscardModal(true)}
          id="btn-remove-whole-workout"
        >
          <Trash2 size={14} /> Remove Whole Workout
        </button>
      </div>

      {/* Floating Rest Timer Bar */}
      {restRemaining > 0 && (
        <div className="rest-timer-bar" role="status" aria-live="polite">
          <div className="row" style={{ gap: 10, minWidth: 0 }}>
            <Timer size={20} color="var(--accent)" />
            <span className="rest-countdown">{formatClock(restRemaining)}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700 }}>Rest Timer</div>
              <div
                className="xs-muted"
                style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {restLabel}
              </div>
            </div>
          </div>
          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setRestRemaining((r) => Math.max(0, r - 15))}
            >
              -15s
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setRestRemaining((r) => r + 15)}
            >
              +15s
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setRestRemaining(0)}
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* ==================== WORKOUT SETTINGS MODAL ==================== */}
      {showConfigModal && (
        <div className="modal-backdrop" onClick={() => setShowConfigModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Workout Settings</h3>
              <button className="icon-btn" onClick={() => setShowConfigModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-md">
              <div>
                <label className="field-label">Training Split</label>
                <div className="row-wrap">
                  {(
                    [
                      'fresh_muscles',
                      'push',
                      'pull',
                      'legs',
                      'upper',
                      'lower',
                      'full_body',
                    ] as SplitType[]
                  ).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className={`chip ${workout.splitType === sp ? 'active' : ''}`}
                      onClick={async () => {
                        await onUpdateGymQuick({ splitPreference: sp });
                        onRegenerate({ splitOverride: sp });
                        setShowConfigModal(false);
                      }}
                    >
                      {SPLIT_LABELS[sp]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="field-label">Duration</label>
                <div className="row-wrap">
                  {[20, 30, 45, 60, 75, 90].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`chip ${activeGym.durationMin === m ? 'active' : ''}`}
                      onClick={async () => {
                        await onUpdateGymQuick({ durationMin: m });
                        onRegenerate();
                      }}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="field-label">Fitness Goal</label>
                <div className="row-wrap">
                  {(Object.keys(GOAL_LABELS) as FitnessGoal[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`chip ${activeGym.goal === g ? 'active' : ''}`}
                      onClick={async () => {
                        await onUpdateGymQuick({ goal: g });
                        onRegenerate();
                      }}
                    >
                      {GOAL_LABELS[g]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="card card-compact">
                <div className="toggle-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Auto Warm-Up Sets</span>
                  <button
                    type="button"
                    className={`switch ${activeGym.warmupEnabled ? 'on' : ''}`}
                    onClick={async () => {
                      await onUpdateGymQuick({ warmupEnabled: !activeGym.warmupEnabled });
                      onRegenerate();
                    }}
                  />
                </div>
                <div className="toggle-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Supersets</span>
                  <button
                    type="button"
                    className={`switch ${activeGym.supersetsEnabled ? 'on' : ''}`}
                    onClick={async () => {
                      await onUpdateGymQuick({ supersetsEnabled: !activeGym.supersetsEnabled });
                      onRegenerate();
                    }}
                  />
                </div>
                <div className="toggle-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Cardio Finisher</span>
                  <button
                    type="button"
                    className={`switch ${activeGym.cardioEnabled ? 'on' : ''}`}
                    onClick={async () => {
                      await onUpdateGymQuick({ cardioEnabled: !activeGym.cardioEnabled });
                      onRegenerate();
                    }}
                  />
                </div>
              </div>

              {/* Pick Specific Target Muscles */}
              <div>
                <label className="field-label">Or Target Specific Muscles</label>
                <div className="row-wrap" style={{ marginBottom: 10 }}>
                  {PRIMARY_DISPLAY_MUSCLES.map((m) => {
                    const active = pickedMuscles.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`chip ${active ? 'active' : ''}`}
                        onClick={() =>
                          setPickedMuscles((prev) =>
                            prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                          )
                        }
                      >
                        {MUSCLE_MAP[m].shortName} ({recovery[m]?.recoveryPct ?? 100}%)
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={pickedMuscles.length === 0}
                  onClick={() => {
                    onRegenerate({ splitOverride: 'custom', customMuscles: pickedMuscles });
                    setShowConfigModal(false);
                  }}
                >
                  Generate Workout for Selected Muscles ({pickedMuscles.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== SWAP EXERCISE MODAL ==================== */}
      {swapTargetIndex !== null && workout.exercises[swapTargetIndex] && (
        <div className="modal-backdrop" onClick={() => setSwapTargetIndex(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Replace Exercise</h3>
                <div className="xs-muted">
                  Similar movements for {workout.exercises[swapTargetIndex].name} using{' '}
                  {activeGym.name}
                </div>
              </div>
              <button className="icon-btn" onClick={() => setSwapTargetIndex(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-sm">
              {swapCandidates.length === 0 ? (
                <div className="muted">
                  No close replacements found for your active gym equipment. Try adding from the
                  full library.
                </div>
              ) : (
                swapCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    className="card card-compact row-between"
                    style={{ textAlign: 'left' }}
                    onClick={() => swapExercise(swapTargetIndex, cand)}
                  >
                    <div>
                      <strong style={{ fontSize: 14 }}>{cand.name}</strong>
                      <div className="xs-muted" style={{ marginTop: 2 }}>
                        {cand.primaryMuscles.map((m) => MUSCLE_MAP[m].name).join(', ')} ·{' '}
                        {cand.category}
                      </div>
                    </div>
                    <span className="pill-tag pill-neutral">Swap</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADD EXERCISE MODAL ==================== */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add Exercise</h3>
              <button className="icon-btn" onClick={() => setShowAddModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-sm" style={{ marginBottom: 12 }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="text"
                  className="input"
                  style={{ paddingLeft: 34 }}
                  placeholder="Search exercises..."
                  value={addQuery}
                  onChange={(e) => setAddQuery(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="workout-config-strip">
                <button
                  type="button"
                  className={`chip ${addMuscle === 'all' ? 'active' : ''}`}
                  onClick={() => setAddMuscle('all')}
                >
                  All
                </button>
                {PRIMARY_DISPLAY_MUSCLES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip ${addMuscle === m ? 'active' : ''}`}
                    onClick={() => setAddMuscle(m)}
                  >
                    {MUSCLE_MAP[m].shortName}
                  </button>
                ))}
              </div>
            </div>

            <div className="stack-sm">
              {addCandidates.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className="card card-compact row-between"
                  style={{ textAlign: 'left' }}
                  onClick={() => appendExercise(ex)}
                >
                  <div>
                    <strong style={{ fontSize: 14 }}>{ex.name}</strong>
                    <div className="xs-muted">
                      {ex.primaryMuscles.map((m) => MUSCLE_MAP[m].name).join(', ')}
                    </div>
                  </div>
                  <Plus size={16} color="var(--accent)" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== FINISH WORKOUT MODAL ==================== */}
      {showFinishModal && (
        <div className="modal-backdrop" onClick={() => setShowFinishModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Workout Complete</h3>
              <button className="icon-btn" onClick={() => setShowFinishModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-md">
              <div className="grid-3">
                <div className="stat-card">
                  <div className="stat-label">Volume</div>
                  <div className="stat-value" style={{ fontSize: 18 }}>
                    {formatWeight(progressStats.totalVolume, unit).toLocaleString()} {unit}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Sets</div>
                  <div className="stat-value" style={{ fontSize: 18 }}>
                    {progressStats.doneSets}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Reps</div>
                  <div className="stat-value" style={{ fontSize: 18 }}>
                    {progressStats.totalReps}
                  </div>
                </div>
              </div>

              {livePRs.length > 0 && (
                <div className="card card-compact" style={{ background: 'var(--gold-soft)' }}>
                  <div className="row" style={{ fontWeight: 700, color: 'var(--gold)', marginBottom: 6 }}>
                    <Award size={16} /> Personal Records Broken!
                  </div>
                  {livePRs.map((pr, idx) => (
                    <div key={idx} style={{ fontSize: 13 }}>
                      <strong>{pr.exerciseName}</strong> — Est. 1RM{' '}
                      <strong className="tabular">
                        {formatWeight(pr.value, unit)} {unit}
                      </strong>{' '}
                      (prev {formatWeight(pr.previousValue, unit)} {unit})
                    </div>
                  ))}
                </div>
              )}

              <div>
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <label className="field-label" style={{ margin: 0 }}>
                    Session Exertion (RPE)
                  </label>
                  <strong className="tabular" style={{ color: 'var(--accent)' }}>
                    {finishRpe} / 10
                  </strong>
                </div>
                <input
                  type="range"
                  min={5}
                  max={10}
                  step={1}
                  value={finishRpe}
                  onChange={(e) => setFinishRpe(Number(e.target.value))}
                />
                <div className="row-between xs-muted">
                  <span>Light (5)</span>
                  <span>Hard (8)</span>
                  <span>Max Effort (10)</span>
                </div>
              </div>

              <div>
                <label className="field-label">Session Notes (Optional)</label>
                <textarea
                  className="textarea"
                  rows={3}
                  placeholder="How did the weights move? Any form cues for next time?"
                  value={finishNotes}
                  onChange={(e) => setFinishNotes(e.target.value)}
                />
              </div>

              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                onClick={handleConfirmFinish}
                disabled={finishing}
                id="btn-confirm-finish"
              >
                {finishing ? 'Syncing to Cloud...' : 'Save Workout & Update Recovery'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== SAVE AS ROUTINE MODAL ==================== */}
      {showRoutineModal && (
        <div className="modal-backdrop" onClick={() => setShowRoutineModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Save as Reusable Routine</h3>
              <button className="icon-btn" onClick={() => setShowRoutineModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form className="stack-md" onSubmit={handleConfirmSaveRoutine}>
              <div>
                <label className="field-label">Routine Name</label>
                <input
                  type="text"
                  className="input"
                  value={routineName}
                  onChange={(e) => setRoutineName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label">Short Description</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Heavy chest & arms hypertrophy"
                  value={routineDesc}
                  onChange={(e) => setRoutineDesc(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-block">
                Save Routine ({workout.exercises.length} exercises)
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== COACH PLANS MODAL ==================== */}
      {showCoachModal && (
        <div className="modal-backdrop" onClick={() => setShowCoachModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Coach Workouts</h3>
                <div className="xs-muted">
                  Curated workouts published by admins — weights auto-scale to your 1RM
                </div>
              </div>
              <button className="icon-btn" onClick={() => setShowCoachModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-sm">
              {liveCoachWorkouts.map((pw) => (
                <div key={pw.id} className="card card-compact stack-sm">
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ fontSize: 14.5 }}>{pw.title}</strong>
                      {pw.description && (
                        <div className="xs-muted" style={{ marginTop: 2 }}>
                          {pw.description}
                        </div>
                      )}
                      <div className="xs-muted" style={{ marginTop: 3, textTransform: 'capitalize' }}>
                        {pw.splitType.replace('_', ' ')} · {pw.difficulty} · ~{pw.durationMin}m ·
                        by {pw.createdByName}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        onLoadPublishedWorkout(pw);
                        setShowCoachModal(false);
                      }}
                    >
                      Load
                    </button>
                  </div>
                  <div className="row-wrap" style={{ gap: 5 }}>
                    {pw.exercises.slice(0, 5).map((ex, idx) => (
                      <span key={`${ex.exerciseId}-${idx}`} className="pill-tag pill-neutral">
                        {EXERCISE_MAP[ex.exerciseId]?.name || ex.exerciseId} ({ex.sets}×{ex.reps})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== PER-WORKOUT & ALL WORKOUT HISTORY MODAL ==================== */}
      {showHistoryModal && (() => {
        const displayedHistory = historyScope === 'this' ? thisWorkoutHistory : workouts;
        return (
          <div className="modal-backdrop" onClick={() => setShowHistoryModal(false)}>
            <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <h3 className="modal-title row" style={{ gap: 7 }}>
                    <History size={18} color="var(--accent)" />
                    Workout History
                  </h3>
                  <div className="xs-muted" style={{ marginTop: 2 }}>
                    {historyScope === 'this' ? workout.title : 'All completed workouts'}
                  </div>
                </div>
                <button className="icon-btn" onClick={() => setShowHistoryModal(false)}>
                  <X size={18} />
                </button>
              </div>

              <div className="auth-tabs" style={{ marginBottom: 12 }}>
                <button
                  type="button"
                  className={`auth-tab ${historyScope === 'this' ? 'active' : ''}`}
                  onClick={() => setHistoryScope('this')}
                >
                  This Workout ({thisWorkoutHistory.length})
                </button>
                <button
                  type="button"
                  className={`auth-tab ${historyScope === 'all' ? 'active' : ''}`}
                  onClick={() => setHistoryScope('all')}
                >
                  All History ({workouts.length})
                </button>
              </div>

              {displayedHistory.length === 0 ? (
                <div className="card card-compact" style={{ textAlign: 'center', padding: 24 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    {historyScope === 'this'
                      ? 'No prior sessions with this exact workout name'
                      : 'No workouts logged yet'}
                  </div>
                  <div className="xs-muted">
                    {historyScope === 'this' && workouts.length > 0
                      ? 'Tap "All History" above to see all your past workouts, or complete this workout once to track it here.'
                      : 'Complete and save a workout once — next time you start it, your weights and reps will automatically pre-fill.'}
                  </div>
                </div>
              ) : (
                <div className="stack-sm">
                  <div className="grid-3">
                    <div className="stat-card" style={{ padding: '8px 10px' }}>
                      <div className="stat-label">Sessions</div>
                      <div className="stat-value" style={{ fontSize: 18 }}>
                        {displayedHistory.length}
                      </div>
                    </div>
                    <div className="stat-card" style={{ padding: '8px 10px' }}>
                      <div className="stat-label">Best Vol</div>
                      <div className="stat-value" style={{ fontSize: 16 }}>
                        {formatWeight(
                          Math.max(...displayedHistory.map((s) => s.totalVolume || 0)),
                          unit
                        ).toLocaleString()}{' '}
                        {unit}
                      </div>
                    </div>
                    <div className="stat-card" style={{ padding: '8px 10px' }}>
                      <div className="stat-label">Avg Time</div>
                      <div className="stat-value" style={{ fontSize: 18 }}>
                        {Math.max(
                          1,
                          Math.round(
                            displayedHistory.reduce((sum, s) => sum + (s.durationSec || 0), 0) /
                              displayedHistory.length /
                              60
                          )
                        )}
                        m
                      </div>
                    </div>
                  </div>

                  {displayedHistory.map((session, idx) => {
                    const prior = historyScope === 'this' ? displayedHistory[idx + 1] : null;
                    const volDiff = prior ? session.totalVolume - prior.totalVolume : null;
                    return (
                      <div key={session.id} className="card card-compact stack-sm">
                        <div className="row-between">
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: 13.5 }}>
                              {historyScope === 'all' ? `${session.title} · ` : ''}
                              {new Date(session.completedAt).toLocaleDateString(undefined, {
                                weekday: 'short',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </strong>
                            <div className="xs-muted tabular" style={{ marginTop: 2 }}>
                              {Math.max(1, Math.round(session.durationSec / 60))}m ·{' '}
                              {formatWeight(session.totalVolume, unit).toLocaleString()} {unit} · RPE{' '}
                              {session.perceivedExertion}
                              {volDiff !== null && volDiff !== 0 && (
                                <span
                                  style={{
                                    marginLeft: 6,
                                    color: volDiff > 0 ? 'var(--fresh)' : 'var(--recovering)',
                                    fontWeight: 700,
                                  }}
                                >
                                  ({volDiff > 0 ? '+' : ''}
                                  {formatWeight(volDiff, unit).toLocaleString()} {unit})
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="row" style={{ gap: 5, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                onRepeatWorkout(session);
                                setShowHistoryModal(false);
                              }}
                              title="Load weights & sets from this session"
                            >
                              <Play size={12} /> Load Weights
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Remove this logged workout"
                              onClick={async () => {
                                if (confirm('Remove this whole workout from history?')) {
                                  await onDeleteWorkout(session.id);
                                }
                              }}
                            >
                              <Trash2 size={14} color="var(--fatigued)" />
                            </button>
                          </div>
                        </div>

                        <div className="stack-sm" style={{ gap: 4 }}>
                          {session.exercises.map((ex, eIdx) => {
                            const work = ex.sets.filter((s) => !s.isWarmup);
                            const setsSummary = work
                              .map((s) =>
                                s.weight > 0
                                  ? `${formatWeight(s.weight, unit)}×${s.reps}`
                                  : s.durationSec > 0
                                    ? `${s.durationSec}s`
                                    : `${s.reps}r`
                              )
                              .join(', ');
                            return (
                              <div key={`${ex.exerciseId}-${eIdx}`} className="row-between xs-muted tabular">
                                <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                                  {ex.name}
                                </span>
                                <span>{setsSummary || '—'}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ==================== REMOVE WHOLE WORKOUT CONFIRM MODAL ==================== */}
      {showDiscardModal && (
        <div className="modal-backdrop" onClick={() => setShowDiscardModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Remove Whole Workout?</h3>
              <button className="icon-btn" onClick={() => setShowDiscardModal(false)}>
                <X size={18} />
              </button>
            </div>
            <p className="muted" style={{ marginTop: 0, lineHeight: 1.5 }}>
              This will remove <strong>{workout.title}</strong> and discard all{' '}
              <strong>{progressStats.doneSets}</strong> logged set
              {progressStats.doneSets === 1 ? '' : 's'} from your active session. Past completed
              workouts in your history are not affected.
            </p>
            <div className="row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setShowDiscardModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                id="btn-confirm-remove-workout"
                onClick={() => {
                  setShowDiscardModal(false);
                  setRestRemaining(0);
                  onRemoveActiveWorkout();
                }}
              >
                <Trash2 size={15} /> Remove Workout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== EXERCISE DETAIL & PLATE MODALS ==================== */}
      {detailEx && (
        <ExerciseDetailModal
          exercise={detailEx}
          stats={statsMap[detailEx.id]}
          preference={preferences[detailEx.id] || 'normal'}
          unit={unit}
          onSetPreference={(pref) => onSetPreference(detailEx.id, pref)}
          onClose={() => setDetailEx(null)}
        />
      )}

      {plateModal && (
        <PlateCalculatorModal
          initialWeight={plateModal.weight}
          barWeightLb={plateModal.barWeight}
          unit={unit}
          onClose={() => setPlateModal(null)}
        />
      )}
    </div>
  );
};
