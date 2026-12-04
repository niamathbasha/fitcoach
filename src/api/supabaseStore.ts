import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { EQUIPMENT_LIST, GYM_PRESETS } from '../data/equipment';
import {
  ActiveWorkout,
  AdminUserSummary,
  BootstrapPayload,
  EquipmentId,
  ExercisePreference,
  ExperienceLevel,
  FitnessGoal,
  GymProfile,
  PersonalRecordEvent,
  PublishedWorkout,
  SavedRoutineExercise,
  SplitType,
  UserRole,
  UserSettings,
} from '../types';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured');
  }
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}

const DEFAULT_SETTINGS: UserSettings = {
  unit: 'lb',
  theme: 'dark',
  defaultRestSec: 90,
  soundEnabled: true,
  bodyWeightLb: 175,
  weeklyGoal: 4,
};

interface GymRow {
  id: string;
  name: string;
  is_active: boolean;
  equipment: EquipmentId[];
  split_preference: SplitType;
  goal: FitnessGoal;
  experience: ExperienceLevel;
  duration_min: number;
  warmup_enabled: boolean;
  supersets_enabled: boolean;
  cardio_enabled: boolean;
  created_at: number;
  updated_at: number;
}

function mapGymRow(row: GymRow): GymProfile {
  return {
    id: row.id,
    name: row.name,
    isActive: Boolean(row.is_active),
    equipment: Array.isArray(row.equipment) ? row.equipment : [],
    splitPreference: row.split_preference || 'fresh_muscles',
    goal: row.goal || 'hypertrophy',
    experience: row.experience || 'intermediate',
    durationMin: Number(row.duration_min) || 45,
    warmupEnabled: Boolean(row.warmup_enabled),
    supersetsEnabled: Boolean(row.supersets_enabled),
    cardioEnabled: Boolean(row.cardio_enabled),
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

async function requireUser(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('Not signed in');
  }
  return data.user;
}

async function ensureProfileAndDefaultGyms(
  client: SupabaseClient,
  userId: string,
  email: string,
  fallbackName: string
) {
  // Ensure profile row exists
  const { data: existingProfile } = await client
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle();

  if (!existingProfile) {
    await client.from('profiles').upsert({
      id: userId,
      email,
      name: fallbackName || 'Athlete',
      settings: DEFAULT_SETTINGS,
    });
  }

  // Ensure at least one gym profile exists
  const { data: existingGyms } = await client
    .from('gym_profiles')
    .select('id')
    .eq('user_id', userId)
    .limit(1);

  if (!existingGyms || existingGyms.length === 0) {
    const now = Date.now();
    await client.from('gym_profiles').insert([
      {
        user_id: userId,
        name: 'Commercial Gym',
        is_active: true,
        equipment: EQUIPMENT_LIST.map((e) => e.id),
        split_preference: 'fresh_muscles',
        goal: 'hypertrophy',
        experience: 'intermediate',
        duration_min: 45,
        warmup_enabled: true,
        supersets_enabled: true,
        cardio_enabled: false,
        created_at: now,
        updated_at: now,
      },
      {
        user_id: userId,
        name: 'Home Dumbbell Gym',
        is_active: false,
        equipment: [...GYM_PRESETS[1].equipment],
        split_preference: 'upper',
        goal: 'hypertrophy',
        experience: 'intermediate',
        duration_min: 35,
        warmup_enabled: false,
        supersets_enabled: true,
        cardio_enabled: false,
        created_at: now + 1,
        updated_at: now + 1,
      },
    ]);
  }
}

interface PublishedWorkoutRow {
  id: string;
  title: string;
  description: string;
  split_type: SplitType;
  difficulty: ExperienceLevel;
  duration_min: number;
  exercises: SavedRoutineExercise[];
  is_published: boolean;
  created_by: string | null;
  created_by_name: string;
  created_at: number;
  updated_at: number;
}

function mapPublishedWorkoutRow(row: PublishedWorkoutRow): PublishedWorkout {
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    splitType: row.split_type || 'full_body',
    difficulty: row.difficulty || 'intermediate',
    durationMin: Number(row.duration_min) || 45,
    exercises: Array.isArray(row.exercises) ? row.exercises : [],
    isPublished: Boolean(row.is_published),
    createdBy: row.created_by || null,
    createdByName: row.created_by_name || 'Coach',
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

async function fetchBootstrap(client: SupabaseClient): Promise<BootstrapPayload> {
  const authUser = await requireUser(client);
  const metaName =
    typeof authUser.user_metadata?.name === 'string' && authUser.user_metadata.name.trim()
      ? authUser.user_metadata.name.trim()
      : 'Athlete';

  await ensureProfileAndDefaultGyms(client, authUser.id, authUser.email || '', metaName);

  const [
    profileRes,
    gymsRes,
    workoutsRes,
    routinesRes,
    publishedRes,
    overridesRes,
    prefsRes,
    metricsRes,
    activeRes,
  ] = await Promise.all([
    client.from('profiles').select('*').eq('id', authUser.id).single(),
    client.from('gym_profiles').select('*').eq('user_id', authUser.id).order('created_at', { ascending: true }),
    client
      .from('workout_sessions')
      .select('*')
      .eq('user_id', authUser.id)
      .order('completed_at', { ascending: false })
      .limit(200),
    client.from('saved_routines').select('*').eq('user_id', authUser.id).order('created_at', { ascending: false }),
    client.from('published_workouts').select('*').order('created_at', { ascending: false }),
    client.from('muscle_overrides').select('*').eq('user_id', authUser.id),
    client.from('exercise_preferences').select('*').eq('user_id', authUser.id),
    client.from('body_metrics').select('*').eq('user_id', authUser.id).order('recorded_date', { ascending: true }),
    client.from('active_workouts').select('*').eq('user_id', authUser.id).maybeSingle(),
  ]);

  if (profileRes.error) throw new Error(profileRes.error.message);

  const role: UserRole = profileRes.data.role === 'admin' ? 'admin' : 'user';
  const allPublished = (publishedRes.data || []).map((r) =>
    mapPublishedWorkoutRow(r as PublishedWorkoutRow)
  );
  const publishedWorkouts =
    role === 'admin' ? allPublished : allPublished.filter((w) => w.isPublished);

  const muscleOverrides: BootstrapPayload['muscleOverrides'] = {};
  for (const row of overridesRes.data || []) {
    muscleOverrides[row.muscle_id] = {
      recoveryPct: Number(row.recovery_pct),
      updatedAt: Number(row.updated_at),
    };
  }

  const exercisePreferences: BootstrapPayload['exercisePreferences'] = {};
  for (const row of prefsRes.data || []) {
    exercisePreferences[row.exercise_id] = row.preference as ExercisePreference;
  }

  return {
    user: {
      id: authUser.id,
      email: profileRes.data.email || authUser.email || '',
      name: profileRes.data.name || metaName,
      role,
      settings: { ...DEFAULT_SETTINGS, ...(profileRes.data.settings || {}) },
      createdAt: profileRes.data.created_at ? new Date(profileRes.data.created_at).getTime() : Date.now(),
    },
    gyms: (gymsRes.data || []).map((r) => mapGymRow(r as GymRow)),
    workouts: (workoutsRes.data || []).map((w) => ({
      id: w.id,
      gymProfileId: w.gym_profile_id || null,
      title: w.title,
      splitType: w.split_type,
      startedAt: Number(w.started_at),
      completedAt: Number(w.completed_at),
      durationSec: Number(w.duration_sec) || 0,
      totalVolume: Number(w.total_volume) || 0,
      totalSets: Number(w.total_sets) || 0,
      totalReps: Number(w.total_reps) || 0,
      perceivedExertion: Number(w.perceived_exertion) || 7,
      notes: w.notes || '',
      exercises: Array.isArray(w.exercises) ? w.exercises : [],
      prs: Array.isArray(w.prs) ? w.prs : [],
    })),
    routines: (routinesRes.data || []).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      exercises: Array.isArray(r.exercises) ? r.exercises : [],
      createdAt: Number(r.created_at) || Date.now(),
    })),
    publishedWorkouts,
    muscleOverrides,
    exercisePreferences,
    bodyMetrics: (metricsRes.data || []).map((m) => ({
      id: m.id,
      date: m.recorded_date,
      weightLb: Number(m.weight_lb),
    })),
    activeWorkout: activeRes.data?.workout || null,
    syncedAt: Date.now(),
  };
}

