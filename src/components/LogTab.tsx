import React, { useMemo, useState } from 'react';
import {
  Award,
  Bookmark,
  Calendar,
  ChevronRight,
  Clock,
  Flame,
  HeartPulse,
  History,
  Play,
  Scale,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLE_MAP } from '../data/muscles';
import { computeAllTimeTrophyCabinet } from '../engine/achievements';
import {
  buildWorkoutHistoryGroups,
  computeMuscleVolumeBreakdown,
  computeStrengthScore,
  computeWeeklyStreak,
  ExerciseStats,
  formatWeight,
  normalizeWorkoutTitleKey,
  toStorageLb,
  WorkoutHistoryGroup,
} from '../engine/analytics';
import {
  BodyMetric,
  PublishedWorkout,
  SavedRoutine,
  UserProfile,
  WorkoutSession,
} from '../types';
import { MobileHealthSyncModal } from './MobileHealthSyncModal';
import { WorkoutSummaryCardModal } from './WorkoutSummaryCardModal';

interface LogTabProps {
  user: UserProfile;
  workouts: WorkoutSession[];
  routines: SavedRoutine[];
  publishedWorkouts: PublishedWorkout[];
  bodyMetrics: BodyMetric[];
  statsMap: Record<string, ExerciseStats>;
  onLoadRoutine: (routine: SavedRoutine) => void;
  onLoadPublishedWorkout: (workout: PublishedWorkout) => void;
  onDeleteRoutine: (id: string) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onRepeatWorkout: (workout: WorkoutSession) => void;
  onLogBodyWeight: (weightLb: number) => Promise<void>;
}

