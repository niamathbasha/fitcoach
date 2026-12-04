import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Dumbbell,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { api } from './api/client';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { ExercisesTab } from './components/ExercisesTab';
import { LogTab } from './components/LogTab';
import { MobileHealthSyncModal } from './components/MobileHealthSyncModal';
import { ProfileTab } from './components/ProfileTab';
import { RecoveryTab } from './components/RecoveryTab';
import { WorkoutSummaryCardModal } from './components/WorkoutSummaryCardModal';
import { WorkoutTab } from './components/WorkoutTab';
import { EXERCISE_MAP } from './data/exercises';
import { buildExerciseStatsMap, buildWorkoutHistoryGroups } from './engine/analytics';
import { computeMuscleRecovery } from './engine/recovery';
import {
  buildRecommendedExercise,
  buildWorkoutFromRoutine,
  buildWorkoutFromSession,
  generateSmartWorkout,
} from './engine/workoutGenerator';
import {
  ActiveWorkout,
  BootstrapPayload,
  ExercisePreference,
  GymProfile,
  MuscleId,
  PersonalRecordEvent,
  PublishedWorkout,
  SavedRoutine,
  SavedRoutineExercise,
  SplitType,
  UserSettings,
  WorkoutSession,
} from './types';
import {
  encodeTransferCode,
  parseSharedWorkoutsFromHash,
  parseTransferBackup,
} from './utils/mobileSync';

type NavTab = 'workout' | 'recovery' | 'log' | 'exercises' | 'profile' | 'admin';

