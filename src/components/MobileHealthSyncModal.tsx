import React, { useState } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Download,
  Flame,
  HeartPulse,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { formatWeight } from '../engine/analytics';
import {
  buildAppleHealthShortcutUrl,
  buildMobileHealthPayload,
  buildMobileShareText,
  buildWorkoutIcs,
  buildWorkoutTcx,
  downloadTextFile,
  tryNativeHealthSync,
} from '../utils/mobileHealth';
import { WorkoutSession } from '../types';

interface MobileHealthSyncModalProps {
  workout: WorkoutSession;
  bodyWeightLb: number;
  unit: 'lb' | 'kg';
  onClose: () => void;
}

export const MobileHealthSyncModal: React.FC<MobileHealthSyncModalProps> = ({
  workout,
  bodyWeightLb,
  unit,
  onClose,
}) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [showIosGuide, setShowIosGuide] = useState(false);

  const payload = buildMobileHealthPayload(workout, bodyWeightLb);
  const safeSlug = workout.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'workout';
  const datePart = payload.startedAtIso.slice(0, 10);

  const handleAppleHealth = async () => {
    const syncedNatively = await tryNativeHealthSync(payload);
    if (syncedNatively) {
      setStatusMsg('Logged directly to native Mobile Health!');
      return;
    }
    const url = buildAppleHealthShortcutUrl(payload);
    window.location.href = url;
    setStatusMsg('Opening Apple Shortcuts to log workout into Apple Health...');
  };

  const handleDownloadTcx = () => {
    const xml = buildWorkoutTcx(payload);
    downloadTextFile(`fitcoach-${datePart}-${safeSlug}.tcx`, xml, 'application/vnd.garmin.tcx+xml');
    setStatusMsg('TCX file downloaded — import into Strava, Garmin, Google Fit, or HealthFit.');
  };

  const handleDownloadIcs = () => {
    const ics = buildWorkoutIcs(payload);
    downloadTextFile(`fitcoach-${datePart}-${safeSlug}.ics`, ics, 'text/calendar;charset=utf-8');
    setStatusMsg('Calendar file downloaded — tap to save workout time & type to your phone calendar.');
  };

  const handleNativeShare = async () => {
    const text = buildMobileShareText(payload, unit);
    if (navigator.share) {
      try {
        await navigator.share({ title: payload.title, text });
        setStatusMsg('Workout summary shared!');
        return;
      } catch {
        // User canceled native share sheet
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setStatusMsg('Workout summary copied to clipboard!');
    } catch {
      setStatusMsg('Could not copy automatically.');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="row" style={{ gap: 8 }}>
            <HeartPulse size={20} color="var(--accent)" />
            <h3 className="modal-title">Update Workout to Mobile</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close mobile health sync">
            <X size={18} />
          </button>
        </div>

        <div className="stack-md">
          {/* Workout Summary Banner (Fitbod-style Health payload preview) */}
          <div className="card card-compact stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 15 }}>{payload.title}</strong>
              <span className="pill-tag pill-fatigued">{payload.workoutType}</span>
            </div>

            <div className="grid-3" style={{ marginTop: 4 }}>
              <div className="stat-card" style={{ padding: '8px 10px' }}>
                <div className="stat-label">Time Spent</div>
                <div className="stat-value row" style={{ fontSize: 17, gap: 4 }}>
                  <Clock size={14} color="var(--accent)" /> {payload.durationMin}m
                </div>
              </div>
              <div className="stat-card" style={{ padding: '8px 10px' }}>
                <div className="stat-label">Active Cal</div>
                <div className="stat-value row" style={{ fontSize: 17, gap: 4 }}>
                  <Flame size={14} color="var(--recovering)" /> ~{payload.activeCalories}
                </div>
              </div>
              <div className="stat-card" style={{ padding: '8px 10px' }}>
                <div className="stat-label">Volume</div>
                <div className="stat-value" style={{ fontSize: 16 }}>
                  {formatWeight(payload.totalVolumeLb, unit).toLocaleString()} {unit}
                </div>
              </div>
            </div>

            <div className="xs-muted">
              {new Date(payload.startedAtIso).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}{' '}
              →{' '}
              {new Date(payload.completedAtIso).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}{' '}
              · {payload.totalSets} sets · RPE {payload.perceivedExertion}/10
            </div>
          </div>

          {statusMsg && (
            <div
              className="error-banner row"
              style={{ background: 'var(--fresh-soft)', color: 'var(--fresh)', gap: 6 }}
            >
              <Check size={15} /> <span>{statusMsg}</span>
            </div>
          )}

          {/* Sync Actions */}
          <div className="stack-sm">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handleAppleHealth}
              id="btn-sync-apple-health"
            >
              <HeartPulse size={16} /> Send to Apple Health (iOS Shortcut)
            </button>

            <div className="grid-2">
              <button type="button" className="btn btn-secondary" onClick={handleDownloadTcx}>
                <Download size={15} /> Export .TCX
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleDownloadIcs}>
                <CalendarPlus size={15} /> Phone Calendar
              </button>
            </div>

            <button type="button" className="btn btn-secondary btn-block" onClick={handleNativeShare}>
              <Share2 size={15} /> Share Workout Summary
            </button>
          </div>

          {/* 3-Step Apple Health Shortcut Setup Recipe */}
          <div className="card card-compact">
            <button
              type="button"
              className="row-between"
              style={{
                width: '100%',
                background: 'none',
                border: 'none',
                padding: 0,
                textAlign: 'left',
              }}
              onClick={() => setShowIosGuide((v) => !v)}
            >
              <span className="row" style={{ gap: 7, fontWeight: 700, fontSize: 13 }}>
                <Smartphone size={15} color="var(--accent)" />
                One-time iPhone Apple Health Setup (30 sec)
              </span>
              <span className="xs-muted">{showIosGuide ? 'Hide' : 'Show'}</span>
            </button>

            {showIosGuide && (
              <ol
                style={{
                  margin: '10px 0 0',
                  paddingLeft: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                }}
              >
                <li>
                  Open the <strong>Shortcuts</strong> app on your iPhone and create a shortcut named
                  exactly <code>Log FitCoach Workout</code>.
                </li>
                <li>
                  Add action <strong>Get Dictionary from Input</strong> (using{' '}
                  <em>Shortcut Input</em>).
                </li>
                <li>
                  Add action <strong>Log Workout</strong> (Apple Health): set Type ={' '}
                  <code>Traditional Strength Training</code>, Date = <code>start</code>, Duration ={' '}
                  <code>minutes</code> min, Calories = <code>calories</code> kcal.
                </li>
                <li>
                  Done! Every tap on <strong>Send to Apple Health</strong> writes your workout type,
                  duration, and calories straight to Apple Health &amp; your Apple Watch rings.
                </li>
              </ol>
            )}
          </div>

          <button type="button" className="btn btn-ghost btn-block btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
