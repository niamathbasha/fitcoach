import React, { useMemo, useState } from 'react';
import { Award, Ban, Filter, Plus, Search, ThumbsUp } from 'lucide-react';
import { EXERCISES } from '../data/exercises';
import { MUSCLE_MAP, PRIMARY_DISPLAY_MUSCLES } from '../data/muscles';
import { ExerciseStats, formatWeight } from '../engine/analytics';
import { searchExercises } from '../engine/workoutGenerator';
import {
  ExerciseDefinition,
  ExercisePreference,
  GymProfile,
  MuscleId,
} from '../types';
import { ExerciseDetailModal } from './ExerciseDetailModal';

interface ExercisesTabProps {
  activeGym: GymProfile;
  statsMap: Record<string, ExerciseStats>;
  preferences: Record<string, ExercisePreference>;
  unit: 'lb' | 'kg';
  onSetPreference: (exerciseId: string, pref: ExercisePreference) => Promise<void>;
  onAddExerciseToWorkout: (exerciseId: string) => void;
}

export const ExercisesTab: React.FC<ExercisesTabProps> = ({
  activeGym,
  statsMap,
  preferences,
  unit,
  onSetPreference,
  onAddExerciseToWorkout,
}) => {
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleId | 'all'>('all');
  const [onlyMyGym, setOnlyMyGym] = useState(true);
  const [selectedEx, setSelectedEx] = useState<ExerciseDefinition | null>(null);

  const filtered = useMemo(
    () => searchExercises(query, muscleFilter, onlyMyGym ? activeGym.equipment : null),
    [query, muscleFilter, onlyMyGym, activeGym.equipment]
  );

  return (
    <div className="stack-md">
      <div className="page-header">
        <div>
          <h1 className="page-title">Exercise Library</h1>
          <p className="page-subtitle">
            {filtered.length} of {EXERCISES.length} movements · form cues, PRs &amp; frequency preferences
          </p>
        </div>
      </div>

      {/* Search & Gym Filter */}
      <div className="card card-compact stack-sm">
        <div style={{ position: 'relative' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Search bench press, squat, lats, dumbbell..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            id="exercise-search-input"
          />
        </div>

        <div className="row-between">
          <button
            className={`chip ${onlyMyGym ? 'subtle-active' : ''}`}
            onClick={() => setOnlyMyGym((v) => !v)}
          >
            <Filter size={13} />
            {onlyMyGym ? `Matches ${activeGym.name}` : 'All Equipment'}
          </button>
          <span className="xs-muted tabular">{filtered.length} results</span>
        </div>

        <div className="workout-config-strip">
          <button
            className={`chip ${muscleFilter === 'all' ? 'active' : ''}`}
            onClick={() => setMuscleFilter('all')}
          >
            All Muscles
          </button>
          {PRIMARY_DISPLAY_MUSCLES.map((m) => (
            <button
              key={m}
              className={`chip ${muscleFilter === m ? 'active' : ''}`}
              onClick={() => setMuscleFilter(m)}
            >
              {MUSCLE_MAP[m].shortName}
            </button>
          ))}
        </div>
      </div>

      {/* Exercise List */}
      <div className="stack-sm">
        {filtered.map((ex) => {
          const st = statsMap[ex.id];
          const pref = preferences[ex.id] || 'normal';

          return (
            <div
              key={ex.id}
              className="card card-compact row-between"
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedEx(ex)}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="row" style={{ gap: 6 }}>
                  <strong style={{ fontSize: 14.5 }}>{ex.name}</strong>
                  {pref === 'more' && <ThumbsUp size={13} color="var(--fresh)" />}
                  {pref === 'exclude' && <Ban size={13} color="var(--fatigued)" />}
                </div>
                <div className="row-wrap" style={{ marginTop: 4 }}>
                  {ex.primaryMuscles.map((m) => (
                    <span key={m} className="xs-muted">
                      {MUSCLE_MAP[m].name}
                    </span>
                  ))}
                  <span className="xs-muted">· {ex.category}</span>
                  {st && st.best1RM > 0 && (
                    <span className="pill-tag pill-pr tabular">
                      <Award size={10} /> {formatWeight(st.best1RM, unit)} {unit} 1RM
                    </span>
                  )}
                </div>
              </div>

              <button
                className="icon-btn"
                title="Add to current workout"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddExerciseToWorkout(ex.id);
                }}
              >
                <Plus size={16} />
              </button>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="card" style={{ textAlign: 'center', padding: 32 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>No exercises match those filters</div>
            <div className="muted">
              Try toggling off &quot;Matches {activeGym.name}&quot; or clearing your search.
            </div>
          </div>
        )}
      </div>

      {selectedEx && (
        <ExerciseDetailModal
          exercise={selectedEx}
          stats={statsMap[selectedEx.id]}
          preference={preferences[selectedEx.id] || 'normal'}
          unit={unit}
          onSetPreference={(pref) => onSetPreference(selectedEx.id, pref)}
          onAddToWorkout={() => {
            onAddExerciseToWorkout(selectedEx.id);
            setSelectedEx(null);
          }}
          onClose={() => setSelectedEx(null)}
        />
      )}
    </div>
  );
};
