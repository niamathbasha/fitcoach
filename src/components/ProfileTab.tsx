import React, { useState } from 'react';
import {
  Building2,
  Check,
  Cloud,
  Download,
  LogOut,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { EQUIPMENT_LIST, GYM_PRESETS } from '../data/equipment';
import {
  EquipmentId,
  ExperienceLevel,
  FitnessGoal,
  GymProfile,
  SplitType,
  UserProfile,
  UserSettings,
} from '../types';

interface ProfileTabProps {
  user: UserProfile;
  gyms: GymProfile[];
  syncedAt: number;
  onUpdateProfile: (payload: { name?: string; settings?: Partial<UserSettings> }) => Promise<void>;
  onCreateGym: (gym: Partial<GymProfile>) => Promise<void>;
  onUpdateGym: (id: string, gym: Partial<GymProfile>) => Promise<void>;
  onActivateGym: (id: string) => Promise<void>;
  onDeleteGym: (id: string) => Promise<void>;
  onExportData: () => Promise<void>;
  onOpenAdmin?: () => void;
  onLogout: () => Promise<void>;
}

const EQUIPMENT_GROUPS: Array<
  'Free Weights' | 'Benches & Racks' | 'Cables & Machines' | 'Accessories & Cardio'
> = ['Free Weights', 'Benches & Racks', 'Cables & Machines', 'Accessories & Cardio'];

export const ProfileTab: React.FC<ProfileTabProps> = ({
  user,
  gyms,
  syncedAt,
  onUpdateProfile,
  onCreateGym,
  onUpdateGym,
  onActivateGym,
  onDeleteGym,
  onExportData,
  onOpenAdmin,
  onLogout,
}) => {
  const [editingGym, setEditingGym] = useState<Partial<GymProfile> | null>(null);
  const [isCreatingGym, setIsCreatingGym] = useState(false);
  const [savingGym, setSavingGym] = useState(false);

  const openNewGym = () => {
    setIsCreatingGym(true);
    setEditingGym({
      name: 'New Gym Profile',
      equipment: [...GYM_PRESETS[1].equipment],
      splitPreference: 'fresh_muscles',
      goal: 'hypertrophy',
      experience: 'intermediate',
      durationMin: 45,
      warmupEnabled: true,
      supersetsEnabled: true,
      cardioEnabled: false,
    });
  };

  const openEditGym = (g: GymProfile) => {
    setIsCreatingGym(false);
    setEditingGym({ ...g, equipment: [...g.equipment] });
  };

  const toggleEquip = (id: EquipmentId) => {
    if (!editingGym) return;
    const list = editingGym.equipment || [];
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    setEditingGym({ ...editingGym, equipment: next });
  };

  const saveGym = async () => {
    if (!editingGym) return;
    setSavingGym(true);
    try {
      if (isCreatingGym) {
        await onCreateGym(editingGym);
      } else if (editingGym.id) {
        await onUpdateGym(editingGym.id, editingGym);
      }
      setEditingGym(null);
    } finally {
      setSavingGym(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <div>
          <h1 className="page-title">Gyms &amp; Profile</h1>
          <p className="page-subtitle">
            Manage gym equipment checklists, training splits, and cloud account preferences.
          </p>
        </div>
      </div>

      {/* Account & Cloud Sync Banner */}
      <div className="card stack-sm">
        <div className="row-between">
          <div>
            <div className="row" style={{ gap: 7 }}>
              <strong style={{ fontSize: 16 }}>{user.name}</strong>
              {user.role === 'admin' && (
                <span className="pill-tag pill-fatigued">
                  <ShieldCheck size={11} /> Admin
                </span>
              )}
            </div>
            <div className="xs-muted">{user.email}</div>
            <div className="row" style={{ marginTop: 6, gap: 6, fontSize: 12, color: 'var(--fresh)' }}>
              <Cloud size={14} /> Synced ·{' '}
              {new Date(syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onLogout}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
        {user.role === 'admin' && onOpenAdmin && (
          <button
            type="button"
            className="btn btn-primary btn-block btn-sm"
            onClick={onOpenAdmin}
          >
            <ShieldCheck size={15} /> Open Admin Studio (Publish Shared Workouts &amp; Manage Users)
          </button>
        )}
      </div>

      {/* Gym Profiles */}
      <div>
        <div className="section-header">
          <h2 className="section-title row" style={{ gap: 6 }}>
            <Building2 size={16} color="var(--accent)" /> Gym Profiles ({gyms.length})
          </h2>
          <button className="btn btn-primary btn-sm" onClick={openNewGym} id="btn-add-gym">
            <Plus size={14} /> Add Gym
          </button>
        </div>

        <div className="stack-sm">
          {gyms.map((g) => (
            <div key={g.id} className="card card-compact">
              <div className="row-between">
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <strong style={{ fontSize: 15 }}>{g.name}</strong>
                    {g.isActive && <span className="pill-tag pill-fresh">Active</span>}
                  </div>
                  <div className="xs-muted" style={{ marginTop: 4 }}>
                    {g.equipment.length === 0
                      ? 'Bodyweight only'
                      : `${g.equipment.length} equipment items`}{' '}
                    · {g.durationMin} min · {g.goal.replace('_', ' ')} ·{' '}
                    {g.splitPreference.replace('_', ' ')}
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {!g.isActive && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onActivateGym(g.id)}
                    >
                      Use
                    </button>
                  )}
                  <button
                    className="icon-btn"
                    title="Edit gym equipment & defaults"
                    onClick={() => openEditGym(g)}
                  >
                    <Wrench size={15} />
                  </button>
                  {gyms.length > 1 && (
                    <button
                      className="icon-btn"
                      title="Delete gym"
                      onClick={() => {
                        if (confirm(`Delete gym "${g.name}"?`)) onDeleteGym(g.id);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* App Preferences */}
      <div className="card">
        <h2 className="section-title" style={{ marginBottom: 8 }}>
          Preferences
        </h2>

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Appearance</div>
            <div className="xs-muted">Fitbod dark athletic theme or crisp light mode</div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              className={`chip ${user.settings.theme === 'dark' ? 'active' : ''}`}
              onClick={() => onUpdateProfile({ settings: { theme: 'dark' } })}
            >
              <Moon size={13} /> Dark
            </button>
            <button
              className={`chip ${user.settings.theme === 'light' ? 'active' : ''}`}
              onClick={() => onUpdateProfile({ settings: { theme: 'light' } })}
            >
              <Sun size={13} /> Light
            </button>
          </div>
        </div>

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Weight Units</div>
            <div className="xs-muted">Pounds (lb) or Kilograms (kg) across all lifts &amp; plates</div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              className={`chip ${user.settings.unit === 'lb' ? 'active' : ''}`}
              onClick={() => onUpdateProfile({ settings: { unit: 'lb' } })}
            >
              lb
            </button>
            <button
              className={`chip ${user.settings.unit === 'kg' ? 'active' : ''}`}
              onClick={() => onUpdateProfile({ settings: { unit: 'kg' } })}
            >
              kg
            </button>
          </div>
        </div>

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Weekly Workout Goal</div>
            <div className="xs-muted">Target training sessions per week</div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {[3, 4, 5, 6].map((n) => (
              <button
                key={n}
                className={`chip ${(user.settings.weeklyGoal || 4) === n ? 'active' : ''}`}
                onClick={() => onUpdateProfile({ settings: { weeklyGoal: n } })}
              >
                {n}d
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Rest Timer Sound</div>
            <div className="xs-muted">Play subtle audio chime when rest timer finishes</div>
          </div>
          <button
            type="button"
            className={`switch ${user.settings.soundEnabled ? 'on' : ''}`}
            onClick={() =>
              onUpdateProfile({ settings: { soundEnabled: !user.settings.soundEnabled } })
            }
            aria-label="Toggle rest timer sound"
          />
        </div>
      </div>

      {/* Data Export */}
      <div className="card row-between">
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>Export Training Data</div>
          <div className="xs-muted">Download a complete JSON copy of your workouts, PRs &amp; gyms</div>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={onExportData}>
          <Download size={14} /> Export JSON
        </button>
      </div>

      {/* Edit / Create Gym Modal */}
      {editingGym && (
        <div className="modal-backdrop" onClick={() => setEditingGym(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {isCreatingGym ? 'Create Gym Profile' : `Edit ${editingGym.name}`}
              </h3>
              <button className="icon-btn" onClick={() => setEditingGym(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="stack-md">
              <div>
                <label className="field-label">Gym Name</label>
                <input
                  type="text"
                  className="input"
                  value={editingGym.name || ''}
                  onChange={(e) => setEditingGym({ ...editingGym, name: e.target.value })}
                />
              </div>

              {/* Quick Presets */}
              <div>
                <label className="field-label">Quick Equipment Presets</label>
                <div className="row-wrap">
                  {GYM_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      className="chip"
                      onClick={() =>
                        setEditingGym({ ...editingGym, equipment: [...preset.equipment] })
                      }
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Training Defaults */}
              <div className="grid-2">
                <div>
                  <label className="field-label">Default Split</label>
                  <select
                    className="select"
                    value={editingGym.splitPreference || 'fresh_muscles'}
                    onChange={(e) =>
                      setEditingGym({
                        ...editingGym,
                        splitPreference: e.target.value as SplitType,
                      })
                    }
                  >
                    <option value="fresh_muscles">Fresh Muscle Groups</option>
                    <option value="push">Push</option>
                    <option value="pull">Pull</option>
                    <option value="legs">Legs</option>
                    <option value="upper">Upper Body</option>
                    <option value="lower">Lower Body</option>
                    <option value="full_body">Full Body</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Training Goal</label>
                  <select
                    className="select"
                    value={editingGym.goal || 'hypertrophy'}
                    onChange={(e) =>
                      setEditingGym({ ...editingGym, goal: e.target.value as FitnessGoal })
                    }
                  >
                    <option value="hypertrophy">Hypertrophy (Muscle Size)</option>
                    <option value="strength">Strength Training</option>
                    <option value="muscle_tone">Muscle Tone</option>
                    <option value="athletic">Athletic Performance</option>
                    <option value="weight_loss">Fat Loss &amp; Conditioning</option>
                  </select>
                </div>
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label">Experience</label>
                  <select
                    className="select"
                    value={editingGym.experience || 'intermediate'}
                    onChange={(e) =>
                      setEditingGym({
                        ...editingGym,
                        experience: e.target.value as ExperienceLevel,
                      })
                    }
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Duration (minutes)</label>
                  <select
                    className="select"
                    value={editingGym.durationMin || 45}
                    onChange={(e) =>
                      setEditingGym({ ...editingGym, durationMin: Number(e.target.value) })
                    }
                  >
                    {[20, 30, 35, 45, 60, 75, 90].map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="card card-compact">
                <div className="toggle-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Warm-Up Sets</span>
                  <button
                    type="button"
                    className={`switch ${editingGym.warmupEnabled ? 'on' : ''}`}
                    onClick={() =>
                      setEditingGym({ ...editingGym, warmupEnabled: !editingGym.warmupEnabled })
                    }
                  />
                </div>
                <div className="toggle-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Supersets &amp; Circuits</span>
                  <button
                    type="button"
                    className={`switch ${editingGym.supersetsEnabled ? 'on' : ''}`}
                    onClick={() =>
                      setEditingGym({
                        ...editingGym,
                        supersetsEnabled: !editingGym.supersetsEnabled,
                      })
                    }
                  />
                </div>
                <div className="toggle-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Cardio Finisher</span>
                  <button
                    type="button"
                    className={`switch ${editingGym.cardioEnabled ? 'on' : ''}`}
                    onClick={() =>
                      setEditingGym({ ...editingGym, cardioEnabled: !editingGym.cardioEnabled })
                    }
                  />
                </div>
              </div>

              {/* Categorized Equipment Checklist */}
              <div>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <label className="field-label" style={{ margin: 0 }}>
                    Available Equipment ({editingGym.equipment?.length || 0}/{EQUIPMENT_LIST.length})
                  </label>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        setEditingGym({ ...editingGym, equipment: EQUIPMENT_LIST.map((e) => e.id) })
                      }
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingGym({ ...editingGym, equipment: [] })}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="stack-md">
                  {EQUIPMENT_GROUPS.map((grp) => (
                    <div key={grp}>
                      <div className="xs-muted" style={{ fontWeight: 700, marginBottom: 6 }}>
                        {grp}
                      </div>
                      <div className="row-wrap">
                        {EQUIPMENT_LIST.filter((e) => e.group === grp).map((eq) => {
                          const has = editingGym.equipment?.includes(eq.id);
                          return (
                            <button
                              key={eq.id}
                              type="button"
                              className={`chip ${has ? 'active' : ''}`}
                              onClick={() => toggleEquip(eq.id)}
                            >
                              {has && <Check size={12} />} {eq.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                onClick={saveGym}
                disabled={savingGym}
              >
                {savingGym ? 'Saving...' : 'Save Gym Profile'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
