import { describe, expect, it } from 'vitest';
import { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseStore } from '../supabaseStore';

interface Row {
  [key: string]: unknown;
}

/**
 * Lightweight in-memory mock of SupabaseClient supporting chained query builders
 * and auth methods so supabaseStore logic is thoroughly unit tested offline.
 */
function createMockSupabase(options: { requireEmailConfirm?: boolean } = {}) {
  const tables: Record<string, Row[]> = {
    profiles: [],
    gym_profiles: [],
    workout_sessions: [],
    saved_routines: [],
    published_workouts: [],
    muscle_overrides: [],
    exercise_preferences: [],
    body_metrics: [],
    active_workouts: [],
  };

  let signedInUser: { id: string; email: string; user_metadata: { name?: string } } | null = null;
  let idSeq = 1;

  function makeQuery(table: string) {
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: unknown = null;
    const filters: ((r: Row) => boolean)[] = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitN: number | null = null;
    let expectSingle: 'single' | 'maybeSingle' | null = null;
    let conflictCols: string[] = [];

    const execute = async () => {
      const list = tables[table];
      if (!list) return { data: null, error: { message: `Unknown table ${table}` } };

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) {
          const row: Row = { id: `uuid-${idSeq++}`, ...(item as Row) };
          if (table === 'profiles' && !row.created_at) row.created_at = new Date().toISOString();
          list.push(row);
        }
        return { data: items, error: null };
      }

      if (op === 'upsert') {
        const item = { ...(payload as Row) };
        const idx = list.findIndex((existing) =>
          conflictCols.length
            ? conflictCols.every((c) => existing[c] === item[c])
            : existing.id === item.id
        );
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...item };
        } else {
          if (!item.id && table !== 'muscle_overrides' && table !== 'exercise_preferences' && table !== 'active_workouts') {
            item.id = `uuid-${idSeq++}`;
          }
          if (table === 'profiles' && !item.created_at) item.created_at = new Date().toISOString();
          list.push(item);
        }
        return { data: item, error: null };
      }

      if (op === 'update') {
        for (const r of list) {
          if (filters.every((fn) => fn(r))) {
            Object.assign(r, payload as Row);
          }
        }
        return { data: null, error: null };
      }

      if (op === 'delete') {
        tables[table] = list.filter((r) => !filters.every((fn) => fn(r)));
        return { data: null, error: null };
      }

      // select
      let rows = list.filter((r) => filters.every((fn) => fn(r)));
      if (orderCol) {
        const col = orderCol;
        rows = [...rows].sort((a, b) => {
          const av = a[col] as number | string;
          const bv = b[col] as number | string;
          if (av === bv) return 0;
          return (av > bv ? 1 : -1) * (orderAsc ? 1 : -1);
        });
      }
      if (limitN !== null) rows = rows.slice(0, limitN);

      if (expectSingle === 'single') {
        if (!rows[0]) return { data: null, error: { message: 'Row not found' } };
        return { data: rows[0], error: null };
      }
      if (expectSingle === 'maybeSingle') {
        return { data: rows[0] || null, error: null };
      }
      return { data: rows, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        op = 'select';
        return builder;
      },
      insert(v: unknown) {
        op = 'insert';
        payload = v;
        return builder;
      },
      update(v: unknown) {
        op = 'update';
        payload = v;
        return builder;
      },
      upsert(v: unknown, opts?: { onConflict?: string }) {
        op = 'upsert';
        payload = v;
        conflictCols = opts?.onConflict ? opts.onConflict.split(',') : [];
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n: number) {
        limitN = n;
        return builder;
      },
      single() {
        expectSingle = 'single';
        return execute();
      },
      maybeSingle() {
        expectSingle = 'maybeSingle';
        return execute();
      },
      then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
        return execute().then(resolve, reject);
      },
    };

    return builder;
  }

  const client = {
    auth: {
      async getUser() {
        return { data: { user: signedInUser }, error: null };
      },
      async signUp({ email, options: signUpOpts }: { email: string; password: string; options?: { data?: { name?: string } } }) {
        const user = { id: 'user-sb-1', email, user_metadata: { name: signUpOpts?.data?.name || 'Athlete' } };
        if (options.requireEmailConfirm) {
          return { data: { user, session: null }, error: null };
        }
        signedInUser = user;
        return { data: { user, session: { access_token: 'tok' } }, error: null };
      },
      async signInWithPassword({ email }: { email: string; password: string }) {
        signedInUser = { id: 'user-sb-1', email, user_metadata: { name: 'Niamath' } };
        return { data: { user: signedInUser, session: { access_token: 'tok' } }, error: null };
      },
      async signOut() {
        signedInUser = null;
        return { error: null };
      },
    },
    from: (table: string) => makeQuery(table),
  };

  return { client: client as unknown as SupabaseClient, tables };
}

