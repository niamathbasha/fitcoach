import {
  ActiveWorkout,
  BootstrapPayload,
  ExercisePreference,
  GymProfile,
  PersonalRecordEvent,
  SavedRoutineExercise,
  UserSettings,
} from '../types';
import { localStore } from './localStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

let backendState: 'unknown' | 'cloud' | 'local' = 'unknown';

async function detectBackend(): Promise<'cloud' | 'local'> {
  if (backendState !== 'unknown') return backendState;
  if (!API_BASE && typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    backendState = 'local';
    return 'local';
  }
  try {
    const res = await fetch(`${API_BASE}/api/health`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const json = await res.json();
      if (json && json.status === 'ok') {
        backendState = 'cloud';
        return 'cloud';
      }
    }
  } catch {
    // No backend server reachable (e.g., GitHub Pages static hosting)
  }
  backendState = 'local';
  return 'local';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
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

async function call<T>(remote: () => Promise<T>, local: () => Promise<T>): Promise<T> {
  const mode = await detectBackend();
  if (mode === 'local') {
    return local();
  }
  return remote();
}

export const api = {
  getStorageMode: (): 'cloud' | 'local' => (backendState === 'cloud' ? 'cloud' : 'local'),

  getMe: () =>
    call<BootstrapPayload>(() => request<BootstrapPayload>('/api/auth/me'), () => localStore.getMe()),

  login: (email: string, password: string) =>
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }),
      () => localStore.login(email, password)
    ),

  register: (name: string, email: string, password: string) =>
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        }),
      () => localStore.register(name, email, password)
    ),

  loginDemo: () =>
    call<BootstrapPayload>(
      () => request<BootstrapPayload>('/api/auth/demo', { method: 'POST' }),
      () => localStore.loginDemo()
    ),

  logout: () =>
    call<{ ok: boolean }>(
      () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
      () => localStore.logout()
    ),

  updateProfile: (payload: { name?: string; settings?: Partial<UserSettings> }) =>
    call<{ user: BootstrapPayload['user']; syncedAt: number }>(
      () =>
        request<{ user: BootstrapPayload['user']; syncedAt: number }>('/api/profile', {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
      () => localStore.updateProfile(payload)
    ),

  createGym: (gym: Partial<GymProfile>) =>
    call<{ gyms: GymProfile[]; syncedAt: number }>(
      () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>('/api/gyms', {
          method: 'POST',
          body: JSON.stringify(gym),
        }),
      () => localStore.createGym(gym)
    ),

  updateGym: (id: string, gym: Partial<GymProfile>) =>
    call<{ gyms: GymProfile[]; syncedAt: number }>(
      () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}`, {
          method: 'PUT',
          body: JSON.stringify(gym),
        }),
      () => localStore.updateGym(id, gym)
    ),

  activateGym: (id: string) =>
    call<{ gyms: GymProfile[]; syncedAt: number }>(
      () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}/activate`, {
          method: 'POST',
        }),
      () => localStore.activateGym(id)
    ),

  deleteGym: (id: string) =>
    call<{ gyms: GymProfile[]; syncedAt: number }>(
      () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}`, {
          method: 'DELETE',
        }),
      () => localStore.deleteGym(id)
    ),

  saveActiveWorkout: (workout: ActiveWorkout | null) =>
    call<{ ok: boolean; syncedAt: number }>(
      () =>
        request<{ ok: boolean; syncedAt: number }>('/api/active-workout', {
          method: 'PUT',
          body: JSON.stringify({ workout }),
        }),
      () => localStore.saveActiveWorkout(workout)
    ),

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
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>('/api/workouts', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localStore.logWorkout(payload)
    ),

  deleteWorkout: (id: string) =>
    call<BootstrapPayload>(
      () => request<BootstrapPayload>(`/api/workouts/${id}`, { method: 'DELETE' }),
      () => localStore.deleteWorkout(id)
    ),

  setMuscleRecovery: (muscleId: string, recoveryPct: number, reset = false) =>
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>(`/api/recovery/${muscleId}`, {
          method: 'PUT',
          body: JSON.stringify({ recoveryPct, reset }),
        }),
      () => localStore.setMuscleRecovery(muscleId, recoveryPct, reset)
    ),

  setExercisePreference: (exerciseId: string, preference: ExercisePreference) =>
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>(`/api/exercise-preferences/${exerciseId}`, {
          method: 'PUT',
          body: JSON.stringify({ preference }),
        }),
      () => localStore.setExercisePreference(exerciseId, preference)
    ),

  saveRoutine: (name: string, description: string, exercises: SavedRoutineExercise[]) =>
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>('/api/routines', {
          method: 'POST',
          body: JSON.stringify({ name, description, exercises }),
        }),
      () => localStore.saveRoutine(name, description, exercises)
    ),

  deleteRoutine: (id: string) =>
    call<BootstrapPayload>(
      () => request<BootstrapPayload>(`/api/routines/${id}`, { method: 'DELETE' }),
      () => localStore.deleteRoutine(id)
    ),

  logBodyWeight: (weightLb: number, date?: string) =>
    call<BootstrapPayload>(
      () =>
        request<BootstrapPayload>('/api/body-metrics', {
          method: 'POST',
          body: JSON.stringify({ weightLb, date }),
        }),
      () => localStore.logBodyWeight(weightLb, date)
    ),

  exportData: () =>
    call<BootstrapPayload>(
      () => request<BootstrapPayload>('/api/export'),
      () => localStore.exportData()
    ),
};
