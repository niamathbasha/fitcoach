import React from 'react';
import { Award, Ban, Info, Plus, ThumbsDown, ThumbsUp, TrendingUp, X } from 'lucide-react';
import { EQUIPMENT_MAP } from '../data/equipment';
import { MUSCLE_MAP } from '../data/muscles';
import { ExerciseStats, formatWeight } from '../engine/analytics';
import { ExerciseDefinition, ExercisePreference } from '../types';

interface ExerciseDetailModalProps {
  exercise: ExerciseDefinition;
  stats?: ExerciseStats;
  preference: ExercisePreference;
  unit: 'lb' | 'kg';
  onSetPreference: (pref: ExercisePreference) => void;
  onAddToWorkout?: () => void;
  onClose: () => void;
}

export const ExerciseDetailModal: React.FC<ExerciseDetailModalProps> = ({
  exercise,
  stats,
  preference,
  unit,
  onSetPreference,
  onAddToWorkout,
  onClose,
}) => {
  const history = stats?.history || [];

  // Build mini SVG 1RM progression chart
  const chartPoints = (() => {
    if (history.length < 2) return null;
    const vals = history.map((h) => h.best1RM || h.bestReps);
    const minV = Math.min(...vals) * 0.92;
    const maxV = Math.max(...vals) * 1.04;
    const span = Math.max(1, maxV - minV);
    return vals.map((v, idx) => {
      const x = 16 + (idx / (vals.length - 1)) * 288;
      const y = 84 - ((v - minV) / span) * 68;
      return { x, y, v, date: history[idx].date };
    });
  })();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">{exercise.name}</h3>
            <div className="row-wrap" style={{ marginTop: 6 }}>
              {exercise.primaryMuscles.map((m) => (
                <span key={m} className="pill-tag pill-fatigued">
                  {MUSCLE_MAP[m].name}
                </span>
              ))}
              {exercise.secondaryMuscles.map((m) => (
                <span key={m} className="pill-tag pill-neutral">
                  {MUSCLE_MAP[m].shortName}
                </span>
              ))}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close exercise details">
            <X size={18} />
          </button>
        </div>

        <div className="stack-md">
          {/* Equipment & Metadata */}
          <div className="row-wrap">
            <span className="pill-tag pill-neutral" style={{ textTransform: 'capitalize' }}>
              {exercise.category}
            </span>
            <span className="pill-tag pill-neutral" style={{ textTransform: 'capitalize' }}>
              {exercise.difficulty}
            </span>
            {exercise.equipment.length === 0 ? (
              <span className="pill-tag pill-fresh">Bodyweight</span>
            ) : (
              exercise.equipment.map((eq) => (
                <span key={eq} className="pill-tag pill-neutral">
                  {EQUIPMENT_MAP[eq]?.name || eq}
                </span>
              ))
            )}
          </div>

          {/* Personal Records & Stats */}
          {stats && (
            <div className="grid-3">
              <div className="stat-card">
                <div className="stat-label">Est. 1RM</div>
                <div className="stat-value" style={{ fontSize: 20 }}>
                  {stats.best1RM > 0 ? `${formatWeight(stats.best1RM, unit)} ${unit}` : '—'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Max Weight</div>
                <div className="stat-value" style={{ fontSize: 20 }}>
                  {stats.maxWeight > 0 ? `${formatWeight(stats.maxWeight, unit)} ${unit}` : 'BW'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Sessions</div>
                <div className="stat-value" style={{ fontSize: 20 }}>
                  {stats.totalSessions}
                </div>
              </div>
            </div>
          )}

          {/* 1RM Trend Chart */}
          {chartPoints && (
            <div className="card card-compact">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="row" style={{ fontSize: 13, fontWeight: 700 }}>
                  <TrendingUp size={15} color="var(--accent)" />
                  Estimated 1RM Progression
                </span>
                <span className="xs-muted">{history.length} sessions</span>
              </div>
              <svg viewBox="0 0 320 98" width="100%" height="98">
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chartPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                />
                {chartPoints.map((p, i) => (
                  <g key={i}>
                    <circle cx={p.x} cy={p.y} r="4" fill="var(--accent)" />
                    <text
                      x={p.x}
                      y={p.y - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--text-secondary)"
                    >
                      {formatWeight(p.v, unit)}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}

          {/* Instructions */}
          <div className="card card-compact">
            <div className="row" style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
              <Info size={15} color="var(--accent)" />
              Form Instructions
            </div>
            <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {exercise.instructions.map((step, i) => (
                <li key={i} style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  {step}
                </li>
              ))}
            </ol>
            <div
              style={{
                marginTop: 10,
                padding: '9px 11px',
                borderRadius: 10,
                background: 'var(--bg-surface)',
                fontSize: 12.5,
                color: 'var(--text)',
              }}
            >
              <strong>Coach Cue:</strong> {exercise.tip}
            </div>
          </div>

          {/* Recommendation Frequency (Fitbod signature feature) */}
          <div>
            <div className="field-label">Workout Generator Preference</div>
            <div className="grid-3">
              <button
                className={`btn btn-sm ${preference === 'more' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => onSetPreference(preference === 'more' ? 'normal' : 'more')}
              >
                <ThumbsUp size={14} /> More Often
              </button>
              <button
                className={`btn btn-sm ${preference === 'less' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => onSetPreference(preference === 'less' ? 'normal' : 'less')}
              >
                <ThumbsDown size={14} /> Less Often
              </button>
              <button
                className={`btn btn-sm ${preference === 'exclude' ? 'btn-danger' : 'btn-secondary'}`}
                onClick={() => onSetPreference(preference === 'exclude' ? 'normal' : 'exclude')}
              >
                <Ban size={14} /> Exclude
              </button>
            </div>
          </div>

          {/* Recent History */}
          {history.length > 0 && (
            <div>
              <div className="field-label">Recent Logged Sessions</div>
              <div className="stack-sm">
                {[...history]
                  .reverse()
                  .slice(0, 4)
                  .map((h) => (
                    <div key={h.workoutId} className="card card-compact">
                      <div className="row-between" style={{ marginBottom: 4 }}>
                        <strong style={{ fontSize: 13 }}>
                          {new Date(h.date).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </strong>
                        {h.best1RM > 0 && (
                          <span className="pill-tag pill-pr tabular">
                            <Award size={11} /> {formatWeight(h.best1RM, unit)} {unit} 1RM
                          </span>
                        )}
                      </div>
                      <div className="row-wrap">
                        {h.sets.map((s, idx) => (
                          <span key={idx} className="xs-muted tabular">
                            {s.weight > 0 ? `${formatWeight(s.weight, unit)}×${s.reps}` : `${s.reps} reps`}
                            {idx < h.sets.length - 1 ? ' · ' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {onAddToWorkout && (
            <button className="btn btn-primary btn-block" onClick={onAddToWorkout}>
              <Plus size={16} /> Add to Today&apos;s Workout
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
