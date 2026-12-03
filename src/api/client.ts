import {
  ActiveWorkout,
  BootstrapPayload,
  ExercisePreference,
  GymProfile,
  PersonalRecordEvent,
  SavedRoutineExercise,
  UserSettings,
} from '../types';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: () => request<BootstrapPayload>('/api/auth/me'),
  login: (email: string, password: string) =>
    request<BootstrapPayload>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (name: string, email: string, password: string) =>
    request<BootstrapPayload>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  loginDemo: () =>
    request<BootstrapPayload>('/api/auth/demo', {
      method: 'POST',
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateProfile: (payload: { name?: string; settings?: Partial<UserSettings> }) =>
    request<{ user: BootstrapPayload['user']; syncedAt: number }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createGym: (gym: Partial<GymProfile>) =>
    request<{ gyms: GymProfile[]; syncedAt: number }>('/api/gyms', {
      method: 'POST',
      body: JSON.stringify(gym),
    }),

  updateGym: (id: string, gym: Partial<GymProfile>) =>
    request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(gym),
    }),

  activateGym: (id: string) =>
    request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}/activate`, {
      method: 'POST',
    }),

  deleteGym: (id: string) =>
    request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}`, {
      method: 'DELETE',
    }),

  saveActiveWorkout: (workout: ActiveWorkout | null) =>
    request<{ ok: boolean; syncedAt: number }>('/api/active-workout', {
      method: 'PUT',
      body: JSON.stringify({ workout }),
    }),

  logWorkout: (payload: {
    gymProfileId: string | null;
    title: string;
    splitType: string;
    startedAt: number;
    completedAt: number;
    durationSec: number;
    perceivedExertion: number;
    notes: string;
    exercises: ActiveWorkout['exercises'];
    prs: PersonalRecordEvent[];
    trainedMuscles: string[];
  }) =>
    request<BootstrapPayload>('/api/workouts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteWorkout: (id: string) =>
    request<BootstrapPayload>(`/api/workouts/${id}`, {
      method: 'DELETE',
    }),

  setMuscleRecovery: (muscleId: string, recoveryPct: number, reset = false) =>
    request<BootstrapPayload>(`/api/recovery/${muscleId}`, {
      method: 'PUT',
      body: JSON.stringify({ recoveryPct, reset }),
    }),

  setExercisePreference: (exerciseId: string, preference: ExercisePreference) =>
    request<BootstrapPayload>(`/api/exercise-preferences/${exerciseId}`, {
      method: 'PUT',
      body: JSON.stringify({ preference }),
    }),

  saveRoutine: (name: string, description: string, exercises: SavedRoutineExercise[]) =>
    request<BootstrapPayload>('/api/routines', {
      method: 'POST',
      body: JSON.stringify({ name, description, exercises }),
    }),

  deleteRoutine: (id: string) =>
    request<BootstrapPayload>(`/api/routines/${id}`, {
      method: 'DELETE',
    }),

  logBodyWeight: (weightLb: number, date?: string) =>
    request<BootstrapPayload>('/api/body-metrics', {
      method: 'POST',
      body: JSON.stringify({ weightLb, date }),
    }),

  exportData: () => request<BootstrapPayload>('/api/export'),
};