export const App: React.FC = () => {
  const [bootLoading, setBootLoading] = useState(true);
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [workoutDismissed, setWorkoutDismissed] = useState(false);
  const [tab, setTab] = useState<NavTab>('workout');
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [regenSeed, setRegenSeed] = useState(0);
  const [trophySummaryWorkout, setTrophySummaryWorkout] = useState<WorkoutSession | null>(null);
  const [mobileSyncWorkout, setMobileSyncWorkout] = useState<WorkoutSession | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  };

  // Bootstrap existing cloud session (and apply any #import-workout=... mobile link)
  useEffect(() => {
    const sharedFromHash = parseSharedWorkoutsFromHash(window.location.hash);
    let importedSharedCount = 0;
    if (sharedFromHash && sharedFromHash.length > 0) {
      importedSharedCount = api.importSharedWorkoutsToLocal(sharedFromHash);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    api
      .getMe()
      .then((payload) => {
        setData(payload);
        setActiveWorkout(payload.activeWorkout || null);
        if (importedSharedCount > 0) {
          showToast(
            `Imported ${importedSharedCount} Coach Workout${importedSharedCount > 1 ? 's' : ''} to mobile`
          );
        }
      })
      .catch(() => {
        setData(null);
      })
      .finally(() => setBootLoading(false));
  }, []);

  // Apply Dark / Light theme token
  const theme = data?.user.settings.theme || 'dark';
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0A0C10' : '#F4F6F9');
    }
  }, [theme]);

  const activeGym = useMemo<GymProfile | null>(() => {
    if (!data || data.gyms.length === 0) return null;
    return data.gyms.find((g) => g.isActive) || data.gyms[0];
  }, [data]);

  const statsMap = useMemo(
    () => buildExerciseStatsMap(data?.workouts || []),
    [data?.workouts]
  );

  const recovery = useMemo(
    () => computeMuscleRecovery(data?.workouts || [], data?.muscleOverrides || {}),
    [data?.workouts, data?.muscleOverrides]
  );

  // Auto-generate an initial smart workout if none is active (unless user explicitly removed it)
  useEffect(() => {
    if (data && activeGym && !activeWorkout && !workoutDismissed) {
      const generated = generateSmartWorkout({
        gym: activeGym,
        recovery,
        statsMap,
        preferences: data.exercisePreferences || {},
        seedOffset: regenSeed,
      });
      setActiveWorkout(generated);
    }
  }, [data, activeGym, activeWorkout, workoutDismissed, recovery, statsMap, regenSeed]);

  // Debounced cloud sync of active in-progress workout
  const persistActiveWorkout = (next: ActiveWorkout | null) => {
    setActiveWorkout(next);
    if (next) setWorkoutDismissed(false);
    if (!data) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSyncing(true);
    saveTimerRef.current = window.setTimeout(() => {
      api
        .saveActiveWorkout(next)
        .then((res) => {
          setData((prev) => (prev ? { ...prev, syncedAt: res.syncedAt } : prev));
        })
        .catch(() => {
          // keep local state even if offline temporarily
        })
        .finally(() => setSyncing(false));
    }, 650);
  };

  const handleRemoveActiveWorkout = () => {
    setWorkoutDismissed(true);
    persistActiveWorkout(null);
    showToast('Active workout removed');
  };

  const handleStartBlankWorkout = () => {
    if (!activeGym) return;
    const blank: ActiveWorkout = {
      id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
      gymProfileId: activeGym.id,
      title: 'Custom Workout',
      splitType: 'custom',
      targetMuscles: [],
      startedAt: Date.now(),
      exercises: [],
    };
    setWorkoutDismissed(false);
    persistActiveWorkout(blank);
    setTab('workout');
    showToast('Started blank workout — tap Add Exercise to build');
  };

  const handleAuthenticated = (payload: BootstrapPayload) => {
    setData(payload);
    setActiveWorkout(payload.activeWorkout || null);
    setWorkoutDismissed(false);
    setTab('workout');
    showToast(`Welcome back, ${payload.user.name}!`);
  };

  const handleLogout = async () => {
    await api.logout();
    setData(null);
    setActiveWorkout(null);
    setWorkoutDismissed(false);
  };

  const handleRegenerate = (opts?: { splitOverride?: SplitType; customMuscles?: MuscleId[] }) => {
    if (!data || !activeGym) return;
    const nextSeed = regenSeed + 1;
    setRegenSeed(nextSeed);
    setWorkoutDismissed(false);
    const next = generateSmartWorkout({
      gym: activeGym,
      recovery,
      statsMap,
      preferences: data.exercisePreferences || {},
      splitOverride: opts?.splitOverride,
      customMuscles: opts?.customMuscles,
      seedOffset: nextSeed,
    });
    persistActiveWorkout(next);
    showToast('Fresh workout generated');
  };

  const handleSwitchGym = async (gymId: string) => {
    if (!data) return;
    setSyncing(true);
    try {
      const res = await api.activateGym(gymId);
      const nextGym = res.gyms.find((g) => g.isActive) || res.gyms[0];
      setData((prev) => (prev ? { ...prev, gyms: res.gyms, syncedAt: res.syncedAt } : prev));
      if (nextGym) {
        const nextWorkout = generateSmartWorkout({
          gym: nextGym,
          recovery,
          statsMap,
          preferences: data.exercisePreferences || {},
          seedOffset: regenSeed,
        });
        persistActiveWorkout(nextWorkout);
        showToast(`Switched to ${nextGym.name}`);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateGymQuick = async (patch: Partial<GymProfile>) => {
    if (!activeGym) return;
    setSyncing(true);
    try {
      const res = await api.updateGym(activeGym.id, patch);
      setData((prev) => (prev ? { ...prev, gyms: res.gyms, syncedAt: res.syncedAt } : prev));
    } finally {
      setSyncing(false);
    }
  };

  const handleFinishWorkout = async (payload: {
    durationSec: number;
    perceivedExertion: number;
    notes: string;
    prs: PersonalRecordEvent[];
  }) => {
    if (!activeWorkout || !activeGym) return;
    setSyncing(true);
    try {
      const trainedMuscles = new Set<string>();
      for (const ex of activeWorkout.exercises) {
        if (ex.sets.some((s) => s.completed && !s.isWarmup)) {
          const def = EXERCISE_MAP[ex.exerciseId];
          def?.primaryMuscles.forEach((m) => trainedMuscles.add(m));
          def?.secondaryMuscles.forEach((m) => trainedMuscles.add(m));
        }
      }

      const updated = await api.logWorkout({
        gymProfileId: activeGym.id,
        title: activeWorkout.title,
        splitType: activeWorkout.splitType,
        startedAt: activeWorkout.startedAt || Date.now() - payload.durationSec * 1000,
        completedAt: Date.now(),
        durationSec: payload.durationSec,
        perceivedExertion: payload.perceivedExertion,
        notes: payload.notes,
        exercises: activeWorkout.exercises,
        prs: payload.prs,
        trainedMuscles: Array.from(trainedMuscles),
      });

      setData(updated);
      setActiveWorkout(null); // triggers next fresh-muscle workout generation automatically
      setTab('log');
      if (updated.workouts[0]) {
        setTrophySummaryWorkout(updated.workouts[0]);
      }
      showToast(
        payload.prs.length > 0
          ? `Workout synced! ${payload.prs.length} new PR${payload.prs.length > 1 ? 's' : ''} & trophy unlocked!`
          : 'Workout complete! Trophy summary ready to share'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleBuildTargetedWorkout = (muscles: MuscleId[]) => {
    if (!data || !activeGym || muscles.length === 0) return;
    const next = generateSmartWorkout({
      gym: activeGym,
      recovery,
      statsMap,
      preferences: data.exercisePreferences || {},
      splitOverride: 'custom',
      customMuscles: muscles,
      seedOffset: regenSeed + 1,
    });
    persistActiveWorkout(next);
    setTab('workout');
    showToast('Targeted workout ready');
  };

  const handleAddExerciseFromLibrary = (exerciseId: string) => {
    if (!activeGym) return;
    const def = EXERCISE_MAP[exerciseId];
    if (!def) return;
    const built = buildRecommendedExercise(
      def,
      { ...activeGym, warmupEnabled: false },
      statsMap,
      null
    );
    if (!activeWorkout) {
      persistActiveWorkout({
        id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
        gymProfileId: activeGym.id,
        title: 'Custom Workout',
        splitType: 'custom',
        targetMuscles: [...def.primaryMuscles],
        startedAt: null,
        exercises: [built],
      });
    } else {
      persistActiveWorkout({
        ...activeWorkout,
        exercises: [...activeWorkout.exercises, built],
      });
    }
    setTab('workout');
    showToast(`Added ${def.name}`);
  };

  const handleLoadRoutine = (routine: SavedRoutine) => {
    if (!activeGym) return;
    const built = buildWorkoutFromRoutine(routine, activeGym, statsMap);
    persistActiveWorkout(built);
    setTab('workout');
    showToast(`Loaded "${routine.name}" with previous weights`);
  };

  const handleRepeatWorkout = (session: WorkoutSession) => {
    if (!activeGym) return;
    const built = buildWorkoutFromSession(session, activeGym);
    persistActiveWorkout(built);
    setTab('workout');
    showToast(`Loaded "${session.title}" with earlier weights`);
  };

  const handleDeleteWorkout = async (id: string) => {
    const updated = await api.deleteWorkout(id);
    setData(updated);
    showToast('Workout removed from history');
  };

  const handleExportData = async () => {
    const exported = await api.exportData();
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fitcoach-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported');
  };

  const handleCopyTransferCode = async () => {
    const exported = await api.exportData();
    const code = encodeTransferCode(exported);
    try {
      await navigator.clipboard.writeText(code);
      showToast('Mobile transfer code copied — paste on your phone in Profile');
    } catch {
      window.prompt('Copy your FitCoach transfer code:', code);
    }
  };

  const handleImportBackup = async (raw: string) => {
    const parsed = parseTransferBackup(raw);
    setSyncing(true);
    try {
      const updated = await api.importBackup(parsed);
      setData(updated);
      showToast(
        `Synced ${parsed.workouts?.length || 0} workouts & ${parsed.gyms?.length || 0} gyms`
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadPublishedWorkout = (pw: PublishedWorkout) => {
    if (!activeGym) return;
    const pseudoRoutine: SavedRoutine = {
      id: pw.id,
      name: pw.title,
      description: pw.description,
      exercises: pw.exercises,
      createdAt: pw.createdAt,
    };
    const built = buildWorkoutFromRoutine(pseudoRoutine, activeGym, statsMap);
    built.splitType = pw.splitType;
    persistActiveWorkout(built);
    setTab('workout');
    showToast(`Loaded "${pw.title}"`);
  };

  if (bootLoading) {
    return (
      <div className="auth-screen">
        <div className="row" style={{ gap: 10 }}>
          <div className="brand-icon">
            <Dumbbell size={18} />
          </div>
          <span className="muted">Loading FitCoach...</span>
        </div>
      </div>
    );
  }

  if (!data || !activeGym) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="app-shell">
      {/* Top App Bar */}
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-mark">
            <div className="brand-icon">
              <Dumbbell size={16} />
            </div>
            <span>FitCoach</span>
          </div>

          <div className="row" style={{ gap: 8 }}>
            {data.user.role === 'admin' && (
              <button
                type="button"
                className={`chip ${tab === 'admin' ? 'active' : 'subtle-active'}`}
                onClick={() => setTab(tab === 'admin' ? 'workout' : 'admin')}
                id="btn-open-admin"
              >
                <ShieldCheck size={13} /> Admin
              </button>
            )}

            <div
              className="sync-badge"
              title={
                api.getStorageMode() === 'supabase'
                  ? 'Synced to Supabase Cloud Postgres'
                  : api.getStorageMode() === 'cloud'
                    ? 'Synced with cloud SQLite database'
                    : api.getStorageMode() === 'demo'
                      ? 'Demo sandbox (sign out and create an account for cloud sync)'
                      : 'Saved locally in your browser'
              }
            >
              <span className={`sync-dot ${syncing ? 'saving' : ''}`} />
              <span>
                {syncing
                  ? 'Syncing...'
                  : api.getStorageMode() === 'supabase' || api.getStorageMode() === 'cloud'
                    ? 'Cloud Synced'
                    : api.getStorageMode() === 'demo'
                      ? 'Demo Sandbox'
                      : 'Saved Locally'}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="toast-banner" role="status">
          <CheckCircle2 size={15} color="var(--fresh)" />
          <span>{toast}</span>
        </div>
      )}

      {/* Active Screen */}
      <main className="main-container">
        {tab === 'admin' && data.user.role === 'admin' && (
          <AdminPanel
            currentUser={data.user}
            publishedWorkouts={data.publishedWorkouts || []}
            onCreateWorkout={async (payload) => {
              const res = await api.createPublishedWorkout(payload);
              setData((prev) =>
                prev
                  ? { ...prev, publishedWorkouts: res.publishedWorkouts, syncedAt: res.syncedAt }
                  : prev
              );
              showToast(
                payload.isPublished
                  ? `Published "${payload.title}" for all users`
                  : `Saved draft "${payload.title}"`
              );
            }}
            onUpdateWorkout={async (id, patch) => {
              const res = await api.updatePublishedWorkout(id, patch);
              setData((prev) =>
                prev
                  ? { ...prev, publishedWorkouts: res.publishedWorkouts, syncedAt: res.syncedAt }
                  : prev
              );
              showToast('Shared workout updated');
            }}
            onDeleteWorkout={async (id) => {
              const res = await api.deletePublishedWorkout(id);
              setData((prev) =>
                prev
                  ? { ...prev, publishedWorkouts: res.publishedWorkouts, syncedAt: res.syncedAt }
                  : prev
              );
              showToast('Shared workout deleted');
            }}
            onLoadPublishedWorkout={handleLoadPublishedWorkout}
            onClose={() => setTab('workout')}
          />
        )}

        {tab === 'workout' && activeWorkout && (
          <WorkoutTab
            workout={activeWorkout}
            workouts={data.workouts}
            activeGym={activeGym}
            gyms={data.gyms}
            publishedWorkouts={data.publishedWorkouts || []}
            recovery={recovery}
            statsMap={statsMap}
            preferences={data.exercisePreferences}
            unit={data.user.settings.unit}
            isDark={theme === 'dark'}
            soundEnabled={data.user.settings.soundEnabled}
            onUpdateWorkout={persistActiveWorkout}
            onRegenerate={handleRegenerate}
            onSwitchGym={handleSwitchGym}
            onUpdateGymQuick={handleUpdateGymQuick}
            onFinishWorkout={handleFinishWorkout}
            onSaveRoutine={async (name, desc, exercises: SavedRoutineExercise[]) => {
              const updated = await api.saveRoutine(name, desc, exercises);
              setData(updated);
              showToast(`Saved routine "${name}"`);
            }}
            onLoadPublishedWorkout={handleLoadPublishedWorkout}
            onRepeatWorkout={handleRepeatWorkout}
            onDeleteWorkout={handleDeleteWorkout}
            onRemoveActiveWorkout={handleRemoveActiveWorkout}
            onSetPreference={async (exId, pref: ExercisePreference) => {
              const updated = await api.setExercisePreference(exId, pref);
              setData(updated);
              showToast('Exercise preference updated');
            }}
          />
        )}

        {tab === 'workout' && !activeWorkout && (
          <div className="stack-md">
            <div className="card" style={{ textAlign: 'center', padding: '28px 20px' }}>
              <div
                className="brand-icon"
                style={{ width: 46, height: 46, margin: '0 auto 12px', borderRadius: 14 }}
              >
                <Dumbbell size={22} />
              </div>
              <h2 className="page-title" style={{ fontSize: 21, marginBottom: 6 }}>
                No Active Workout
              </h2>
              <p className="muted" style={{ margin: '0 auto 18px', maxWidth: 360 }}>
                Generate a fresh workout pre-filled with your earlier weights, start from scratch,
                or repeat one of your recent workouts below.
              </p>
              <div className="stack-sm">
                <button
                  type="button"
                  className="btn btn-primary btn-block btn-lg"
                  onClick={() => handleRegenerate()}
                  id="btn-start-smart-workout"
                >
                  <RefreshCw size={16} /> Generate Smart Workout
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={handleStartBlankWorkout}
                  id="btn-start-blank-workout"
                >
                  <Plus size={16} /> Start Empty Custom Workout
                </button>
              </div>
            </div>

            {data.workouts.length > 0 && (
              <div className="stack-sm">
                <h3 className="section-title">Start From Previous Workouts (Last Weights)</h3>
                {buildWorkoutHistoryGroups(data.workouts)
                  .slice(0, 5)
                  .map((g) => (
                    <div key={g.key} className="card card-compact row-between">
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 14.5 }}>{g.title}</strong>
                        <div className="xs-muted" style={{ marginTop: 2 }}>
                          Done {g.sessionCount}× · Last{' '}
                          {new Date(g.lastCompletedAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleRepeatWorkout(g.sessions[0])}
                      >
                        <Play size={13} /> Start
                      </button>
                    </div>
                  ))}
              </div>
            )}

            {(data.publishedWorkouts || []).filter((w) => w.isPublished).length > 0 && (
              <div className="stack-sm">
                <h3 className="section-title row" style={{ gap: 6 }}>
                  <Sparkles size={15} color="var(--accent)" /> Coach Workouts
                </h3>
                {(data.publishedWorkouts || [])
                  .filter((w) => w.isPublished)
                  .slice(0, 4)
                  .map((pw) => (
                    <div key={pw.id} className="card card-compact row-between">
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 14.5 }}>{pw.title}</strong>
                        <div className="xs-muted" style={{ marginTop: 2 }}>
                          {pw.exercises.length} exercises · ~{pw.durationMin}m
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleLoadPublishedWorkout(pw)}
                      >
                        <Play size={13} /> Load
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {tab === 'recovery' && (
          <RecoveryTab
            recovery={recovery}
            isDark={theme === 'dark'}
            onOverrideRecovery={async (muscleId, pct, reset) => {
              const updated = await api.setMuscleRecovery(muscleId, pct, reset);
              setData(updated);
              showToast(reset ? 'Auto recovery restored' : 'Muscle recovery updated');
            }}
            onBuildTargetedWorkout={handleBuildTargetedWorkout}
          />
        )}

        {tab === 'log' && (
          <LogTab
            user={data.user}
            workouts={data.workouts}
            routines={data.routines}
            publishedWorkouts={data.publishedWorkouts || []}
            bodyMetrics={data.bodyMetrics}
            statsMap={statsMap}
            onLoadRoutine={handleLoadRoutine}
            onLoadPublishedWorkout={handleLoadPublishedWorkout}
            onDeleteRoutine={async (id) => {
              const updated = await api.deleteRoutine(id);
              setData(updated);
              showToast('Routine removed');
            }}
            onDeleteWorkout={handleDeleteWorkout}
            onRepeatWorkout={handleRepeatWorkout}
            onLogBodyWeight={async (weightLb) => {
              const updated = await api.logBodyWeight(weightLb);
              setData(updated);
              showToast('Body weight saved');
            }}
          />
        )}

        {tab === 'exercises' && (
          <ExercisesTab
            activeGym={activeGym}
            statsMap={statsMap}
            preferences={data.exercisePreferences}
            unit={data.user.settings.unit}
            onSetPreference={async (exId, pref) => {
              const updated = await api.setExercisePreference(exId, pref);
              setData(updated);
              showToast('Exercise preference updated');
            }}
            onAddExerciseToWorkout={handleAddExerciseFromLibrary}
          />
        )}

        {tab === 'profile' && (
          <ProfileTab
            user={data.user}
            gyms={data.gyms}
            syncedAt={data.syncedAt}
            onUpdateProfile={async (payload: { name?: string; settings?: Partial<UserSettings> }) => {
              const res = await api.updateProfile(payload);
              setData((prev) =>
                prev ? { ...prev, user: res.user, syncedAt: res.syncedAt } : prev
              );
            }}
            onCreateGym={async (gym) => {
              const res = await api.createGym(gym);
              setData((prev) => (prev ? { ...prev, gyms: res.gyms, syncedAt: res.syncedAt } : prev));
              setActiveWorkout(null);
              showToast('Gym profile created');
            }}
            onUpdateGym={async (id, gym) => {
              const res = await api.updateGym(id, gym);
              setData((prev) => (prev ? { ...prev, gyms: res.gyms, syncedAt: res.syncedAt } : prev));
              showToast('Gym profile saved');
            }}
            onActivateGym={handleSwitchGym}
            onDeleteGym={async (id) => {
              const res = await api.deleteGym(id);
              setData((prev) => (prev ? { ...prev, gyms: res.gyms, syncedAt: res.syncedAt } : prev));
              showToast('Gym profile deleted');
            }}
            onExportData={handleExportData}
            onCopyTransferCode={handleCopyTransferCode}
            onImportBackup={handleImportBackup}
            onOpenAdmin={data.user.role === 'admin' ? () => setTab('admin') : undefined}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Post-Workout Trophy Rewards & Shareable Picture Card */}
      {trophySummaryWorkout && (
        <WorkoutSummaryCardModal
          workout={trophySummaryWorkout}
          allWorkouts={data.workouts}
          athleteName={data.user.name}
          bodyWeightLb={data.user.settings.bodyWeightLb}
          unit={data.user.settings.unit}
          onOpenMobileHealth={(w) => setMobileSyncWorkout(w)}
          onClose={() => setTrophySummaryWorkout(null)}
        />
      )}

      {/* Post-Workout Update to Mobile (Apple Health / TCX / Calendar / Share) */}
      {mobileSyncWorkout && (
        <MobileHealthSyncModal
          workout={mobileSyncWorkout}
          bodyWeightLb={data.user.settings.bodyWeightLb}
          unit={data.user.settings.unit}
          onClose={() => setMobileSyncWorkout(null)}
        />
      )}

      {/* Fitbod-style Bottom Tab Bar */}
      <nav className="bottom-nav" aria-label="Primary navigation">
        <div className="bottom-nav-inner">
          <button
            className={`nav-btn ${tab === 'workout' ? 'active' : ''}`}
            onClick={() => setTab('workout')}
            id="nav-workout"
          >
            <Dumbbell size={20} />
            <span>Workout</span>
          </button>
          <button
            className={`nav-btn ${tab === 'recovery' ? 'active' : ''}`}
            onClick={() => setTab('recovery')}
            id="nav-recovery"
          >
            <Activity size={20} />
            <span>Recovery</span>
          </button>
          <button
            className={`nav-btn ${tab === 'log' ? 'active' : ''}`}
            onClick={() => setTab('log')}
            id="nav-log"
          >
            <BarChart3 size={20} />
            <span>History</span>
          </button>
          <button
            className={`nav-btn ${tab === 'exercises' ? 'active' : ''}`}
            onClick={() => setTab('exercises')}
            id="nav-exercises"
          >
            <BookOpen size={20} />
            <span>Exercises</span>
          </button>
          <button
            className={`nav-btn ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => setTab('profile')}
            id="nav-profile"
          >
            <User size={20} />
            <span>Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default App;
