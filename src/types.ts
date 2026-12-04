export type MuscleId =
  | 'chest'
  | 'shoulders'
  | 'biceps'
  | 'forearms'
  | 'abs'
  | 'upper_back'
  | 'lats'
  | 'lower_back'
  | 'traps'
  | 'triceps'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'adductors'
  | 'abductors';

export type EquipmentId =
  | 'barbell'
  | 'dumbbells'
  | 'kettlebells'
  | 'ez_bar'
  | 'flat_bench'
  | 'incline_bench'
  | 'squat_rack'
  | 'pullup_bar'
  | 'dip_bars'
  | 'cable_machine'
  | 'lat_pulldown'
  | 'leg_press'
  | 'leg_extension'
  | 'leg_curl'
  | 'smith_machine'
  | 'pec_deck'
  | 'chest_press_machine'
  | 'seated_row_machine'
  | 'calf_machine'
  | 'resistance_bands'
  | 'ab_wheel'
  | 'rowing_machine'
  | 'treadmill'
  | 'stationary_bike';

export type SplitType =
  | 'fresh_muscles'
  | 'push'
  | 'pull'
  | 'legs'
  | 'upper'
  | 'lower'
  | 'full_body'
  | 'custom';

export type FitnessGoal =
  | 'hypertrophy'
  | 'strength'
  | 'muscle_tone'
  | 'athletic'
  | 'weight_loss';

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

export type MovementPattern =
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'core'
  | 'isolation'
  | 'cardio';

export type ExerciseCategory = 'compound' | 'isolation' | 'bodyweight' | 'core' | 'cardio';

export type MetricType = 'weight_reps' | 'bodyweight_reps' | 'timed';

export type ExercisePreference = 'normal' | 'more' | 'less' | 'exclude';

export interface ExerciseDefinition {
  id: string;
  name: string;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  equipment: EquipmentId[];
  category: ExerciseCategory;
  movementPattern: MovementPattern;
  metricType: MetricType;
  barWeight: number; // 45 for barbell, 25 for EZ bar, 0 for dumbbells/machines
  defaultRestSec: number;
  difficulty: ExperienceLevel;
  unilateral?: boolean;
  instructions: string[];
  tip: string;
}

export interface UserSettings {
  unit: 'lb' | 'kg';
  theme: 'dark' | 'light';
  defaultRestSec: number;
  soundEnabled: boolean;
  bodyWeightLb: number;
  weeklyGoal: number;
}

export type UserRole = 'user' | 'admin';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  settings: UserSettings;
  createdAt: number;
}

export interface PublishedWorkout {
  id: string;
  title: string;
  description: string;
  splitType: SplitType;
  difficulty: ExperienceLevel;
  durationMin: number;
  exercises: SavedRoutineExercise[];
  isPublished: boolean;
  createdBy: string | null;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  workoutCount: number;
  createdAt: number;
}

export interface GymProfile {
  id: string;
  name: string;
  isActive: boolean;
  equipment: EquipmentId[];
  splitPreference: SplitType;
  goal: FitnessGoal;
  experience: ExperienceLevel;
  durationMin: number;
  warmupEnabled: boolean;
  supersetsEnabled: boolean;
  cardioEnabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkoutSet {
  id: string;
  isWarmup: boolean;
  weight: number;
  reps: number;
  durationSec: number;
  rpe: number;
  completed: boolean;
  previousWeight?: number;
  previousReps?: number;
  isPR?: boolean;
}

export interface ActiveWorkoutExercise {
  instanceId: string;
  exerciseId: string;
  name: string;
  supersetGroup?: string | null;
  restSec: number;
  progressionNote?: string;
  sets: WorkoutSet[];
}

export interface ActiveWorkout {
  id: string;
  gymProfileId: string;
  title: string;
  splitType: SplitType;
  targetMuscles: MuscleId[];
  startedAt: number | null;
  exercises: ActiveWorkoutExercise[];
}

export interface LoggedWorkoutExercise {
  exerciseId: string;
  name: string;
  supersetGroup?: string | null;
  sets: WorkoutSet[];
}

export interface PersonalRecordEvent {
  exerciseId: string;
  exerciseName: string;
  type: '1rm' | 'weight' | 'volume';
  value: number;
  previousValue: number;
}

export interface WorkoutSession {
  id: string;
  gymProfileId: string | null;
  title: string;
  splitType: string;
  startedAt: number;
  completedAt: number;
  durationSec: number;
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  perceivedExertion: number;
  notes: string;
  exercises: LoggedWorkoutExercise[];
  prs: PersonalRecordEvent[];
}

export interface SavedRoutineExercise {
  exerciseId: string;
  sets: number;
  reps: number;
  supersetGroup?: string | null;
}

export interface SavedRoutine {
  id: string;
  name: string;
  description: string;
  exercises: SavedRoutineExercise[];
  createdAt: number;
}

export interface MuscleOverride {
  recoveryPct: number;
  updatedAt: number;
}

export interface BodyMetric {
  id: string;
  date: string;
  weightLb: number;
}

export interface MuscleRecoveryState {
  muscleId: MuscleId;
  recoveryPct: number; // 0 to 100
  status: 'fresh' | 'recovering' | 'fatigued';
  lastTrainedAt: number | null;
  hoursUntilFresh: number;
  recentSets: number;
  isOverridden: boolean;
}

export interface BootstrapPayload {
  user: UserProfile;
  gyms: GymProfile[];
  workouts: WorkoutSession[];
  routines: SavedRoutine[];
  publishedWorkouts: PublishedWorkout[];
  muscleOverrides: Record<string, MuscleOverride>;
  exercisePreferences: Record<string, ExercisePreference>;
  bodyMetrics: BodyMetric[];
  activeWorkout: ActiveWorkout | null;
  syncedAt: number;
}
