import {
  ActiveWorkout,
  AdminUserSummary,
  BootstrapPayload,
  ExercisePreference,
  ExperienceLevel,
  GymProfile,
  PersonalRecordEvent,
  PublishedWorkout,
  SavedRoutineExercise,
  SplitType,
  UserRole,
  UserSettings,
} from '../types';
import { localStore } from './localStore';
import { isSupabaseConfigured, supabaseStore } from './supabaseStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const DEMO_FLAG_KEY = 'fitcoach_demo_sandbox_active';

export type StorageMode = 'supabase' | 'cloud' | 'demo' | 'local';

let backendState: 'unknown' | 'supabase' | 'cloud' | 'local' = isSupabaseConfigured()
  ? 'supabase'
  : 'unknown';

function isDemoSandboxActive(): boolean {
  try {
    return localStorage.getItem(DEMO_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function setDemoSandboxActive(active: boolean) {
  try {
    if (active) localStorage.setItem(DEMO_FLAG_KEY, '1');
    else localStorage.removeItem(DEMO_FLAG_KEY);
  } catch {
    // ignore storage errors
  }
}

async function detectBackend(): Promise<'supabase' | 'cloud' | 'local'> {
  if (isSupabaseConfigured()) {
    backendState = 'supabase';
    return 'supabase';
  }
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
    // No backend server reachable (e.g., GitHub Pages static hosting without Supabase keys)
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

async function dispatch<T>(handlers: {
  supabase: () => Promise<T>;
  cloud: () => Promise<T>;
  local: () => Promise<T>;
}): Promise<T> {
  const mode = await detectBackend();
  if (mode === 'supabase') {
    // Keep Demo Account isolated in local sandbox so visitors don't pollute Supabase auth.users
    if (isDemoSandboxActive()) return handlers.local();
    return handlers.supabase();
  }
  if (mode === 'cloud') {
    return handlers.cloud();
  }
  return handlers.local();
}

export const api = {
  getStorageMode: (): StorageMode => {
    if (backendState === 'supabase') {
      return isDemoSandboxActive() ? 'demo' : 'supabase';
    }
    if (backendState === 'cloud') return 'cloud';
    return 'local';
  },

  getMe: async (): Promise<BootstrapPayload> => {
    const mode = await detectBackend();
    if (mode === 'supabase') {
      if (isDemoSandboxActive()) {
        return localStore.getMe();
      }
      return supabaseStore.getMe();
    }
    if (mode === 'cloud') {
      return request<BootstrapPayload>('/api/auth/me');
    }
    return localStore.getMe();
  },

  login: async (email: string, password: string): Promise<BootstrapPayload> => {
    setDemoSandboxActive(false);
    return dispatch({
      supabase: () => supabaseStore.login(email, password),
      cloud: () =>
        request<BootstrapPayload>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }),
      local: () => localStore.login(email, password),
    });
  },

  register: async (name: string, email: string, password: string): Promise<BootstrapPayload> => {
    setDemoSandboxActive(false);
    return dispatch({
      supabase: () => supabaseStore.register(name, email, password),
      cloud: () =>
        request<BootstrapPayload>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        }),
      local: () => localStore.register(name, email, password),
    });
  },

  loginDemo: async (): Promise<BootstrapPayload> => {
    const mode = await detectBackend();
    if (mode === 'supabase') {
      setDemoSandboxActive(true);
      return localStore.loginDemo();
    }
    if (mode === 'cloud') {
      return request<BootstrapPayload>('/api/auth/demo', { method: 'POST' });
    }
    return localStore.loginDemo();
  },

  isSupabaseEnabled: (): boolean => isSupabaseConfigured(),

  resetPassword: async (email: string): Promise<{ ok: boolean }> => {
    if (!isSupabaseConfigured()) {
      throw new Error('Password reset emails require Supabase Cloud Sync to be configured.');
    }
    return supabaseStore.resetPassword(email);
  },

  logout: async (): Promise<{ ok: boolean }> => {
    const wasDemo = isDemoSandboxActive();
    setDemoSandboxActive(false);
    const mode = await detectBackend();
    if (mode === 'supabase') {
      if (wasDemo) return localStore.logout();
      return supabaseStore.logout();
    }
    if (mode === 'cloud') {
      return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    }
    return localStore.logout();
  },

  updateProfile: (payload: { name?: string; settings?: Partial<UserSettings> }) =>
    dispatch({
      supabase: () => supabaseStore.updateProfile(payload),
      cloud: () =>
        request<{ user: BootstrapPayload['user']; syncedAt: number }>('/api/profile', {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
      local: () => localStore.updateProfile(payload),
    }),

  createGym: (gym: Partial<GymProfile>) =>
    dispatch({
      supabase: () => supabaseStore.createGym(gym),
      cloud: () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>('/api/gyms', {
          method: 'POST',
          body: JSON.stringify(gym),
        }),
      local: () => localStore.createGym(gym),
    }),

  updateGym: (id: string, gym: Partial<GymProfile>) =>
    dispatch({
      supabase: () => supabaseStore.updateGym(id, gym),
      cloud: () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}`, {
          method: 'PUT',
          body: JSON.stringify(gym),
        }),
      local: () => localStore.updateGym(id, gym),
    }),

  activateGym: (id: string) =>
    dispatch({
      supabase: () => supabaseStore.activateGym(id),
      cloud: () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}/activate`, {
          method: 'POST',
        }),
      local: () => localStore.activateGym(id),
    }),

  deleteGym: (id: string) =>
    dispatch({
      supabase: () => supabaseStore.deleteGym(id),
      cloud: () =>
        request<{ gyms: GymProfile[]; syncedAt: number }>(`/api/gyms/${id}`, {
          method: 'DELETE',
        }),
      local: () => localStore.deleteGym(id),
    }),

  saveActiveWorkout: (workout: ActiveWorkout | null) =>
    dispatch({
      supabase: () => supabaseStore.saveActiveWorkout(workout),
      cloud: () =>
        request<{ ok: boolean; syncedAt: number }>('/api/active-workout', {
          method: 'PUT',
          body: JSON.stringify({ workout }),
        }),
      local: () => localStore.saveActiveWorkout(workout),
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
    dispatch({
      supabase: () => supabaseStore.logWorkout(payload),
      cloud: () =>
        request<BootstrapPayload>('/api/workouts', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      local: () => localStore.logWorkout(payload),
    }),

  deleteWorkout: (id: string) =>
    dispatch({
      supabase: () => supabaseStore.deleteWorkout(id),
      cloud: () => request<BootstrapPayload>(`/api/workouts/${id}`, { method: 'DELETE' }),
      local: () => localStore.deleteWorkout(id),
    }),

  setMuscleRecovery: (muscleId: string, recoveryPct: number, reset = false) =>
    dispatch({
      supabase: () => supabaseStore.setMuscleRecovery(muscleId, recoveryPct, reset),
      cloud: () =>
        request<BootstrapPayload>(`/api/recovery/${muscleId}`, {
          method: 'PUT',
          body: JSON.stringify({ recoveryPct, reset }),
        }),
      local: () => localStore.setMuscleRecovery(muscleId, recoveryPct, reset),
    }),

  setExercisePreference: (exerciseId: string, preference: ExercisePreference) =>
    dispatch({
      supabase: () => supabaseStore.setExercisePreference(exerciseId, preference),
      cloud: () =>
        request<BootstrapPayload>(`/api/exercise-preferences/${exerciseId}`, {
          method: 'PUT',
          body: JSON.stringify({ preference }),
        }),
      local: () => localStore.setExercisePreference(exerciseId, preference),
    }),

  saveRoutine: (name: string, description: string, exercises: SavedRoutineExercise[]) =>
    dispatch({
      supabase: () => supabaseStore.saveRoutine(name, description, exercises),
      cloud: () =>
        request<BootstrapPayload>('/api/routines', {
          method: 'POST',
          body: JSON.stringify({ name, description, exercises }),
        }),
      local: () => localStore.saveRoutine(name, description, exercises),
    }),

  deleteRoutine: (id: string) =>
    dispatch({
      supabase: () => supabaseStore.deleteRoutine(id),
      cloud: () => request<BootstrapPayload>(`/api/routines/${id}`, { method: 'DELETE' }),
      local: () => localStore.deleteRoutine(id),
    }),

  logBodyWeight: (weightLb: number, date?: string) =>
    dispatch({
      supabase: () => supabaseStore.logBodyWeight(weightLb, date),
      cloud: () =>
        request<BootstrapPayload>('/api/body-metrics', {
          method: 'POST',
          body: JSON.stringify({ weightLb, date }),
        }),
      local: () => localStore.logBodyWeight(weightLb, date),
    }),

  exportData: () =>
    dispatch({
      supabase: () => supabaseStore.exportData(),
      cloud: () => request<BootstrapPayload>('/api/export'),
      local: () => localStore.exportData(),
    }),

  importBackup: (payload: {
    gyms?: GymProfile[];
    workouts?: BootstrapPayload['workouts'];
    routines?: BootstrapPayload['routines'];
    publishedWorkouts?: PublishedWorkout[];
    bodyMetrics?: BootstrapPayload['bodyMetrics'];
  }) =>
    dispatch({
      supabase: () => supabaseStore.importBackup(payload),
      cloud: () =>
        request<BootstrapPayload>('/api/import', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      local: () => localStore.importBackup(payload),
    }),

  importSharedWorkoutsToLocal: (workouts: PublishedWorkout[]) =>
    localStore.importSharedWorkouts(workouts),

  createPublishedWorkout: (payload: {
    title: string;
    description: string;
    splitType: SplitType;
    difficulty: ExperienceLevel;
    durationMin: number;
    exercises: SavedRoutineExercise[];
    isPublished?: boolean;
  }) =>
    dispatch({
      supabase: () => supabaseStore.createPublishedWorkout(payload),
      cloud: () =>
        request<{ publishedWorkouts: PublishedWorkout[]; syncedAt: number }>('/api/admin/workouts', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      local: () => localStore.createPublishedWorkout(payload),
    }),

  updatePublishedWorkout: (id: string, patch: Partial<PublishedWorkout>) =>
    dispatch({
      supabase: () => supabaseStore.updatePublishedWorkout(id, patch),
      cloud: () =>
        request<{ publishedWorkouts: PublishedWorkout[]; syncedAt: number }>(
          `/api/admin/workouts/${id}`,
          {
            method: 'PUT',
            body: JSON.stringify(patch),
          }
        ),
      local: () => localStore.updatePublishedWorkout(id, patch),
    }),

  deletePublishedWorkout: (id: string) =>
    dispatch({
      supabase: () => supabaseStore.deletePublishedWorkout(id),
      cloud: () =>
        request<{ publishedWorkouts: PublishedWorkout[]; syncedAt: number }>(
          `/api/admin/workouts/${id}`,
          { method: 'DELETE' }
        ),
      local: () => localStore.deletePublishedWorkout(id),
    }),

  listUsers: () =>
    dispatch({
      supabase: () => supabaseStore.listUsers(),
      cloud: () => request<{ users: AdminUserSummary[]; syncedAt: number }>('/api/admin/users'),
      local: () => localStore.listUsers(),
    }),

  setUserRole: (userId: string, role: UserRole) =>
    dispatch({
      supabase: () => supabaseStore.setUserRole(userId, role),
      cloud: () =>
        request<{ users: AdminUserSummary[]; syncedAt: number }>(`/api/admin/users/${userId}/role`, {
          method: 'PUT',
          body: JSON.stringify({ role }),
        }),
      local: () => localStore.setUserRole(userId, role),
    }),
};
