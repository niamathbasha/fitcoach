import React from 'react';
import { MUSCLE_MAP } from '../data/muscles';
import { getHeatmapFill } from '../engine/recovery';
import { MuscleId, MuscleRecoveryState } from '../types';

interface BodyHeatmapProps {
  recovery: Record<MuscleId, MuscleRecoveryState>;
  selectedMuscle?: MuscleId | null;
  highlightedMuscles?: MuscleId[];
  onSelectMuscle?: (muscleId: MuscleId) => void;
  isDark?: boolean;
  compact?: boolean;
}

export const BodyHeatmap: React.FC<BodyHeatmapProps> = ({
  recovery,
  selectedMuscle = null,
  highlightedMuscles,
  onSelectMuscle,
  isDark = true,
  compact = false,
}) => {
  const fillFor = (id: MuscleId) => {
    if (highlightedMuscles && highlightedMuscles.length > 0) {
      return highlightedMuscles.includes(id)
        ? '#FF4D3D'
        : isDark
          ? '#262E3F'
          : '#CBD5E1';
    }
    return getHeatmapFill(recovery[id]?.recoveryPct ?? 100, isDark);
  };

  const titleFor = (id: MuscleId) => {
    const info = MUSCLE_MAP[id];
    const r = recovery[id];
    return `${info.name}: ${r?.recoveryPct ?? 100}% recovered`;
  };

  const cls = (id: MuscleId) =>
    `muscle-path${selectedMuscle === id ? ' selected' : ''}`;

  const click = (id: MuscleId) => {
    if (onSelectMuscle) onSelectMuscle(id);
  };

  return (
    <div>
      <div className="heatmap-stage" style={compact ? { padding: '4px 0', gap: 6 } : undefined}>
        {/* FRONT VIEW */}
        <div className="body-figure-wrap" style={compact ? { maxWidth: 120 } : undefined}>
          {!compact && <div className="body-figure-label">Front</div>}
          <svg
            viewBox="0 0 200 390"
            className="body-svg"
            role="img"
            aria-label="Front muscle recovery diagram"
          >
            {/* Head & Neck */}
            <ellipse cx="100" cy="27" rx="16" ry="20" fill="var(--body-silhouette)" />
            <path d="M90 45 L110 45 L114 60 L86 60 Z" fill="var(--body-silhouette)" />

            {/* Base Torso & Limbs Silhouette */}
            <path
              d="M62 66 Q100 56 138 66 L154 96 L168 184 L154 188 L142 126 L133 192 L139 292 L132 372 L112 372 L106 270 L100 222 L94 270 L88 372 L68 372 L61 292 L67 192 L58 126 L46 188 L32 184 L46 96 Z"
              fill="var(--body-silhouette)"
              stroke="var(--body-stroke)"
              strokeWidth="1.2"
            />

            {/* Traps (Upper Front) */}
            <g className={cls('traps')} onClick={() => click('traps')}>
              <title>{titleFor('traps')}</title>
              <path d="M86 54 L66 66 L82 70 L94 60 Z" fill={fillFor('traps')} />
              <path d="M114 54 L134 66 L118 70 L106 60 Z" fill={fillFor('traps')} />
            </g>

            {/* Shoulders (Anterior / Lateral Delts) */}
            <g className={cls('shoulders')} onClick={() => click('shoulders')}>
              <title>{titleFor('shoulders')}</title>
              <path d="M64 66 Q48 72 47 94 Q55 100 66 94 L70 72 Z" fill={fillFor('shoulders')} />
              <path d="M136 66 Q152 72 153 94 Q145 100 134 94 L130 72 Z" fill={fillFor('shoulders')} />
            </g>

            {/* Chest (Pectorals) */}
            <g className={cls('chest')} onClick={() => click('chest')}>
              <title>{titleFor('chest')}</title>
              <path d="M70 72 L98 73 L98 110 Q80 114 68 100 Z" fill={fillFor('chest')} />
              <path d="M130 72 L102 73 L102 110 Q120 114 132 100 Z" fill={fillFor('chest')} />
            </g>

            {/* Biceps */}
            <g className={cls('biceps')} onClick={() => click('biceps')}>
              <title>{titleFor('biceps')}</title>
              <path d="M48 97 Q43 118 47 136 Q56 138 61 124 L62 98 Z" fill={fillFor('biceps')} />
              <path d="M152 97 Q157 118 153 136 Q144 138 139 124 L138 98 Z" fill={fillFor('biceps')} />
            </g>

            {/* Forearms */}
            <g className={cls('forearms')} onClick={() => click('forearms')}>
              <title>{titleFor('forearms')}</title>
              <path d="M46 139 L58 140 L48 184 L36 181 Z" fill={fillFor('forearms')} />
              <path d="M154 139 L142 140 L152 184 L164 181 Z" fill={fillFor('forearms')} />
            </g>

            {/* Abs & Obliques */}
            <g className={cls('abs')} onClick={() => click('abs')}>
              <title>{titleFor('abs')}</title>
              <rect x="85" y="114" width="13" height="17" rx="3" fill={fillFor('abs')} />
              <rect x="102" y="114" width="13" height="17" rx="3" fill={fillFor('abs')} />
              <rect x="85" y="134" width="13" height="17" rx="3" fill={fillFor('abs')} />
              <rect x="102" y="134" width="13" height="17" rx="3" fill={fillFor('abs')} />
              <rect x="86" y="154" width="12" height="18" rx="3" fill={fillFor('abs')} />
              <rect x="102" y="154" width="12" height="18" rx="3" fill={fillFor('abs')} />
              <path d="M88 175 L112 175 L106 196 L94 196 Z" fill={fillFor('abs')} />
              {/* Obliques */}
              <path d="M71 112 L82 118 L82 176 L70 166 Z" fill={fillFor('abs')} opacity="0.88" />
              <path d="M129 112 L118 118 L118 176 L130 166 Z" fill={fillFor('abs')} opacity="0.88" />
            </g>

            {/* Adductors (Inner Thigh) */}
            <g className={cls('adductors')} onClick={() => click('adductors')}>
              <title>{titleFor('adductors')}</title>
              <path d="M97 212 L85 215 L88 268 L96 258 Z" fill={fillFor('adductors')} />
              <path d="M103 212 L115 215 L112 268 L104 258 Z" fill={fillFor('adductors')} />
            </g>

            {/* Quadriceps */}
            <g className={cls('quads')} onClick={() => click('quads')}>
              <title>{titleFor('quads')}</title>
              <path d="M68 202 L85 208 L86 282 Q72 288 64 268 Z" fill={fillFor('quads')} />
              <path d="M132 202 L115 208 L114 282 Q128 288 136 268 Z" fill={fillFor('quads')} />
            </g>

            {/* Front Calves / Shins hint */}
            <g className={cls('calves')} onClick={() => click('calves')}>
              <title>{titleFor('calves')}</title>
              <path d="M67 302 Q62 325 69 354 L76 354 L76 304 Z" fill={fillFor('calves')} opacity="0.82" />
              <path d="M133 302 Q138 325 131 354 L124 354 L124 304 Z" fill={fillFor('calves')} opacity="0.82" />
            </g>
          </svg>
        </div>

        {/* BACK VIEW */}
        <div className="body-figure-wrap" style={compact ? { maxWidth: 120 } : undefined}>
          {!compact && <div className="body-figure-label">Back</div>}
          <svg
            viewBox="0 0 200 390"
            className="body-svg"
            role="img"
            aria-label="Back muscle recovery diagram"
          >
            {/* Head & Neck */}
            <ellipse cx="100" cy="27" rx="16" ry="20" fill="var(--body-silhouette)" />
            <path d="M90 45 L110 45 L114 60 L86 60 Z" fill="var(--body-silhouette)" />

            {/* Base Silhouette */}
            <path
              d="M62 66 Q100 56 138 66 L154 96 L168 184 L154 188 L142 126 L133 192 L139 292 L132 372 L112 372 L106 270 L100 222 L94 270 L88 372 L68 372 L61 292 L67 192 L58 126 L46 188 L32 184 L46 96 Z"
              fill="var(--body-silhouette)"
              stroke="var(--body-stroke)"
              strokeWidth="1.2"
            />

            {/* Traps */}
            <g className={cls('traps')} onClick={() => click('traps')}>
              <title>{titleFor('traps')}</title>
              <path d="M88 53 L112 53 L130 70 L100 94 L70 70 Z" fill={fillFor('traps')} />
            </g>

            {/* Rear Shoulders */}
            <g className={cls('shoulders')} onClick={() => click('shoulders')}>
              <title>{titleFor('shoulders')}</title>
              <path d="M64 67 Q48 73 47 94 Q56 99 66 92 L70 73 Z" fill={fillFor('shoulders')} />
              <path d="M136 67 Q152 73 153 94 Q144 99 134 92 L130 73 Z" fill={fillFor('shoulders')} />
            </g>

            {/* Upper Back (Rhomboids / Mid-Traps) */}
            <g className={cls('upper_back')} onClick={() => click('upper_back')}>
              <title>{titleFor('upper_back')}</title>
              <path d="M72 75 L98 96 L98 134 L77 120 Z" fill={fillFor('upper_back')} />
              <path d="M128 75 L102 96 L102 134 L123 120 Z" fill={fillFor('upper_back')} />
            </g>

            {/* Lats */}
            <g className={cls('lats')} onClick={() => click('lats')}>
              <title>{titleFor('lats')}</title>
              <path d="M66 96 L78 124 L86 156 L71 154 L63 120 Z" fill={fillFor('lats')} />
              <path d="M134 96 L122 124 L114 156 L129 154 L137 120 Z" fill={fillFor('lats')} />
            </g>

            {/* Lower Back (Erectors) */}
            <g className={cls('lower_back')} onClick={() => click('lower_back')}>
              <title>{titleFor('lower_back')}</title>
              <path d="M86 138 L98 138 L98 182 L82 178 Z" fill={fillFor('lower_back')} />
              <path d="M114 138 L102 138 L102 182 L118 178 Z" fill={fillFor('lower_back')} />
            </g>

            {/* Triceps */}
            <g className={cls('triceps')} onClick={() => click('triceps')}>
              <title>{titleFor('triceps')}</title>
              <path d="M47 97 Q42 119 46 137 L58 136 L62 100 Z" fill={fillFor('triceps')} />
              <path d="M153 97 Q158 119 154 137 L142 136 L138 100 Z" fill={fillFor('triceps')} />
            </g>

            {/* Forearms (Back) */}
            <g className={cls('forearms')} onClick={() => click('forearms')}>
              <title>{titleFor('forearms')}</title>
              <path d="M46 140 L57 141 L47 183 L36 180 Z" fill={fillFor('forearms')} />
              <path d="M154 140 L143 141 L153 183 L164 180 Z" fill={fillFor('forearms')} />
            </g>

            {/* Abductors (Glute Medius / Outer Hip) */}
            <g className={cls('abductors')} onClick={() => click('abductors')}>
              <title>{titleFor('abductors')}</title>
              <path d="M72 178 L80 184 L74 212 L65 204 Z" fill={fillFor('abductors')} />
              <path d="M128 178 L120 184 L126 212 L135 204 Z" fill={fillFor('abductors')} />
            </g>

            {/* Glutes */}
            <g className={cls('glutes')} onClick={() => click('glutes')}>
              <title>{titleFor('glutes')}</title>
              <path d="M80 184 L99 186 L99 224 Q80 232 72 214 Z" fill={fillFor('glutes')} />
              <path d="M120 184 L101 186 L101 224 Q120 232 128 214 Z" fill={fillFor('glutes')} />
            </g>

            {/* Hamstrings */}
            <g className={cls('hamstrings')} onClick={() => click('hamstrings')}>
              <title>{titleFor('hamstrings')}</title>
              <path d="M71 226 Q86 234 95 228 L91 286 L67 284 Z" fill={fillFor('hamstrings')} />
              <path d="M129 226 Q114 234 105 228 L109 286 L133 284 Z" fill={fillFor('hamstrings')} />
            </g>

            {/* Calves */}
            <g className={cls('calves')} onClick={() => click('calves')}>
              <title>{titleFor('calves')}</title>
              <path d="M68 298 Q62 324 71 352 L84 352 Q90 326 85 298 Z" fill={fillFor('calves')} />
              <path d="M132 298 Q138 324 129 352 L116 352 Q110 326 115 298 Z" fill={fillFor('calves')} />
            </g>
          </svg>
        </div>
      </div>

      {!compact && !highlightedMuscles && (
        <div className="heatmap-legend">
          <span>
            <i className="legend-dot" style={{ background: '#FF4D3D' }} />
            Fatigued (0–35%)
          </span>
          <span>
            <i className="legend-dot" style={{ background: '#F59E0B' }} />
            Recovering (36–74%)
          </span>
          <span>
            <i className="legend-dot" style={{ background: '#22C55E' }} />
            Fresh (75–100%)
          </span>
        </div>
      )}
    </div>
  );
};