export function createSupabaseStore(clientProvider: () => SupabaseClient = getSupabaseClient) {
  return {
    getMe: async (): Promise<BootstrapPayload> => {
      const client = clientProvider();
      return fetchBootstrap(client);
    },

    register: async (name: string, email: string, password: string): Promise<BootstrapPayload> => {
      if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        throw new Error('Password must be at least 8 characters and include a letter and a number.');
      }
      const client = clientProvider();
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = name.trim().slice(0, 80) || 'Athlete';

      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { name: cleanName },
        },
      });

      if (error) throw new Error(error.message);
      if (!data.session) {
        throw new Error(
          'Account created! Please check your email to confirm your address, then sign in.'
        );
      }

      return fetchBootstrap(client);
    },

    resetPassword: async (email: string): Promise<{ ok: boolean }> => {
      const client = clientProvider();
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        throw new Error('Please enter a valid email address first.');
      }
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
      if (error) throw new Error(error.message);
      return { ok: true };
    },

    login: async (email: string, password: string): Promise<BootstrapPayload> => {
      const client = clientProvider();
      const { error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw new Error(error.message);
      return fetchBootstrap(client);
    },

    logout: async (): Promise<{ ok: boolean }> => {
      const client = clientProvider();
      await client.auth.signOut();
      return { ok: true };
    },

    updateProfile: async (payload: { name?: string; settings?: Partial<UserSettings> }) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { data: current, error: fetchErr } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();
      if (fetchErr) throw new Error(fetchErr.message);

      const nextName =
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim()
          : current.name;
      const mergedSettings = {
        ...DEFAULT_SETTINGS,
        ...(current.settings || {}),
        ...(payload.settings || {}),
      };

      const { error } = await client
        .from('profiles')
        .update({ name: nextName, settings: mergedSettings })
        .eq('id', user.id);
      if (error) throw new Error(error.message);

      return {
        user: {
          id: user.id,
          email: current.email || user.email || '',
          name: nextName,
          role: (current.role === 'admin' ? 'admin' : 'user') as UserRole,
          settings: mergedSettings,
          createdAt: current.created_at ? new Date(current.created_at).getTime() : Date.now(),
        },
        syncedAt: Date.now(),
      };
    },

    createGym: async (gym: Partial<GymProfile>) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const now = Date.now();
      const makeActive = gym.isActive !== false;

      if (makeActive) {
        await client.from('gym_profiles').update({ is_active: false }).eq('user_id', user.id);
      }

      const { error } = await client.from('gym_profiles').insert({
        user_id: user.id,
        name: (gym.name || 'My Gym').trim(),
        is_active: makeActive,
        equipment: gym.equipment || [],
        split_preference: gym.splitPreference || 'fresh_muscles',
        goal: gym.goal || 'hypertrophy',
        experience: gym.experience || 'intermediate',
        duration_min: gym.durationMin || 45,
        warmup_enabled: gym.warmupEnabled !== false,
        supersets_enabled: gym.supersetsEnabled !== false,
        cardio_enabled: Boolean(gym.cardioEnabled),
        created_at: now,
        updated_at: now,
      });
      if (error) throw new Error(error.message);

      const { data: gyms, error: listErr } = await client
        .from('gym_profiles')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      if (listErr) throw new Error(listErr.message);

      return { gyms: (gyms || []).map((r) => mapGymRow(r as GymRow)), syncedAt: now };
    },

    updateGym: async (id: string, patch: Partial<GymProfile>) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const now = Date.now();

      const updateRow: Record<string, unknown> = { updated_at: now };
      if (patch.name !== undefined) updateRow.name = patch.name.trim();
      if (patch.equipment !== undefined) updateRow.equipment = patch.equipment;
      if (patch.splitPreference !== undefined) updateRow.split_preference = patch.splitPreference;
      if (patch.goal !== undefined) updateRow.goal = patch.goal;
      if (patch.experience !== undefined) updateRow.experience = patch.experience;
      if (patch.durationMin !== undefined) updateRow.duration_min = patch.durationMin;
      if (patch.warmupEnabled !== undefined) updateRow.warmup_enabled = patch.warmupEnabled;
      if (patch.supersetsEnabled !== undefined) updateRow.supersets_enabled = patch.supersetsEnabled;
      if (patch.cardioEnabled !== undefined) updateRow.cardio_enabled = patch.cardioEnabled;

      const { error } = await client
        .from('gym_profiles')
        .update(updateRow)
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);

      const { data: gyms, error: listErr } = await client
        .from('gym_profiles')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      if (listErr) throw new Error(listErr.message);

      return { gyms: (gyms || []).map((r) => mapGymRow(r as GymRow)), syncedAt: now };
    },

    activateGym: async (id: string) => {
      const client = clientProvider();
      const user = await requireUser(client);

      await client.from('gym_profiles').update({ is_active: false }).eq('user_id', user.id);
      const { error } = await client
        .from('gym_profiles')
        .update({ is_active: true })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);

      const { data: gyms, error: listErr } = await client
        .from('gym_profiles')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      if (listErr) throw new Error(listErr.message);

      return { gyms: (gyms || []).map((r) => mapGymRow(r as GymRow)), syncedAt: Date.now() };
    },

    deleteGym: async (id: string) => {
      const client = clientProvider();
      const user = await requireUser(client);

      const { data: existing } = await client
        .from('gym_profiles')
        .select('id, is_active')
        .eq('user_id', user.id);
      if (!existing || existing.length <= 1) {
        throw new Error('You must keep at least one gym profile.');
      }

      const { error } = await client
        .from('gym_profiles')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);

      const { data: remaining } = await client
        .from('gym_profiles')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });

      const rows = (remaining || []) as GymRow[];
      if (rows.length > 0 && !rows.some((g) => g.is_active)) {
        await client.from('gym_profiles').update({ is_active: true }).eq('id', rows[0].id);
        rows[0].is_active = true;
      }

      return { gyms: rows.map(mapGymRow), syncedAt: Date.now() };
    },

    saveActiveWorkout: async (workout: ActiveWorkout | null) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const now = Date.now();
      const { error } = await client.from('active_workouts').upsert(
        {
          user_id: user.id,
          workout,
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
      if (error) throw new Error(error.message);
      return { ok: true, syncedAt: now };
    },

    logWorkout: async (payload: {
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
    }): Promise<BootstrapPayload> => {
      const client = clientProvider();
      const user = await requireUser(client);

      let totalVolume = 0;
      let totalSets = 0;
      let totalReps = 0;

      const completedExercises = payload.exercises
        .map((ex) => {
          const doneSets = ex.sets.filter((s) => s.completed);
          for (const s of doneSets) {
            if (!s.isWarmup) {
              totalVolume += (s.weight || 0) * (s.reps || 0);
              totalSets += 1;
              totalReps += s.reps || 0;
            }
          }
          return {
            exerciseId: ex.exerciseId,
            name: ex.name,
            supersetGroup: ex.supersetGroup || null,
            sets: doneSets,
          };
        })
        .filter((ex) => ex.sets.length > 0);

      const { error } = await client.from('workout_sessions').insert({
        user_id: user.id,
        gym_profile_id: payload.gymProfileId || null,
        title: payload.title,
        split_type: payload.splitType,
        started_at: payload.startedAt,
        completed_at: payload.completedAt,
        duration_sec: Math.max(60, payload.durationSec || 1800),
        total_volume: Math.round(totalVolume),
        total_sets: totalSets,
        total_reps: totalReps,
        perceived_exertion: payload.perceivedExertion || 7,
        notes: payload.notes || '',
        exercises: completedExercises,
        prs: payload.prs || [],
      });
      if (error) throw new Error(error.message);

      // Clear active workout and muscle overrides for trained muscles
      await client.from('active_workouts').delete().eq('user_id', user.id);
      if (payload.trainedMuscles && payload.trainedMuscles.length > 0) {
        await client
          .from('muscle_overrides')
          .delete()
          .eq('user_id', user.id)
          .in('muscle_id', payload.trainedMuscles);
      }

      return fetchBootstrap(client);
    },

    deleteWorkout: async (id: string): Promise<BootstrapPayload> => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { error } = await client
        .from('workout_sessions')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return fetchBootstrap(client);
    },

    setMuscleRecovery: async (muscleId: string, recoveryPct: number, reset = false) => {
      const client = clientProvider();
      const user = await requireUser(client);

      if (reset) {
        await client
          .from('muscle_overrides')
          .delete()
          .eq('user_id', user.id)
          .eq('muscle_id', muscleId);
      } else {
        const { error } = await client.from('muscle_overrides').upsert(
          {
            user_id: user.id,
            muscle_id: muscleId,
            recovery_pct: Math.max(0, Math.min(100, recoveryPct)),
            updated_at: Date.now(),
          },
          { onConflict: 'user_id,muscle_id' }
        );
        if (error) throw new Error(error.message);
      }
      return fetchBootstrap(client);
    },

    setExercisePreference: async (exerciseId: string, preference: ExercisePreference) => {
      const client = clientProvider();
      const user = await requireUser(client);

      if (preference === 'normal') {
        await client
          .from('exercise_preferences')
          .delete()
          .eq('user_id', user.id)
          .eq('exercise_id', exerciseId);
      } else {
        const { error } = await client.from('exercise_preferences').upsert(
          {
            user_id: user.id,
            exercise_id: exerciseId,
            preference,
            updated_at: Date.now(),
          },
          { onConflict: 'user_id,exercise_id' }
        );
        if (error) throw new Error(error.message);
      }
      return fetchBootstrap(client);
    },

    saveRoutine: async (name: string, description: string, exercises: SavedRoutineExercise[]) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { error } = await client.from('saved_routines').insert({
        user_id: user.id,
        name: name.trim(),
        description: description.trim(),
        exercises,
        created_at: Date.now(),
      });
      if (error) throw new Error(error.message);
      return fetchBootstrap(client);
    },

    deleteRoutine: async (id: string) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { error } = await client
        .from('saved_routines')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return fetchBootstrap(client);
    },

    logBodyWeight: async (weightLb: number, date?: string) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const recordedDate = (date || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const rounded = Math.round(weightLb * 10) / 10;

      const { error } = await client.from('body_metrics').upsert(
        {
          user_id: user.id,
          recorded_date: recordedDate,
          weight_lb: rounded,
          created_at: Date.now(),
        },
        { onConflict: 'user_id,recorded_date' }
      );
      if (error) throw new Error(error.message);

      // Keep latest bodyWeightLb in profile settings
      const { data: current } = await client
        .from('profiles')
        .select('settings')
        .eq('id', user.id)
        .single();
      const merged = { ...DEFAULT_SETTINGS, ...(current?.settings || {}), bodyWeightLb: rounded };
      await client.from('profiles').update({ settings: merged }).eq('id', user.id);

      return fetchBootstrap(client);
    },

    exportData: async () => {
      const client = clientProvider();
      return fetchBootstrap(client);
    },

    createPublishedWorkout: async (payload: {
      title: string;
      description: string;
      splitType: SplitType;
      difficulty: ExperienceLevel;
      durationMin: number;
      exercises: SavedRoutineExercise[];
      isPublished?: boolean;
    }) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { data: prof } = await client
        .from('profiles')
        .select('name, role')
        .eq('id', user.id)
        .single();
      if (!prof || prof.role !== 'admin') {
        throw new Error('Admin access required.');
      }

      const now = Date.now();
      const { error } = await client.from('published_workouts').insert({
        title: payload.title.trim().slice(0, 100),
        description: (payload.description || '').trim().slice(0, 300),
        split_type: payload.splitType || 'full_body',
        difficulty: payload.difficulty || 'intermediate',
        duration_min: Math.max(10, Math.min(240, payload.durationMin || 45)),
        exercises: payload.exercises || [],
        is_published: payload.isPublished !== false,
        created_by: user.id,
        created_by_name: prof.name || 'Coach',
        created_at: now,
        updated_at: now,
      });
      if (error) throw new Error(error.message);

      const { data: rows, error: listErr } = await client
        .from('published_workouts')
        .select('*')
        .order('created_at', { ascending: false });
      if (listErr) throw new Error(listErr.message);

      return {
        publishedWorkouts: (rows || []).map((r) => mapPublishedWorkoutRow(r as PublishedWorkoutRow)),
        syncedAt: now,
      };
    },

    updatePublishedWorkout: async (id: string, patch: Partial<PublishedWorkout>) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { data: prof } = await client
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      if (!prof || prof.role !== 'admin') {
        throw new Error('Admin access required.');
      }

      const now = Date.now();
      const updateRow: Record<string, unknown> = { updated_at: now };
      if (patch.title !== undefined) updateRow.title = patch.title.trim().slice(0, 100);
      if (patch.description !== undefined)
        updateRow.description = patch.description.trim().slice(0, 300);
      if (patch.splitType !== undefined) updateRow.split_type = patch.splitType;
      if (patch.difficulty !== undefined) updateRow.difficulty = patch.difficulty;
      if (patch.durationMin !== undefined) updateRow.duration_min = patch.durationMin;
      if (patch.exercises !== undefined) updateRow.exercises = patch.exercises;
      if (patch.isPublished !== undefined) updateRow.is_published = patch.isPublished;

      const { error } = await client.from('published_workouts').update(updateRow).eq('id', id);
      if (error) throw new Error(error.message);

      const { data: rows, error: listErr } = await client
        .from('published_workouts')
        .select('*')
        .order('created_at', { ascending: false });
      if (listErr) throw new Error(listErr.message);

      return {
        publishedWorkouts: (rows || []).map((r) => mapPublishedWorkoutRow(r as PublishedWorkoutRow)),
        syncedAt: now,
      };
    },

    deletePublishedWorkout: async (id: string) => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { data: prof } = await client
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      if (!prof || prof.role !== 'admin') {
        throw new Error('Admin access required.');
      }

      const { error } = await client.from('published_workouts').delete().eq('id', id);
      if (error) throw new Error(error.message);

      const { data: rows } = await client
        .from('published_workouts')
        .select('*')
        .order('created_at', { ascending: false });

      return {
        publishedWorkouts: (rows || []).map((r) => mapPublishedWorkoutRow(r as PublishedWorkoutRow)),
        syncedAt: Date.now(),
      };
    },

    listUsers: async (): Promise<{ users: AdminUserSummary[]; syncedAt: number }> => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { data: prof } = await client
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      if (!prof || prof.role !== 'admin') {
        throw new Error('Admin access required.');
      }

      const { data: profiles, error } = await client
        .from('profiles')
        .select('id, email, name, role, created_at')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);

      return {
        users: (profiles || []).map((p) => ({
          id: p.id,
          email: p.email || '',
          name: p.name || 'Athlete',
          role: (p.role === 'admin' ? 'admin' : 'user') as UserRole,
          workoutCount: 0,
          createdAt: p.created_at ? new Date(p.created_at).getTime() : Date.now(),
        })),
        syncedAt: Date.now(),
      };
    },

    setUserRole: async (
      userId: string,
      role: UserRole
    ): Promise<{ users: AdminUserSummary[]; syncedAt: number }> => {
      const client = clientProvider();
      const user = await requireUser(client);
      const { data: prof } = await client
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      if (!prof || prof.role !== 'admin') {
        throw new Error('Admin access required.');
      }

      const { error } = await client.from('profiles').update({ role }).eq('id', userId);
      if (error) throw new Error(error.message);

      const { data: profiles } = await client
        .from('profiles')
        .select('id, email, name, role, created_at')
        .order('created_at', { ascending: false });

      return {
        users: (profiles || []).map((p) => ({
          id: p.id,
          email: p.email || '',
          name: p.name || 'Athlete',
          role: (p.role === 'admin' ? 'admin' : 'user') as UserRole,
          workoutCount: 0,
          createdAt: p.created_at ? new Date(p.created_at).getTime() : Date.now(),
        })),
        syncedAt: Date.now(),
      };
    },

    importBackup: async (payload: {
      workouts?: BootstrapPayload['workouts'];
      routines?: BootstrapPayload['routines'];
      bodyMetrics?: BootstrapPayload['bodyMetrics'];
    }): Promise<BootstrapPayload> => {
      const client = clientProvider();
      const user = await requireUser(client);

      if (Array.isArray(payload.workouts) && payload.workouts.length > 0) {
        const { data: existing } = await client
          .from('workout_sessions')
          .select('completed_at')
          .eq('user_id', user.id);
        const existingTs = new Set((existing || []).map((r) => Number(r.completed_at)));
        const toInsert = payload.workouts
          .filter((w) => w && !existingTs.has(w.completedAt))
          .slice(0, 100)
          .map((w) => ({
            user_id: user.id,
            title: String(w.title || 'Imported Workout').slice(0, 120),
            split_type: String(w.splitType || 'custom').slice(0, 40),
            started_at: Number(w.startedAt) || Number(w.completedAt) - 1800_000,
            completed_at: Number(w.completedAt) || Date.now(),
            duration_sec: Math.max(60, Math.min(86400, Number(w.durationSec) || 1800)),
            total_volume: Math.max(0, Number(w.totalVolume) || 0),
            total_sets: Math.max(0, Number(w.totalSets) || 0),
            total_reps: Math.max(0, Number(w.totalReps) || 0),
            perceived_exertion: Math.max(1, Math.min(10, Number(w.perceivedExertion) || 7)),
            notes: String(w.notes || '').slice(0, 2000),
            exercises: Array.isArray(w.exercises) ? w.exercises : [],
            prs: Array.isArray(w.prs) ? w.prs : [],
          }));
        if (toInsert.length > 0) {
          await client.from('workout_sessions').insert(toInsert);
        }
      }

      if (Array.isArray(payload.routines) && payload.routines.length > 0) {
        const { data: existingRt } = await client
          .from('saved_routines')
          .select('name')
          .eq('user_id', user.id);
        const existingNames = new Set((existingRt || []).map((r) => String(r.name).toLowerCase()));
        const toInsert = payload.routines
          .filter((r) => r && r.name && !existingNames.has(r.name.toLowerCase()))
          .slice(0, 50)
          .map((r) => ({
            user_id: user.id,
            name: r.name.trim().slice(0, 80),
            description: (r.description || '').trim().slice(0, 240),
            exercises: Array.isArray(r.exercises) ? r.exercises : [],
            created_at: Number(r.createdAt) || Date.now(),
          }));
        if (toInsert.length > 0) {
          await client.from('saved_routines').insert(toInsert);
        }
      }

      if (Array.isArray(payload.bodyMetrics) && payload.bodyMetrics.length > 0) {
        const rows = payload.bodyMetrics
          .filter((m) => m && /^\d{4}-\d{2}-\d{2}$/.test(m.date) && m.weightLb >= 40 && m.weightLb <= 900)
          .slice(0, 200)
          .map((m) => ({
            user_id: user.id,
            recorded_date: m.date,
            weight_lb: Math.round(m.weightLb * 10) / 10,
            created_at: Date.now(),
          }));
        if (rows.length > 0) {
          await client.from('body_metrics').upsert(rows, { onConflict: 'user_id,recorded_date' });
        }
      }

      return fetchBootstrap(client);
    },
  };
}

export const supabaseStore = createSupabaseStore();
