import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Crown,
  Download,
  Flame,
  HeartPulse,
  Image as ImageIcon,
  Share2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { computeWorkoutAchievements, TrophyTier, WorkoutTrophy } from '../engine/achievements';
import { WorkoutSession } from '../types';
import {
  canvasToPngBlob,
  downloadBlob,
  renderWorkoutShareCardCanvas,
  shareWorkoutPictureCard,
} from '../utils/workoutShareCard';

interface WorkoutSummaryCardModalProps {
  workout: WorkoutSession;
  allWorkouts: WorkoutSession[];
  athleteName: string;
  bodyWeightLb: number;
  unit: 'lb' | 'kg';
  onOpenMobileHealth: (workout: WorkoutSession) => void;
  onClose: () => void;
}

function TrophyIcon({ icon, color }: { icon: WorkoutTrophy['icon']; color: string }) {
  switch (icon) {
    case 'crown':
      return <Crown size={18} color={color} />;
    case 'flame':
      return <Flame size={18} color={color} />;
    case 'zap':
      return <Zap size={18} color={color} />;
    case 'medal':
      return <Award size={18} color={color} />;
    default:
      return <Trophy size={18} color={color} />;
  }
}

const TIER_STYLES: Record<TrophyTier, { bg: string; border: string; color: string }> = {
  gold: {
    bg: 'rgba(250, 204, 21, 0.12)',
    border: 'rgba(250, 204, 21, 0.45)',
    color: '#FACC15',
  },
  crimson: {
    bg: 'rgba(244, 63, 94, 0.12)',
    border: 'rgba(244, 63, 94, 0.45)',
    color: '#FB7185',
  },
  emerald: {
    bg: 'rgba(52, 211, 153, 0.12)',
    border: 'rgba(52, 211, 153, 0.45)',
    color: '#34D399',
  },
  silver: {
    bg: 'rgba(148, 163, 184, 0.12)',
    border: 'rgba(148, 163, 184, 0.4)',
    color: '#CBD5E1',
  },
};

export const WorkoutSummaryCardModal: React.FC<WorkoutSummaryCardModalProps> = ({
  workout,
  allWorkouts,
  athleteName,
  bodyWeightLb,
  unit,
  onOpenMobileHealth,
  onClose,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const report = useMemo(
    () => computeWorkoutAchievements(workout, allWorkouts, unit),
    [workout, allWorkouts, unit]
  );

  const shareOpts = useMemo(
    () => ({ workout, report, athleteName, bodyWeightLb, unit }),
    [workout, report, athleteName, bodyWeightLb, unit]
  );

  // Render live PNG preview card
  useEffect(() => {
    try {
      const canvas = renderWorkoutShareCardCanvas(shareOpts);
      setPreviewUrl(canvas.toDataURL('image/png'));
    } catch {
      setPreviewUrl(null);
    }
  }, [shareOpts]);

  const handleSharePicture = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const result = await shareWorkoutPictureCard(shareOpts);
      if (result === 'shared') {
        setStatusMsg('Achievement card shared!');
      } else if (result === 'downloaded') {
        setStatusMsg('Achievement picture (.PNG) saved — ready to share anywhere!');
      }
    } catch {
      setStatusMsg('Could not generate image on this browser.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPng = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const canvas = renderWorkoutShareCardCanvas(shareOpts);
      const blob = await canvasToPngBlob(canvas);
      const datePart = new Date(workout.completedAt).toISOString().slice(0, 10);
      const slug =
        workout.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 28) || 'workout';
      downloadBlob(blob, `fitcoach-trophy-${datePart}-${slug}.png`);
      setStatusMsg('High-res achievement card (.PNG) downloaded!');
    } catch {
      setStatusMsg('Could not save PNG image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} id="trophy-summary-modal">
        <div className="modal-header">
          <div className="row" style={{ gap: 8 }}>
            <Trophy size={20} color="#FACC15" />
            <h3 className="modal-title">{report.headline}</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close trophy summary">
            <X size={18} />
          </button>
        </div>

        <div className="stack-md">
          {/* Earned Trophies & Rewards */}
          <div className="stack-sm">
            {report.trophies.map((t) => {
              const st = TIER_STYLES[t.tier];
              return (
                <div
                  key={t.id}
                  className="trophy-badge-row"
                  style={{
                    background: st.bg,
                    borderColor: st.border,
                  }}
                >
                  <div className="trophy-icon-circle" style={{ borderColor: st.border }}>
                    <TrophyIcon icon={t.icon} color={st.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>{t.title}</div>
                    <div className="xs-muted" style={{ marginTop: 1 }}>
                      {t.subtitle}
                    </div>
                  </div>
                  <strong className="tabular" style={{ color: st.color, fontSize: 13.5, flexShrink: 0 }}>
                    {t.metric}
                  </strong>
                </div>
              );
            })}
          </div>

          {/* Live Shareable Picture Preview (1080×1350 PNG) */}
          <div className="share-card-preview-frame">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`${workout.title} achievement share card`}
                className="share-card-preview-img"
              />
            ) : (
              <div className="muted row" style={{ justifyContent: 'center', padding: 40, gap: 8 }}>
                <ImageIcon size={18} /> Rendering trophy card...
              </div>
            )}
          </div>

          {statusMsg && (
            <div
              className="error-banner row"
              style={{ background: 'var(--fresh-soft)', color: 'var(--fresh)', gap: 6 }}
            >
              <Check size={15} /> <span>{statusMsg}</span>
            </div>
          )}

          {/* Share & Save Actions */}
          <div className="stack-sm">
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              onClick={handleSharePicture}
              disabled={busy}
              id="btn-share-trophy-picture"
            >
              <Share2 size={16} /> {busy ? 'Preparing Picture...' : 'Share as Picture'}
            </button>

            <div className="grid-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleDownloadPng}
                disabled={busy}
                id="btn-download-trophy-png"
              >
                <Download size={15} /> Save Image (.PNG)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenMobileHealth(workout);
                }}
                id="btn-open-mobile-health-from-trophy"
              >
                <HeartPulse size={15} color="var(--accent)" /> Mobile Health
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
