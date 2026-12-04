import {
  BodyMetric,
  GymProfile,
  PublishedWorkout,
  SavedRoutine,
  WorkoutSession,
} from '../types';

export interface TransferBackupPayload {
  version: 2;
  exportedAt: number;
  gyms?: GymProfile[];
  workouts?: WorkoutSession[];
  routines?: SavedRoutine[];
  publishedWorkouts?: PublishedWorkout[];
  bodyMetrics?: BodyMetric[];
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Utf8(b64: string): string {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes user workout data into a portable transfer code (safe for SMS/AirDrop/clipboard).
 */
export function encodeTransferCode(data: {
  gyms?: GymProfile[];
  workouts?: WorkoutSession[];
  routines?: SavedRoutine[];
  publishedWorkouts?: PublishedWorkout[];
  bodyMetrics?: BodyMetric[];
}): string {
  const payload: TransferBackupPayload = {
    version: 2,
    exportedAt: Date.now(),
    gyms: data.gyms || [],
    workouts: data.workouts || [],
    routines: data.routines || [],
    publishedWorkouts: data.publishedWorkouts || [],
    bodyMetrics: data.bodyMetrics || [],
  };
  return 'FC2:' + toBase64Utf8(JSON.stringify(payload));
}

/**
 * Parses either a raw JSON backup export or a compact FC2:... transfer code.
 */
export function parseTransferBackup(raw: string): TransferBackupPayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Please paste a FitCoach backup JSON or transfer code.');
  }

  let parsed: unknown;
  try {
    if (trimmed.startsWith('FC2:')) {
      parsed = JSON.parse(fromBase64Utf8(trimmed.slice(4)));
    } else {
      parsed = JSON.parse(trimmed);
    }
  } catch {
    throw new Error('Invalid FitCoach backup format. Please check the file or code.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup payload is empty or corrupted.');
  }

  const obj = parsed as Record<string, unknown>;
  const hasKnownArray =
    Array.isArray(obj.workouts) ||
    Array.isArray(obj.gyms) ||
    Array.isArray(obj.routines) ||
    Array.isArray(obj.publishedWorkouts) ||
    Array.isArray(obj.bodyMetrics);

  if (!hasKnownArray) {
    throw new Error('This file does not contain FitCoach workout data.');
  }

  return {
    version: 2,
    exportedAt: Number(obj.exportedAt) || Date.now(),
    gyms: Array.isArray(obj.gyms) ? (obj.gyms as GymProfile[]).slice(0, 20) : undefined,
    workouts: Array.isArray(obj.workouts) ? (obj.workouts as WorkoutSession[]).slice(0, 500) : undefined,
    routines: Array.isArray(obj.routines) ? (obj.routines as SavedRoutine[]).slice(0, 100) : undefined,
    publishedWorkouts: Array.isArray(obj.publishedWorkouts)
      ? (obj.publishedWorkouts as PublishedWorkout[]).slice(0, 100)
      : undefined,
    bodyMetrics: Array.isArray(obj.bodyMetrics)
      ? (obj.bodyMetrics as BodyMetric[]).slice(0, 500)
      : undefined,
  };
}

/**
 * Builds a direct mobile sync URL (#import-workout=...) for one or more Coach Workouts.
 */
export function buildMobileWorkoutShareUrl(
  workouts: PublishedWorkout[],
  baseUrl: string = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname}`
    : 'https://niamathbasha.github.io/fitcoach/'
): string {
  const compact = workouts
    .filter((w) => w.isPublished)
    .slice(0, 15)
    .map((w) => ({
      id: w.id,
      title: w.title,
      description: w.description,
      splitType: w.splitType,
      difficulty: w.difficulty,
      durationMin: w.durationMin,
      exercises: w.exercises,
      isPublished: true,
      createdBy: w.createdBy,
      createdByName: w.createdByName,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    }));
  const encoded = toBase64Utf8(JSON.stringify(compact));
  return `${baseUrl.split('#')[0]}#import-workout=${encoded}`;
}

/**
 * Extracts shared Coach Workouts from URL hash (#import-workout=...).
 */
export function parseSharedWorkoutsFromHash(hash: string): PublishedWorkout[] | null {
  if (!hash || !hash.includes('import-workout=')) return null;
  const match = hash.match(/import-workout=([A-Za-z0-9_-]+)/);
  if (!match || !match[1]) return null;
  try {
    const raw = JSON.parse(fromBase64Utf8(match[1]));
    if (!Array.isArray(raw)) return null;
    const valid = raw
      .filter(
        (w) =>
          w &&
          typeof w.title === 'string' &&
          w.title.trim().length > 0 &&
          Array.isArray(w.exercises) &&
          w.exercises.length > 0
      )
      .slice(0, 20)
      .map((w) => ({
        id: String(w.id || `shared-${Date.now()}`),
        title: String(w.title).trim().slice(0, 100),
        description: String(w.description || '').trim().slice(0, 300),
        splitType: w.splitType || 'full_body',
        difficulty: w.difficulty || 'intermediate',
        durationMin: Math.max(10, Math.min(240, Number(w.durationMin) || 45)),
        exercises: w.exercises.slice(0, 30),
        isPublished: true,
        createdBy: w.createdBy ? String(w.createdBy) : null,
        createdByName: String(w.createdByName || 'Coach').slice(0, 80),
        createdAt: Number(w.createdAt) || Date.now(),
        updatedAt: Number(w.updatedAt) || Date.now(),
      })) as PublishedWorkout[];
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}
