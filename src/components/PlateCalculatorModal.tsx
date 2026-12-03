import React, { useState } from 'react';
import { X } from 'lucide-react';
import { computePlatesPerSide } from '../engine/analytics';

interface PlateCalculatorModalProps {
  initialWeight: number;
  barWeightLb: number;
  unit: 'lb' | 'kg';
  onClose: () => void;
}

const PLATE_STYLE: Record<number, { color: string; height: number; width: number }> = {
  45: { color: '#DC2626', height: 78, width: 17 },
  35: { color: '#2563EB', height: 68, width: 15 },
  25: { color: '#D97706', height: 60, width: 15 },
  20: { color: '#2563EB', height: 74, width: 16 },
  15: { color: '#D97706', height: 64, width: 15 },
  10: { color: '#16A34A', height: 48, width: 13 },
  5: { color: '#4B5563', height: 40, width: 12 },
  2.5: { color: '#64748B', height: 34, width: 11 },
  1.25: { color: '#94A3B8', height: 30, width: 10 },
};

export const PlateCalculatorModal: React.FC<PlateCalculatorModalProps> = ({
  initialWeight,
  barWeightLb,
  unit,
  onClose,
}) => {
  const [target, setTarget] = useState<number>(initialWeight || (unit === 'kg' ? 60 : 135));
  const [bar, setBar] = useState<number>(barWeightLb || 45);

  const result = computePlatesPerSide(target, bar, unit);

  const plateCounts: Record<number, number> = {};
  for (const p of result.plates) {
    plateCounts[p] = (plateCounts[p] || 0) + 1;
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Barbell Plate Calculator</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close plate calculator">
            <X size={18} />
          </button>
        </div>

        <div className="stack-md">
          <div className="grid-2">
            <div>
              <label className="field-label">Target Weight ({unit})</label>
              <input
                type="number"
                className="input tabular"
                value={target}
                step={unit === 'kg' ? 2.5 : 5}
                min={0}
                onChange={(e) => setTarget(Number(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="field-label">Bar Type</label>
              <select
                className="select"
                value={bar}
                onChange={(e) => setBar(Number(e.target.value))}
              >
                <option value={45}>Olympic Bar ({unit === 'kg' ? '20 kg' : '45 lb'})</option>
                <option value={35}>Women&apos;s Bar ({unit === 'kg' ? '15 kg' : '35 lb'})</option>
                <option value={25}>EZ-Curl Bar ({unit === 'kg' ? '10 kg' : '25 lb'})</option>
                <option value={20}>Smith Bar ({unit === 'kg' ? '10 kg' : '20 lb'})</option>
              </select>
            </div>
          </div>

          <div className="barbell-visual">
            <div className="bar-shaft" />
            <div className="bar-collar" />
            {result.plates.length === 0 ? (
              <span className="xs-muted" style={{ padding: '0 10px' }}>
                Bar only
              </span>
            ) : (
              result.plates.map((p, i) => {
                const st = PLATE_STYLE[p] || { color: '#64748B', height: 42, width: 13 };
                return (
                  <div
                    key={`${p}-${i}`}
                    className="plate-disc"
                    style={{
                      background: st.color,
                      height: st.height,
                      width: st.width,
                    }}
                  >
                    {p}
                  </div>
                );
              })
            )}
            <div className="bar-sleeve" />
          </div>

          <div className="card card-compact">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="muted">Load per side</span>
              <strong className="tabular">
                Total: {result.achievableWeight} {unit}
              </strong>
            </div>
            {result.plates.length === 0 ? (
              <div className="muted">Empty bar — no plates needed.</div>
            ) : (
              <div className="row-wrap">
                {Object.entries(plateCounts).map(([wt, qty]) => (
                  <span key={wt} className="pill-tag pill-neutral tabular">
                    {qty} × {wt} {unit}
                  </span>
                ))}
              </div>
            )}
            {result.remainder > 0 && (
              <div className="xs-muted" style={{ marginTop: 8 }}>
                Closest standard plate load ({result.remainder} {unit} shy of target).
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
