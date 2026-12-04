import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLE_MAP, PRIMARY_DISPLAY_MUSCLES } from '../data/muscles';
import { searchExercises } from '../engine/workoutGenerator';
import { buildMobileWorkoutShareUrl } from '../utils/mobileSync';
import {
  AdminUserSummary,
  ExperienceLevel,
  MuscleId,
  PublishedWorkout,
  SavedRoutineExercise,
  SplitType,
  UserProfile,
  UserRole,
} from '../types';

interface AdminPanelProps {
  currentUser: UserProfile;
  publishedWorkouts: PublishedWorkout[];
  onCreateWorkout: (payload: {
    title: string;
    description: string;
    splitType: SplitType;
    difficulty: ExperienceLevel;
    durationMin: number;
    exercises: SavedRoutineExercise[];
    isPublished: boolean;
  }) => Promise<void>;
  onUpdateWorkout: (id: string, patch: Partial<PublishedWorkout>) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onLoadPublishedWorkout: (w: PublishedWorkout) => void;
  onClose: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentUser,
  publishedWorkouts,
  onCreateWorkout,
  onUpdateWorkout,
  onDeleteWorkout,
  onLoadPublishedWorkout,
  onClose,
}) => {
  const [section, setSection] = useState<'workouts' | 'users'>('workouts');
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [error, setError] = useState('');

  // Builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('push');
  const [difficulty, setDifficulty] = useState<ExperienceLevel>('intermediate');
  const [durationMin, setDurationMin] = useState(45);
  const [isPublished, setIsPublished] = useState(true);
  const [exercises, setExercises] = useState<SavedRoutineExercise[]>([]);
  const [saving, setSaving] = useState(false);

  // Exercise picker inside builder
  const [exQuery, setExQuery] = useState('');
  const [exMuscle, setExMuscle] = useState<MuscleId | 'all'>('all');

  const pickerList = useMemo(
    () => searchExercises(exQuery, exMuscle, null).slice(0, 24),
    [exQuery, exMuscle]
  );

  const loadUsers = async () => {
    setUsersLoading(true);
    setError('');
    try {
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'users') {
      loadUsers();
    }
  }, [section]);

  const openNewBuilder = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setSplitType('push');
    setDifficulty('intermediate');
    setDurationMin(45);
    setIsPublished(true);
    setExercises([]);
    setExQuery('');
    setExMuscle('all');
    setError('');
    setShowBuilder(true);
  };

  const openEditBuilder = (w: PublishedWorkout) => {
    setEditingId(w.id);
    setTitle(w.title);
    setDescription(w.description);
    setSplitType(w.splitType);
    setDifficulty(w.difficulty);
    setDurationMin(w.durationMin);
    setIsPublished(w.isPublished);
    setExercises(w.exercises.map((e) => ({ ...e })));
    setExQuery('');
    setExMuscle('all');
    setError('');
    setShowBuilder(true);
  };

  const addExercise = (exerciseId: string) => {
    setExercises((prev) => [...prev, { exerciseId, sets: 3, reps: 10, supersetGroup: null }]);
  };

  const updateExerciseRow = (idx: number, patch: Partial<SavedRoutineExercise>) => {
    setExercises((prev) => prev.map((e, i) => (i === idx ? { ...e, ...patch } : e)));
  };

  const moveExerciseRow = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= exercises.length) return;
    setExercises((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeExerciseRow = (idx: number) => {
    setExercises((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Please enter a workout title.');
      return;
    }
    if (exercises.length === 0) {
      setError('Add at least one exercise before publishing.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        splitType,
        difficulty,
        durationMin,
        exercises,
        isPublished,
      };
      if (editingId) {
        await onUpdateWorkout(editingId, payload);
      } else {
        await onCreateWorkout(payload);
      }
      setShowBuilder(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save workout');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserRole = async (u: AdminUserSummary) => {
    setError('');
    const nextRole: UserRole = u.role === 'admin' ? 'user' : 'admin';
    try {
      const res = await api.setUserRole(u.id, nextRole);
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role');
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <div>
          <div className="row" style={{ gap: 8 }}>
            <ShieldCheck size={22} color="var(--accent)" />
            <h1 className="page-title">Admin Studio</h1>
          </div>
          <p className="page-subtitle">
            Publish shared workouts for all athletes &amp; manage user roles.
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={onClose}>
          <X size={14} /> Close
        </button>
      </div>

      {/* Section Switcher */}
      <div className="auth-tabs" style={{ margin: 0 }}>
        <button
          type="button"
          className={`auth-tab ${section === 'workouts' ? 'active' : ''}`}
          onClick={() => setSection('workouts')}
          id="admin-tab-workouts"
        >
          Shared Workouts ({publishedWorkouts.length})
        </button>
        <button
          type="button"
          className={`auth-tab ${section === 'users' ? 'active' : ''}`}
          onClick={() => setSection('users')}
          id="admin-tab-users"
        >
          Users &amp; Roles
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {/* ==================== SHARED WORKOUTS MANAGER ==================== */}
      {section === 'workouts' && (
        <div className="stack-md">
          <div className="row-between">
            <span className="muted">
              Published workouts immediately appear for all signed-in users.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={openNewBuilder}
              id="btn-admin-new-workout"
            >
              <Plus size={14} /> New Workout
            </button>
          </div>

          {publishedWorkouts.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 28 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>No shared workouts yet</div>
              <div className="muted">
                Create your first Coach Workout so other users can load and train with it.
              </div>
            </div>
          ) : (
            <div className="stack-sm">
              {publishedWorkouts.map((w) => (
                <div key={w.id} className="card card-compact stack-sm">
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <strong style={{ fontSize: 15 }}>{w.title}</strong>
                        <span className={`pill-tag ${w.isPublished ? 'pill-fresh' : 'pill-neutral'}`}>
                          {w.isPublished ? 'Published' : 'Draft'}
                        </span>
                      </div>
                      {w.description && (
                        <div className="xs-muted" style={{ marginTop: 4 }}>
                          {w.description}
                        </div>
                      )}
                      <div className="xs-muted" style={{ marginTop: 4, textTransform: 'capitalize' }}>
                        {w.splitType.replace('_', ' ')} · {w.difficulty} · {w.durationMin}m ·{' '}
                        {w.exercises.length} exercises · by {w.createdByName}
                      </div>
                    </div>

                    <div className="row" style={{ gap: 5, flexShrink: 0 }}>
                      {w.isPublished && (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Send this workout link to mobile"
                          onClick={async () => {
                            const url = buildMobileWorkoutShareUrl([w]);
                            if (navigator.share) {
                              try {
                                await navigator.share({
                                  title: w.title,
                                  text: `Open to load "${w.title}" in FitCoach`,
                                  url,
                                });
                                return;
                              } catch {
                                return;
                              }
                            }
                            try {
                              await navigator.clipboard.writeText(url);
                              alert('Mobile sync link copied! Open it on your phone to add this workout.');
                            } catch {
                              prompt('Copy this mobile sync link:', url);
                            }
                          }}
                        >
                          <Share2 size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title={w.isPublished ? 'Unpublish (move to Draft)' : 'Publish to all users'}
                        onClick={() => onUpdateWorkout(w.id, { isPublished: !w.isPublished })}
                      >
                        {w.isPublished ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Edit workout"
                        onClick={() => openEditBuilder(w)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Delete workout"
                        onClick={() => {
                          if (confirm(`Delete shared workout "${w.title}"?`)) {
                            onDeleteWorkout(w.id);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="row-wrap" style={{ gap: 5 }}>
                    {w.exercises.slice(0, 6).map((ex, idx) => (
                      <span key={`${ex.exerciseId}-${idx}`} className="pill-tag pill-neutral">
                        {EXERCISE_MAP[ex.exerciseId]?.name || ex.exerciseId} ({ex.sets}×{ex.reps})
                      </span>
                    ))}
                  </div>

                  <div className="row-between">
                    <span className="xs-muted">
                      Updated {new Date(w.updatedAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onLoadPublishedWorkout(w)}
                    >
                      Test in Workout Tab
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== USERS & ROLES MANAGER ==================== */}
      {section === 'users' && (
        <div className="stack-sm">
          {api.getStorageMode() === 'local' && (
            <div className="card card-compact stack-sm" style={{ borderColor: 'var(--recovering)' }}>
              <strong style={{ fontSize: 13.5, color: 'var(--recovering)' }}>
                Local Browser Mode — Showing accounts on this browser only
              </strong>
              <p className="xs-muted" style={{ margin: 0, lineHeight: 1.45 }}>
                This site is currently running without a cloud database, so people who register on
                other phones or browsers are saved only on their own device. To see{' '}
                <strong>all registered users across every device</strong>, add{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to your
                GitHub repository Secrets (and run <code>supabase/schema.sql</code>), or use the
                Node + SQLite backend server.
              </p>
            </div>
          )}

          <div className="row-between">
            <span className="row muted" style={{ gap: 6 }}>
              <Users size={15} color="var(--accent)" />
              {usersLoading
                ? 'Loading users...'
                : `${users.length} registered user${users.length === 1 ? '' : 's'}${
                    api.getStorageMode() === 'local'
                      ? ' (this browser)'
                      : api.getStorageMode() === 'supabase'
                        ? ' (Supabase Cloud)'
                        : ' (SQLite Server)'
                  }`}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadUsers}>
              Refresh
            </button>
          </div>

          {users.map((u) => {
            const isSelf = u.id === currentUser.id;
            return (
              <div key={u.id} className="card card-compact row-between">
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <strong style={{ fontSize: 14.5 }}>{u.name}</strong>
                    <span
                      className={`pill-tag ${u.role === 'admin' ? 'pill-fatigued' : 'pill-neutral'}`}
                    >
                      {u.role === 'admin' ? (
                        <>
                          <Shield size={10} /> Admin
                        </>
                      ) : (
                        'User'
                      )}
                    </span>
                    {isSelf && <span className="xs-muted">(you)</span>}
                  </div>
                  <div className="xs-muted" style={{ marginTop: 2 }}>
                    {u.email} · {u.workoutCount} workouts · joined{' '}
                    {new Date(u.createdAt).toLocaleDateString()}
                  </div>
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${u.role === 'admin' ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => handleToggleUserRole(u)}
                >
                  {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== WORKOUT BUILDER MODAL ==================== */}
      {showBuilder && (
        <div className="modal-backdrop" onClick={() => setShowBuilder(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingId ? 'Edit Shared Workout' : 'Publish New Workout'}
              </h3>
              <button className="icon-btn" onClick={() => setShowBuilder(false)}>
                <X size={18} />
              </button>
            </div>

            <form className="stack-md" onSubmit={handleSaveWorkout}>
              <div>
                <label className="field-label" htmlFor="admin-workout-title">
                  Workout Title
                </label>
                <input
                  id="admin-workout-title"
                  type="text"
                  maxLength={100}
                  className="input"
                  placeholder="e.g. Upper Body Hypertrophy Blast"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="field-label" htmlFor="admin-workout-desc">
                  Description
                </label>
                <textarea
                  id="admin-workout-desc"
                  rows={2}
                  maxLength={300}
                  className="textarea"
                  placeholder="Who is this workout for and what does it focus on?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="grid-3">
                <div>
                  <label className="field-label">Split</label>
                  <select
                    className="select"
                    value={splitType}
                    onChange={(e) => setSplitType(e.target.value as SplitType)}
                  >
                    <option value="push">Push</option>
                    <option value="pull">Pull</option>
                    <option value="legs">Legs</option>
                    <option value="upper">Upper</option>
                    <option value="lower">Lower</option>
                    <option value="full_body">Full Body</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Difficulty</label>
                  <select
                    className="select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as ExperienceLevel)}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Minutes</label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    className="input tabular"
                    value={durationMin}
                    onChange={(e) => setDurationMin(Number(e.target.value) || 45)}
                  />
                </div>
              </div>

              <div className="card card-compact">
                <div className="toggle-row" style={{ padding: 0 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>Publish to All Users</div>
                    <div className="xs-muted">
                      Turn off to keep as an admin-only draft until ready
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`switch ${isPublished ? 'on' : ''}`}
                    onClick={() => setIsPublished((v) => !v)}
                    aria-label="Toggle published visibility"
                  />
                </div>
              </div>

              {/* Selected Exercises */}
              <div>
                <label className="field-label">
                  Selected Exercises ({exercises.length})
                </label>
                {exercises.length === 0 ? (
                  <div className="card card-compact xs-muted">
                    Pick exercises below to build this workout program.
                  </div>
                ) : (
                  <div className="stack-sm">
                    {exercises.map((ex, idx) => (
                      <div key={`${ex.exerciseId}-${idx}`} className="card card-compact stack-sm">
                        <div className="row-between">
                          <strong style={{ fontSize: 13.5 }}>
                            {idx + 1}. {EXERCISE_MAP[ex.exerciseId]?.name || ex.exerciseId}
                          </strong>
                          <div className="row" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 28, height: 28 }}
                              disabled={idx === 0}
                              onClick={() => moveExerciseRow(idx, -1)}
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 28, height: 28 }}
                              disabled={idx === exercises.length - 1}
                              onClick={() => moveExerciseRow(idx, 1)}
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 28, height: 28 }}
                              onClick={() => removeExerciseRow(idx)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="grid-3">
                          <div>
                            <span className="xs-muted">Sets</span>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              className="set-input"
                              value={ex.sets}
                              onChange={(e) =>
                                updateExerciseRow(idx, {
                                  sets: Math.max(1, parseInt(e.target.value, 10) || 1),
                                })
                              }
                            />
                          </div>
                          <div>
                            <span className="xs-muted">Reps / Sec</span>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              className="set-input"
                              value={ex.reps}
                              onChange={(e) =>
                                updateExerciseRow(idx, {
                                  reps: Math.max(1, parseInt(e.target.value, 10) || 1),
                                })
                              }
                            />
                          </div>
                          <div>
                            <span className="xs-muted">Superset</span>
                            <select
                              className="rpe-select"
                              value={ex.supersetGroup || ''}
                              onChange={(e) =>
                                updateExerciseRow(idx, {
                                  supersetGroup: e.target.value || null,
                                })
                              }
                            >
                              <option value="">None</option>
                              <option value="A">Group A</option>
                              <option value="B">Group B</option>
                              <option value="C">Group C</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Exercise Picker */}
              <div>
                <label className="field-label">Add Exercises from Library</label>
                <div className="stack-sm">
                  <div style={{ position: 'relative' }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 11,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                      }}
                    />
                    <input
                      type="text"
                      className="input"
                      style={{ paddingLeft: 32 }}
                      placeholder="Search bench, squat, pull-up..."
                      value={exQuery}
                      onChange={(e) => setExQuery(e.target.value)}
                    />
                  </div>
                  <div className="workout-config-strip">
                    <button
                      type="button"
                      className={`chip ${exMuscle === 'all' ? 'active' : ''}`}
                      onClick={() => setExMuscle('all')}
                    >
                      All
                    </button>
                    {PRIMARY_DISPLAY_MUSCLES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`chip ${exMuscle === m ? 'active' : ''}`}
                        onClick={() => setExMuscle(m)}
                      >
                        {MUSCLE_MAP[m].shortName}
                      </button>
                    ))}
                  </div>
                  <div
                    style={{
                      maxHeight: 190,
                      overflowY: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {pickerList.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        className="card card-compact row-between"
                        style={{ textAlign: 'left', padding: '8px 10px' }}
                        onClick={() => addExercise(ex.id)}
                      >
                        <div>
                          <strong style={{ fontSize: 13 }}>{ex.name}</strong>
                          <div className="xs-muted">
                            {ex.primaryMuscles.map((m) => MUSCLE_MAP[m].shortName).join(', ')}
                          </div>
                        </div>
                        <Plus size={15} color="var(--accent)" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {error && <div className="error-banner">{error}</div>}

              <button
                type="submit"
                className="btn btn-primary btn-block btn-lg"
                disabled={saving}
                id="btn-admin-save-workout"
              >
                {saving
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : isPublished
                      ? 'Publish Workout to All Users'
                      : 'Save as Draft'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