export const LogTab: React.FC<LogTabProps> = ({
  user,
  workouts,
  routines,
  publishedWorkouts,
  bodyMetrics,
  statsMap,
  onLoadRoutine,
  onLoadPublishedWorkout,
  onDeleteRoutine,
  onDeleteWorkout,
  onRepeatWorkout,
  onLogBodyWeight,
}) => {
  const unit = user.settings.unit;
  const [section, setSection] = useState<'history' | 'analytics' | 'plans'>('history');
  const [selectedWorkout, setSelectedWorkout] = useState<WorkoutSession | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [historyView, setHistoryView] = useState<'by_workout' | 'all'>('by_workout');
  const [trophyCardWorkout, setTrophyCardWorkout] = useState<WorkoutSession | null>(null);
  const [healthSyncWorkout, setHealthSyncWorkout] = useState<WorkoutSession | null>(null);
  const [bwInput, setBwInput] = useState('');

  const workoutGroups = useMemo(() => buildWorkoutHistoryGroups(workouts), [workouts]);
  const groupByKey = useMemo(() => {
    const map = new Map<string, WorkoutHistoryGroup>();
    for (const g of workoutGroups) map.set(g.key, g);
    return map;
  }, [workoutGroups]);
  const activeGroup = selectedGroupKey ? groupByKey.get(selectedGroupKey) || null : null;

  const trophyCabinet = useMemo(() => computeAllTimeTrophyCabinet(workouts), [workouts]);

  const strength = useMemo(
    () => computeStrengthScore(statsMap, user.settings.bodyWeightLb, workouts),
    [statsMap, user.settings.bodyWeightLb, workouts]
  );

  const weekly = useMemo(
    () => computeWeeklyStreak(workouts, user.settings.weeklyGoal || 4),
    [workouts, user.settings.weeklyGoal]
  );

  const muscleVolume = useMemo(() => computeMuscleVolumeBreakdown(workouts, 30), [workouts]);
  const maxMuscleSets = Math.max(1, muscleVolume[0]?.sets || 1);
  const maxWeekVol = Math.max(1000, ...weekly.weeklySeries.map((w) => w.volume));

  const totalVolumeAll = useMemo(
    () => workouts.reduce((s, w) => s + w.totalVolume, 0),
    [workouts]
  );

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(bwInput);
    if (!val || val <= 0) return;
    await onLogBodyWeight(toStorageLb(val, unit));
    setBwInput('');
  };

  // Body weight SVG polyline
  const bwChart = useMemo(() => {
    const pts = bodyMetrics.slice(-12);
    if (pts.length < 2) return null;
    const vals = pts.map((p) => formatWeight(p.weightLb, unit));
    const min = Math.min(...vals) - 1;
    const max = Math.max(...vals) + 1;
    const span = Math.max(1, max - min);
    return pts.map((p, i) => ({
      x: 14 + (i / (pts.length - 1)) * 292,
      y: 66 - ((vals[i] - min) / span) * 52,
      v: vals[i],
      date: p.date,
    }));
  }, [bodyMetrics, unit]);

  const liveCoachWorkouts = useMemo(
    () => publishedWorkouts.filter((w) => w.isPublished),
    [publishedWorkouts]
  );

  return (
    <div className="stack-md">
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title">History &amp; Trophies</h1>
          <p className="page-subtitle">
            Track every workout, view records &amp; share achievement cards
          </p>
        </div>
      </div>

      {/* Prominent Top Section Switcher (History First!) */}
      <div className="auth-tabs" style={{ margin: 0 }}>
        <button
          type="button"
          className={`auth-tab ${section === 'history' ? 'active' : ''}`}
          onClick={() => setSection('history')}
          id="log-tab-history"
        >
          History ({workouts.length})
        </button>
        <button
          type="button"
          className={`auth-tab ${section === 'analytics' ? 'active' : ''}`}
          onClick={() => setSection('analytics')}
          id="log-tab-analytics"
        >
          Analytics
        </button>
        <button
          type="button"
          className={`auth-tab ${section === 'plans' ? 'active' : ''}`}
          onClick={() => setSection('plans')}
          id="log-tab-plans"
        >
          Plans ({liveCoachWorkouts.length + routines.length})
        </button>
      </div>

      {/* ==================== HISTORY & TROPHY CABINET ==================== */}
      {section === 'history' && (
        <div className="stack-md">
          {/* All-Time Trophy Cabinet */}
          {workouts.length > 0 && (
            <div className="card trophy-cabinet-card stack-sm">
              <div className="row-between">
                <div className="row" style={{ gap: 7 }}>
                  <Trophy size={18} color="#FACC15" />
                  <h2 className="section-title" style={{ margin: 0 }}>
                    Trophy Cabinet
                  </h2>
                </div>
                <span className="pill-tag pill-pr">
                  {trophyCabinet.totalWorkouts} workouts
                </span>
              </div>

              <div className="grid-3">
                <div className="stat-card" style={{ padding: '9px 10px' }}>
                  <div className="stat-label">Heaviest Lift</div>
                  <div className="stat-value" style={{ fontSize: 17, color: '#FACC15' }}>
                    {trophyCabinet.heaviestWeightLb > 0
                      ? `${formatWeight(trophyCabinet.heaviestWeightLb, unit)} ${unit}`
                      : '—'}
                  </div>
                  <div
                    className="xs-muted"
                    style={{
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {trophyCabinet.heaviestExerciseName || 'Log weighted lift'}
                  </div>
                </div>

                <div className="stat-card" style={{ padding: '9px 10px' }}>
                  <div className="stat-label">Best Volume</div>
                  <div className="stat-value" style={{ fontSize: 17, color: 'var(--fresh)' }}>
                    {Math.round(formatWeight(trophyCabinet.highestVolumeLb, unit) / 100) / 10}k{' '}
                    <span style={{ fontSize: 11 }}>{unit}</span>
                  </div>
                  <div
                    className="xs-muted"
                    style={{
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {trophyCabinet.highestVolumeTitle || 'Single session'}
                  </div>
                </div>

                <div className="stat-card" style={{ padding: '9px 10px' }}>
                  <div className="stat-label">PR Trophies</div>
                  <div className="stat-value row" style={{ fontSize: 17, gap: 4 }}>
                    <Award size={15} color="var(--accent)" /> {trophyCabinet.totalPRs}
                  </div>
                  <div className="xs-muted" style={{ marginTop: 2 }}>
                    Records broken
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Workout History (By Workout or All Sessions) */}
          <div>
            <div className="section-header">
              <h2 className="section-title row" style={{ gap: 6 }}>
                <Calendar size={15} color="var(--accent)" /> Workout History ({workouts.length})
              </h2>
              {workouts.length > 0 && (
                <div className="row" style={{ gap: 5 }}>
                  <button
                    type="button"
                    className={`chip ${historyView === 'by_workout' ? 'active' : ''}`}
                    onClick={() => setHistoryView('by_workout')}
                    id="btn-history-by-workout"
                  >
                    By Workout
                  </button>
                  <button
                    type="button"
                    className={`chip ${historyView === 'all' ? 'active' : ''}`}
                    onClick={() => setHistoryView('all')}
                    id="btn-history-all"
                  >
                    All Sessions
                  </button>
                </div>
              )}
            </div>

            {workouts.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 28 }}>
                <Trophy size={28} color="#FACC15" style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 700, marginBottom: 4 }}>No workouts logged yet</div>
                <div className="muted">
                  Complete your first session on the Workout tab to unlock your workout history,
                  trophies, and shareable achievement cards.
                </div>
              </div>
            ) : historyView === 'by_workout' ? (
              <div className="stack-sm">
                {workoutGroups.map((g) => (
                  <div
                    key={g.key}
                    className="card card-compact stack-sm"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedGroupKey(g.key)}
                  >
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14.5 }}>{g.title}</strong>
                          <span className="pill-tag pill-neutral">
                            {g.sessionCount} {g.sessionCount === 1 ? 'session' : 'sessions'}
                          </span>
                          {g.volumeDelta !== null && g.volumeDelta !== 0 && (
                            <span
                              className={`pill-tag ${g.volumeDelta > 0 ? 'pill-fresh' : 'pill-recovering'}`}
                            >
                              {g.volumeDelta > 0 ? '+' : ''}
                              {formatWeight(g.volumeDelta, unit).toLocaleString()} {unit}
                            </span>
                          )}
                        </div>
                        <div className="xs-muted tabular" style={{ marginTop: 4 }}>
                          Last:{' '}
                          {new Date(g.lastCompletedAt).toLocaleDateString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                          })}{' '}
                          · Best {formatWeight(g.bestVolume, unit).toLocaleString()} {unit} · ~
                          {g.avgDurationMin}m avg
                        </div>
                      </div>
                      <div className="row" style={{ gap: 5 }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Trophy Card & Share Picture"
                          onClick={() => setTrophyCardWorkout(g.sessions[0])}
                        >
                          <Trophy size={14} color="#FACC15" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onRepeatWorkout(g.sessions[0])}
                          title="Start this workout defaulting to your last used weights"
                        >
                          <Play size={12} /> Start
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="stack-sm">
                {workouts.map((w) => (
                  <div
                    key={w.id}
                    className="card card-compact row-between"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedWorkout(w)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="row" style={{ gap: 6 }}>
                        <strong style={{ fontSize: 14.5 }}>{w.title}</strong>
                        {w.prs && w.prs.length > 0 && (
                          <span className="pill-tag pill-pr">
                            <Award size={10} /> {w.prs.length} PR
                          </span>
                        )}
                      </div>
                      <div className="xs-muted" style={{ marginTop: 4 }}>
                        {new Date(w.completedAt).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}{' '}
                        · {w.exercises.length} exercises · {w.totalSets} sets ·{' '}
                        {formatWeight(w.totalVolume, unit).toLocaleString()} {unit}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 5 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Trophy Card & Share Picture"
                        onClick={() => setTrophyCardWorkout(w)}
                      >
                        <Trophy size={14} color="#FACC15" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Remove whole workout"
                        onClick={async () => {
                          if (confirm(`Remove "${w.title}" from workout history?`)) {
                            await onDeleteWorkout(w.id);
                          }
                        }}
                      >
                        <Trash2 size={14} color="var(--fatigued)" />
                      </button>
                      <ChevronRight
                        size={17}
                        color="var(--text-muted)"
                        onClick={() => setSelectedWorkout(w)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== ANALYTICS & STRENGTH SCORE ==================== */}
      {section === 'analytics' && (
        <div className="stack-md">
          {/* Fitbod-style Strength Score Hero */}
          <div className="strength-hero">
            <div className="row-between" style={{ alignItems: 'flex-start' }}>
              <div>
                <div className="stat-label">Strength Score</div>
                <div className="row" style={{ marginTop: 6, alignItems: 'baseline' }}>
                  <span className="strength-score-number">{strength.overall}</span>
                  {strength.trendDelta > 0 && (
                    <span className="pill-tag pill-fresh tabular">
                      <TrendingUp size={11} /> +{strength.trendDelta}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="stat-label">Weekly Goal</div>
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: 22,
                    marginTop: 4,
                  }}
                  className="tabular"
                >
                  {weekly.thisWeekCount} / {user.settings.weeklyGoal || 4}
                </div>
                <div className="xs-muted">workouts this week</div>
              </div>
            </div>

            <div className="grid-4" style={{ marginTop: 18 }}>
              {[
                { label: 'Push', val: strength.push },
                { label: 'Pull', val: strength.pull },
                { label: 'Lower', val: strength.lower },
                { label: 'Core', val: strength.core },
              ].map((b) => (
                <div key={b.label}>
                  <div className="row-between" style={{ fontSize: 12, marginBottom: 4 }}>
                    <span className="muted">{b.label}</span>
                    <strong className="tabular">{b.val}</strong>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${Math.min(100, b.val)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick KPI Strip */}
          <div className="grid-3">
            <div className="stat-card">
              <div className="stat-label">Streak</div>
              <div className="stat-value row" style={{ gap: 5 }}>
                <Flame size={19} color="var(--accent)" />
                <span>{weekly.currentStreakWeeks}w</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Workouts</div>
              <div className="stat-value">{workouts.length}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Lifetime Vol</div>
              <div className="stat-value" style={{ fontSize: 19 }}>
                {Math.round(formatWeight(totalVolumeAll, unit) / 1000)}k{' '}
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{unit}</span>
              </div>
            </div>
          </div>

          {/* 6-Week Training Volume Bar Chart */}
          <div className="card">
            <div className="row-between" style={{ marginBottom: 12 }}>
              <h2 className="section-title">Weekly Volume ({unit})</h2>
              <span className="xs-muted tabular">
                This week: {formatWeight(weekly.totalVolumeThisWeek, unit).toLocaleString()} {unit}
              </span>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(6, 1fr)',
                gap: 8,
                alignItems: 'end',
                height: 112,
              }}
            >
              {weekly.weeklySeries.map((wk, idx) => {
                const pct = Math.max(6, Math.round((wk.volume / maxWeekVol) * 100));
                const isCurrent = idx === weekly.weeklySeries.length - 1;
                return (
                  <div
                    key={wk.label}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      height: '100%',
                      justifyContent: 'flex-end',
                      gap: 5,
                    }}
                  >
                    <span className="xs-muted tabular" style={{ fontSize: 10 }}>
                      {wk.volume > 0 ? `${Math.round(formatWeight(wk.volume, unit) / 1000)}k` : '—'}
                    </span>
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 38,
                        height: `${Math.round(pct * 0.72)}%`,
                        minHeight: 4,
                        borderRadius: '6px 6px 2px 2px',
                        background: isCurrent ? 'var(--accent)' : 'var(--bg-surface-hover)',
                      }}
                    />
                    <span className="xs-muted" style={{ fontSize: 11 }}>
                      {wk.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 30-Day Muscle Volume Distribution */}
          {muscleVolume.length > 0 && (
            <div className="card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <h2 className="section-title">30-Day Muscle Balance</h2>
                <span className="xs-muted">Working sets</span>
              </div>
              <div className="stack-sm">
                {muscleVolume.slice(0, 6).map((row) => (
                  <div key={row.muscleId}>
                    <div className="row-between" style={{ fontSize: 13, marginBottom: 4 }}>
                      <span>{MUSCLE_MAP[row.muscleId]?.name || row.muscleId}</span>
                      <strong className="tabular">{row.sets} sets</strong>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.round((row.sets / maxMuscleSets) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Body Weight Tracker */}
          <div className="card">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <h2 className="section-title row" style={{ gap: 6 }}>
                <Scale size={15} color="var(--accent)" /> Body Weight
              </h2>
              {bodyMetrics.length > 0 && (
                <strong className="tabular" style={{ fontSize: 14 }}>
                  {formatWeight(bodyMetrics[bodyMetrics.length - 1].weightLb, unit)} {unit}
                </strong>
              )}
            </div>
            <form className="row" onSubmit={handleSaveWeight} style={{ marginBottom: bwChart ? 10 : 0 }}>
              <input
                type="number"
                step="0.1"
                className="input tabular"
                placeholder={`Log today's weight (${unit})`}
                value={bwInput}
                onChange={(e) => setBwInput(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary">
                Save
              </button>
            </form>
            {bwChart && (
              <svg viewBox="0 0 320 76" width="100%" height="76">
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={bwChart.map((p) => `${p.x},${p.y}`).join(' ')}
                />
                {bwChart.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r="3.2" fill="var(--accent)" />
                ))}
              </svg>
            )}
          </div>
        </div>
      )}

      {/* ==================== COACH WORKOUTS & SAVED ROUTINES ==================== */}
      {section === 'plans' && (
        <div className="stack-md">
          {liveCoachWorkouts.length > 0 && (
            <div>
              <div className="section-header">
                <h2 className="section-title row" style={{ gap: 6 }}>
                  <Sparkles size={15} color="var(--accent)" /> Coach Workouts (
                  {liveCoachWorkouts.length})
                </h2>
                <span className="xs-muted">Shared programs</span>
              </div>
              <div className="stack-sm">
                {liveCoachWorkouts.map((pw) => {
                  const hist = groupByKey.get(normalizeWorkoutTitleKey(pw.title));
                  return (
                    <div key={pw.id} className="card card-compact stack-sm">
                      <div className="row-between" style={{ alignItems: 'flex-start' }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15 }}>{pw.title}</strong>
                            {hist && (
                              <span className="pill-tag pill-fresh">Done {hist.sessionCount}×</span>
                            )}
                          </div>
                          {pw.description && (
                            <div className="xs-muted" style={{ marginTop: 3 }}>
                              {pw.description}
                            </div>
                          )}
                          <div className="xs-muted" style={{ marginTop: 4, textTransform: 'capitalize' }}>
                            {pw.splitType.replace('_', ' ')} · {pw.difficulty} · ~{pw.durationMin}m ·
                            by {pw.createdByName}
                          </div>
                        </div>
                        <div className="row" style={{ gap: 6 }}>
                          {hist && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="View history for this workout"
                              onClick={() => setSelectedGroupKey(hist.key)}
                            >
                              <History size={14} />
                            </button>
                          )}
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => onLoadPublishedWorkout(pw)}
                          >
                            <Play size={13} /> Start
                          </button>
                        </div>
                      </div>
                      <div className="row-wrap" style={{ gap: 5 }}>
                        {pw.exercises.slice(0, 5).map((ex, idx) => (
                          <span key={`${ex.exerciseId}-${idx}`} className="pill-tag pill-neutral">
                            {EXERCISE_MAP[ex.exerciseId]?.name || ex.exerciseId} ({ex.sets}×{ex.reps})
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div className="section-header">
              <h2 className="section-title row" style={{ gap: 6 }}>
                <Bookmark size={15} color="var(--accent)" /> Saved Routines ({routines.length})
              </h2>
            </div>
            {routines.length === 0 ? (
              <div className="card card-compact muted">
                No saved routines yet. Save any generated or custom workout from the Workout tab!
              </div>
            ) : (
              <div className="stack-sm">
                {routines.map((rt) => {
                  const hist = groupByKey.get(normalizeWorkoutTitleKey(rt.name));
                  return (
                    <div key={rt.id} className="card card-compact row-between">
                      <div style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14.5 }}>{rt.name}</strong>
                          {hist && (
                            <span className="pill-tag pill-fresh">Done {hist.sessionCount}×</span>
                          )}
                        </div>
                        <div className="xs-muted" style={{ marginTop: 2 }}>
                          {rt.exercises.length} exercises
                          {hist
                            ? ` · Last ${new Date(hist.lastCompletedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                            : rt.description
                              ? ` · ${rt.description}`
                              : ''}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        {hist && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="View history for this routine"
                            onClick={() => setSelectedGroupKey(hist.key)}
                          >
                            <History size={14} />
                          </button>
                        )}
                        <button className="btn btn-primary btn-sm" onClick={() => onLoadRoutine(rt)}>
                          <Play size={13} /> Load
                        </button>
                        <button
                          className="icon-btn"
                          title="Delete routine"
                          onClick={() => onDeleteRoutine(rt.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Per-Workout Grouped History Modal */}
      {activeGroup && (
        <div className="modal-backdrop" onClick={() => setSelectedGroupKey(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title row" style={{ gap: 7 }}>
                  <History size={18} color="var(--accent)" /> {activeGroup.title}
                </h3>
                <div className="xs-muted" style={{ marginTop: 2 }}>
                  {activeGroup.sessionCount} logged{' '}
                  {activeGroup.sessionCount === 1 ? 'session' : 'sessions'} · Best{' '}
                  {formatWeight(activeGroup.bestVolume, unit).toLocaleString()} {unit}
                </div>
              </div>
              <button className="icon-btn" onClick={() => setSelectedGroupKey(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-sm">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => {
                  onRepeatWorkout(activeGroup.sessions[0]);
                  setSelectedGroupKey(null);
                }}
              >
                <Play size={15} /> Start Workout (Default with Last Weights)
              </button>

              {activeGroup.sessions.map((session, idx) => {
                const prior = activeGroup.sessions[idx + 1];
                const diff = prior ? session.totalVolume - prior.totalVolume : null;
                return (
                  <div key={session.id} className="card card-compact stack-sm">
                    <div className="row-between">
                      <div>
                        <strong style={{ fontSize: 13.5 }}>
                          {new Date(session.completedAt).toLocaleDateString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </strong>
                        <div className="xs-muted tabular" style={{ marginTop: 2 }}>
                          {Math.max(1, Math.round(session.durationSec / 60))}m ·{' '}
                          {formatWeight(session.totalVolume, unit).toLocaleString()} {unit} · RPE{' '}
                          {session.perceivedExertion}
                          {diff !== null && diff !== 0 && (
                            <span
                              style={{
                                marginLeft: 6,
                                color: diff > 0 ? 'var(--fresh)' : 'var(--recovering)',
                                fontWeight: 700,
                              }}
                            >
                              ({diff > 0 ? '+' : ''}
                              {formatWeight(diff, unit).toLocaleString()} {unit})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 5 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Trophy Card & Share Picture"
                          onClick={() => {
                            setSelectedGroupKey(null);
                            setTrophyCardWorkout(session);
                          }}
                        >
                          <Trophy size={14} color="#FACC15" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setSelectedGroupKey(null);
                            setSelectedWorkout(session);
                          }}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Remove this workout session"
                          onClick={async () => {
                            if (confirm('Remove this whole workout from history?')) {
                              await onDeleteWorkout(session.id);
                              if (activeGroup.sessions.length <= 1) {
                                setSelectedGroupKey(null);
                              }
                            }
                          }}
                        >
                          <Trash2 size={14} color="var(--fatigued)" />
                        </button>
                      </div>
                    </div>

                    <div className="stack-sm" style={{ gap: 4 }}>
                      {session.exercises.map((ex, eIdx) => {
                        const working = ex.sets.filter((s) => !s.isWarmup);
                        const summary = working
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
                            <span>{summary || '—'}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {activeGroup.sessions.length > 1 && (
                <button
                  type="button"
                  className="btn btn-danger btn-block btn-sm"
                  onClick={async () => {
                    if (
                      confirm(
                        `Remove all ${activeGroup.sessions.length} logged sessions of "${activeGroup.title}"?`
                      )
                    ) {
                      for (const s of activeGroup.sessions) {
                        await onDeleteWorkout(s.id);
                      }
                      setSelectedGroupKey(null);
                    }
                  }}
                >
                  <Trash2 size={14} /> Remove All {activeGroup.sessions.length} Sessions of This
                  Workout
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Workout Detail Modal */}
      {selectedWorkout && (
        <div className="modal-backdrop" onClick={() => setSelectedWorkout(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{selectedWorkout.title}</h3>
                <div className="xs-muted" style={{ marginTop: 3 }}>
                  {new Date(selectedWorkout.completedAt).toLocaleString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </div>
              </div>
              <button className="icon-btn" onClick={() => setSelectedWorkout(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="grid-3" style={{ marginBottom: 14 }}>
              <div className="stat-card">
                <div className="stat-label">Volume</div>
                <div className="stat-value" style={{ fontSize: 18 }}>
                  {formatWeight(selectedWorkout.totalVolume, unit).toLocaleString()} {unit}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Duration</div>
                <div className="stat-value row" style={{ fontSize: 18, gap: 4 }}>
                  <Clock size={14} /> {Math.round(selectedWorkout.durationSec / 60)}m
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Effort</div>
                <div className="stat-value" style={{ fontSize: 18 }}>
                  RPE {selectedWorkout.perceivedExertion}
                </div>
              </div>
            </div>

            {selectedWorkout.notes && (
              <div
                className="card card-compact"
                style={{ marginBottom: 14, fontSize: 13, color: 'var(--text-secondary)' }}
              >
                {selectedWorkout.notes}
              </div>
            )}

            <div className="stack-sm" style={{ marginBottom: 16 }}>
              {selectedWorkout.exercises.map((ex, i) => (
                <div key={`${ex.exerciseId}-${i}`} className="card card-compact">
                  <strong style={{ fontSize: 14 }}>{ex.name}</strong>
                  <div className="stack-sm" style={{ marginTop: 6, gap: 4 }}>
                    {ex.sets.map((s, sIdx) => (
                      <div key={sIdx} className="row-between xs-muted tabular">
                        <span>{s.isWarmup ? 'Warm-up' : `Set ${sIdx + 1}`}</span>
                        <span>
                          {s.weight > 0
                            ? `${formatWeight(s.weight, unit)} ${unit} × ${s.reps}`
                            : s.durationSec > 0
                              ? `${s.durationSec}s`
                              : `${s.reps} reps`}{' '}
                          · RPE {s.rpe || 8}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="stack-sm">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => {
                  const target = selectedWorkout;
                  setSelectedWorkout(null);
                  setTrophyCardWorkout(target);
                }}
              >
                <Trophy size={15} /> Trophy Card &amp; Share as Picture
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => {
                  const target = selectedWorkout;
                  setSelectedWorkout(null);
                  setHealthSyncWorkout(target);
                }}
              >
                <HeartPulse size={15} color="var(--accent)" /> Update to Mobile (Apple Health / TCX / Calendar)
              </button>
              <button
                className="btn btn-secondary btn-block"
                onClick={() => {
                  onRepeatWorkout(selectedWorkout);
                  setSelectedWorkout(null);
                }}
              >
                <Play size={15} /> Start Workout (Default with These Weights)
              </button>
              <button
                className="btn btn-danger btn-block btn-sm"
                onClick={async () => {
                  if (confirm('Remove this whole workout from history?')) {
                    await onDeleteWorkout(selectedWorkout.id);
                    setSelectedWorkout(null);
                  }
                }}
              >
                <Trash2 size={14} /> Remove Whole Workout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trophy Card & Share Picture Modal */}
      {trophyCardWorkout && (
        <WorkoutSummaryCardModal
          workout={trophyCardWorkout}
          allWorkouts={workouts}
          athleteName={user.name}
          bodyWeightLb={user.settings.bodyWeightLb}
          unit={unit}
          onOpenMobileHealth={(w) => setHealthSyncWorkout(w)}
          onClose={() => setTrophyCardWorkout(null)}
        />
      )}

      {healthSyncWorkout && (
        <MobileHealthSyncModal
          workout={healthSyncWorkout}
          bodyWeightLb={user.settings.bodyWeightLb}
          unit={unit}
          onClose={() => setHealthSyncWorkout(null)}
        />
      )}
    </div>
  );
};
