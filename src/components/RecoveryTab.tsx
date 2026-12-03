import React, { useState } from 'react';
import { Clock, RotateCcw, Sparkles, Zap } from 'lucide-react';
import { MUSCLES, MUSCLE_MAP, PRIMARY_DISPLAY_MUSCLES } from '../data/muscles';
import { getFreshestMuscles, getRecoveryColor } from '../engine/recovery';
import { MuscleId, MuscleRecoveryState } from '../types';
import { BodyHeatmap } from './BodyHeatmap';

interface RecoveryTabProps {
  recovery: Record<MuscleId, MuscleRecoveryState>;
  isDark: boolean;
  onOverrideRecovery: (muscleId: MuscleId, pct: number, reset?: boolean) => Promise<void>;
  onBuildTargetedWorkout: (muscles: MuscleId[]) => void;
}

export const RecoveryTab: React.FC<RecoveryTabProps> = ({
  recovery,
  isDark,
  onOverrideRecovery,
  onBuildTargetedWorkout,
}) => {
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleId>('chest');
  const [customSelection, setCustomSelection] = useState<MuscleId[]>([]);
  const [sliderDraft, setSliderDraft] = useState<number | null>(null);

  const info = MUSCLE_MAP[selectedMuscle];
  const state = recovery[selectedMuscle];
  const displayedPct = sliderDraft ?? state.recoveryPct;

  const freshest = getFreshestMuscles(recovery, 4);

  const avgRecovery = Math.round(
    MUSCLES.reduce((sum, m) => sum + recovery[m.id].recoveryPct, 0) / MUSCLES.length
  );

  const toggleCustomMuscle = (m: MuscleId) => {
    setCustomSelection((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
    );
  };

  const formatLastTrained = (ts: number | null) => {
    if (!ts) return 'Fresh — not trained recently';
    const hrs = Math.round((Date.now() - ts) / (3600 * 1000));
    if (hrs < 1) return 'Just trained';
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.round(hrs / 24);
    return `${days}d ago`;
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <div>
          <h1 className="page-title">Muscle Recovery</h1>
          <p className="page-subtitle">
            Tap any muscle on the diagram to inspect fatigue or fine-tune recovery %.
          </p>
        </div>
        <div className="pill-tag pill-fresh tabular" style={{ padding: '6px 11px', fontSize: 12.5 }}>
          {avgRecovery}% Overall
        </div>
      </div>

      {/* Interactive Front & Back Body Heatmap */}
      <div className="card">
        <BodyHeatmap
          recovery={recovery}
          selectedMuscle={selectedMuscle}
          onSelectMuscle={(m) => {
            setSelectedMuscle(m);
            setSliderDraft(null);
          }}
          isDark={isDark}
        />
      </div>

      {/* Selected Muscle Inspector & Manual Recovery Slider */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="section-title" style={{ fontSize: 17 }}>
              {info.name}
            </h2>
            <div className="xs-muted" style={{ marginTop: 2 }}>
              {formatLastTrained(state.lastTrainedAt)} · {state.recentSets} sets in last 72h
            </div>
          </div>
          <span
            className="tabular"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 26,
              fontWeight: 800,
              color: getRecoveryColor(displayedPct),
            }}
          >
            {displayedPct}%
          </span>
        </div>

        <div className="progress-track" style={{ marginBottom: 12 }}>
          <div
            className="progress-fill"
            style={{
              width: `${displayedPct}%`,
              background: getRecoveryColor(displayedPct),
            }}
          />
        </div>

        <div className="row-between" style={{ marginBottom: 12, fontSize: 12.5 }}>
          <span className="row" style={{ color: 'var(--text-secondary)' }}>
            <Clock size={14} />
            {state.hoursUntilFresh === 0
              ? 'Fully recovered & ready for peak output'
              : `~${state.hoursUntilFresh}h until fully fresh`}
          </span>
          {state.isOverridden && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                setSliderDraft(null);
                await onOverrideRecovery(selectedMuscle, 100, true);
              }}
            >
              <RotateCcw size={12} /> Reset Auto
            </button>
          )}
        </div>

        <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <div className="row-between" style={{ marginBottom: 6 }}>
            <span className="xs-muted">Adjust recovery manually (e.g. extra soreness or rest)</span>
            <span className="xs-muted tabular">{displayedPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={displayedPct}
            onChange={(e) => setSliderDraft(Number(e.target.value))}
            onMouseUp={async () => {
              if (sliderDraft !== null) {
                await onOverrideRecovery(selectedMuscle, sliderDraft);
                setSliderDraft(null);
              }
            }}
            onTouchEnd={async () => {
              if (sliderDraft !== null) {
                await onOverrideRecovery(selectedMuscle, sliderDraft);
                setSliderDraft(null);
              }
            }}
          />
        </div>
      </div>

      {/* Fresh Muscle Recommendations */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="section-title">Freshest Muscles Today</h2>
            <div className="xs-muted">Highest recovery readiness for your next session</div>
          </div>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => onBuildTargetedWorkout(freshest)}
          >
            <Sparkles size={14} /> Train Fresh
          </button>
        </div>

        <div className="grid-2">
          {freshest.map((m) => (
            <button
              key={m}
              className="stat-card"
              style={{ textAlign: 'left', border: '1px solid var(--border)' }}
              onClick={() => {
                setSelectedMuscle(m);
                setSliderDraft(null);
              }}
            >
              <div className="row-between">
                <strong style={{ fontSize: 13.5 }}>{MUSCLE_MAP[m].name}</strong>
                <span className="pill-tag pill-fresh tabular">{recovery[m].recoveryPct}%</span>
              </div>
              <div className="progress-track" style={{ marginTop: 8 }}>
                <div
                  className="progress-fill fresh"
                  style={{ width: `${recovery[m].recoveryPct}%` }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Complete 16-Muscle Recovery Matrix + Custom Target Builder */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="section-title">All Muscle Groups</h2>
            <div className="xs-muted">Select muscles to build a custom targeted workout</div>
          </div>
          {customSelection.length > 0 && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                onBuildTargetedWorkout(customSelection);
                setCustomSelection([]);
              }}
            >
              <Zap size={14} /> Train ({customSelection.length})
            </button>
          )}
        </div>

        <div className="stack-sm">
          {PRIMARY_DISPLAY_MUSCLES.map((m) => {
            const st = recovery[m];
            const picked = customSelection.includes(m);
            const pillClass =
              st.status === 'fresh'
                ? 'pill-fresh'
                : st.status === 'recovering'
                  ? 'pill-recovering'
                  : 'pill-fatigued';

            return (
              <div
                key={m}
                className="row-between"
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: picked ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                }}
                onClick={() => {
                  setSelectedMuscle(m);
                  setSliderDraft(null);
                }}
              >
                <div style={{ flex: 1 }}>
                  <div className="row-between" style={{ marginBottom: 5 }}>
                    <span style={{ fontWeight: 600, fontSize: 13.5 }}>{MUSCLE_MAP[m].name}</span>
                    <span className={`pill-tag ${pillClass} tabular`}>{st.recoveryPct}%</span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${st.recoveryPct}%`,
                        background: getRecoveryColor(st.recoveryPct),
                      }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className={`chip ${picked ? 'active' : ''}`}
                  style={{ marginLeft: 10, padding: '5px 10px' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCustomMuscle(m);
                  }}
                >
                  {picked ? 'Targeted' : '+ Target'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