describe('Supabase Cloud Store', () => {
  it('auto-provisions profile and default gyms on signup and syncs workouts, recovery & routines', async () => {
    const { client } = createMockSupabase();
    const store = createSupabaseStore(() => client);

    const boot = await store.register('Niamath', 'niamath@fitcoach.app', 'password123');
    expect(boot.user.name).toBe('Niamath');
    expect(boot.user.email).toBe('niamath@fitcoach.app');
    expect(boot.gyms).toHaveLength(2);
    expect(boot.gyms[0].isActive).toBe(true);

    // Log a workout with 1 warmup + 2 working sets
    const afterLog = await store.logWorkout({
      gymProfileId: boot.gyms[0].id,
      title: 'Push Hypertrophy',
      splitType: 'push',
      startedAt: Date.now() - 2400_000,
      completedAt: Date.now(),
      durationSec: 2400,
      perceivedExertion: 8,
      notes: 'Strong bench',
      prs: [],
      trainedMuscles: ['chest', 'triceps'],
      exercises: [
        {
          instanceId: 'ex-1',
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          restSec: 120,
          sets: [
            { id: 'w', isWarmup: true, weight: 95, reps: 8, durationSec: 0, rpe: 5, completed: true },
            { id: 's1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
            { id: 's2', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8.5, completed: true },
          ],
        },
      ],
    });
    expect(afterLog.workouts).toHaveLength(1);
    expect(afterLog.workouts[0].totalVolume).toBe(2960);
    expect(afterLog.workouts[0].totalSets).toBe(2);

    // Muscle recovery override & reset
    const ov = await store.setMuscleRecovery('quads', 50);
    expect(ov.muscleOverrides.quads.recoveryPct).toBe(50);
    const cleared = await store.setMuscleRecovery('quads', 100, true);
    expect(cleared.muscleOverrides.quads).toBeUndefined();

    // Save routine & log body weight
    const withRoutine = await store.saveRoutine('Upper Power', 'Heavy barbell', [
      { exerciseId: 'barbell_bench_press', sets: 4, reps: 6 },
    ]);
    expect(withRoutine.routines).toHaveLength(1);

    const withBw = await store.logBodyWeight(174.2, '2026-12-02');
    expect(withBw.bodyMetrics).toHaveLength(1);
    expect(withBw.user.settings.bodyWeightLb).toBe(174.2);

    // Sign out blocks getMe
    await store.logout();
    await expect(store.getMe()).rejects.toThrow('Not signed in');
  });

  it('returns friendly email confirmation message when Supabase requires email verification', async () => {
    const { client } = createMockSupabase({ requireEmailConfirm: true });
    const store = createSupabaseStore(() => client);

    await expect(
      store.register('Alex', 'alex@example.com', 'password123')
    ).rejects.toThrow(/check your email/i);
  });

  it('enforces admin role for publishing shared workouts in Supabase store', async () => {
    const { client, tables } = createMockSupabase();
    const store = createSupabaseStore(() => client);

    await store.register('Athlete', 'athlete@fitcoach.app', 'StrongPass1!');

    // Regular user cannot publish workouts or list users
    await expect(
      store.createPublishedWorkout({
        title: 'Unauthorized Plan',
        description: '',
        splitType: 'push',
        difficulty: 'intermediate',
        durationMin: 45,
        exercises: [{ exerciseId: 'barbell_bench_press', sets: 3, reps: 8 }],
      })
    ).rejects.toThrow(/Admin access required/i);

    await expect(store.listUsers()).rejects.toThrow(/Admin access required/i);

    // Promote user in DB -> now admin can publish workouts
    tables.profiles[0].role = 'admin';

    const res = await store.createPublishedWorkout({
      title: 'Admin Full Body',
      description: 'Published for everyone',
      splitType: 'full_body',
      difficulty: 'beginner',
      durationMin: 40,
      exercises: [{ exerciseId: 'goblet_squat', sets: 3, reps: 12 }],
      isPublished: true,
    });

    expect(res.publishedWorkouts).toHaveLength(1);
    expect(res.publishedWorkouts[0].title).toBe('Admin Full Body');

    const usersRes = await store.listUsers();
    expect(usersRes.users).toHaveLength(1);
    expect(usersRes.users[0].role).toBe('admin');
  });
});
