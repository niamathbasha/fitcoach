import { beforeEach, describe, expect, it } from 'vitest';
import { localStore } from '../localStore';

const memory = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k: string, v: string) => {
    memory.set(k, v);
  },
  removeItem: (k: string) => {
    memory.delete(k);
  },
  clear: () => memory.clear(),
};

Object.defineProperty(globalThis, 'localStorage', {
  value: mockStorage,
  configurable: true,
});

describe('Static / GitHub Pages Local Store', () => {
  beforeEach(() => {
    memory.clear();
  });

  it('provisions Demo Account with 7 workouts, 2 gyms, 2 routines, and 7 body metrics', async () => {
    const data = await localStore.loginDemo();
    expect(data.user.email).toBe('demo@fitcoach.app');
    expect(data.gyms).toHaveLength(2);
    expect(data.workouts).toHaveLength(7);
    expect(data.routines).toHaveLength(2);
    expect(data.bodyMetrics).toHaveLength(7);

    const me = await localStore.getMe();
    expect(me.user.id).toBe(data.user.id);
  });

  it('supports registration, logging a workout, muscle override, and routines', async () => {
    const reg = await localStore.register('Niamath', 'pages@test.com', 'password123');
    expect(reg.user.name).toBe('Niamath');
    expect(reg.gyms).toHaveLength(2);

    const logged = await localStore.logWorkout({
      gymProfileId: reg.gyms[0].id,
      title: 'Push Session',
      splitType: 'push',
      startedAt: Date.now() - 1800_000,
      completedAt: Date.now(),
      durationSec: 1800,
      perceivedExertion: 8,
      notes: 'Solid',
      prs: [],
      trainedMuscles: ['chest'],
      exercises: [
        {
          instanceId: 'ex-1',
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Bench Press',
          restSec: 120,
          sets: [
            { id: '1', isWarmup: false, weight: 185, reps: 8, durationSec: 0, rpe: 8, completed: true },
          ],
        },
      ],
    });
    expect(logged.workouts).toHaveLength(1);
    expect(logged.workouts[0].totalVolume).toBe(1480);

    const ov = await localStore.setMuscleRecovery('quads', 55);
    expect(ov.muscleOverrides.quads.recoveryPct).toBe(55);

    const rt = await localStore.saveRoutine('Quick Push', '30m', [
      { exerciseId: 'barbell_bench_press', sets: 3, reps: 8 },
    ]);
    expect(rt.routines).toHaveLength(1);

    await localStore.logout();
    await expect(localStore.getMe()).rejects.toThrow('Not signed in');
  });

  it('hashes passwords with PBKDF2 (never stores plaintext in localStorage) and rejects weak passwords', async () => {
    await expect(localStore.register('Weak', 'weak@test.com', 'onlyletters')).rejects.toThrow(
      /letter and one number/i
    );
    await expect(localStore.register('Short', 'short@test.com', 'abc12')).rejects.toThrow(
      /at least 8/i
    );

    const secret = 'UltraSecret99!';
    await localStore.register('Secure User', 'secure@test.com', secret);

    const rawStored = memory.get('fitcoach_static_db_v2') || '';
    expect(rawStored).not.toContain(secret);
    expect(rawStored).toContain('pbkdf2:');

    await localStore.logout();
    await expect(localStore.login('secure@test.com', 'WrongPass1!')).rejects.toThrow(
      /Invalid email or password/i
    );
    const loggedIn = await localStore.login('secure@test.com', secret);
    expect(loggedIn.user.email).toBe('secure@test.com');
  });

  it('keeps demo as standard user and grants admin workout publishing exclusively to niamathbasha@gmail.com', async () => {
    // Demo account must NOT be admin
    const demoBoot = await localStore.loginDemo();
    expect(demoBoot.user.role).toBe('user');
    await expect(
      localStore.createPublishedWorkout({
        title: 'Demo Attempt',
        description: '',
        splitType: 'push',
        difficulty: 'beginner',
        durationMin: 30,
        exercises: [{ exerciseId: 'push_up', sets: 3, reps: 15 }],
      })
    ).rejects.toThrow(/Admin access required/i);

    await localStore.logout();

    // Owner admin registers -> gets admin role and publishes 1 live + 1 draft
    const adminBoot = await localStore.register('Niamath', 'niamathbasha@gmail.com', 'OwnerPass123!');
    expect(adminBoot.user.role).toBe('admin');

    await localStore.createPublishedWorkout({
      title: 'Community Pull Day',
      description: 'Shared back & biceps session',
      splitType: 'pull',
      difficulty: 'intermediate',
      durationMin: 45,
      exercises: [{ exerciseId: 'barbell_bent_over_row', sets: 4, reps: 8 }],
      isPublished: true,
    });

    await localStore.createPublishedWorkout({
      title: 'Secret Draft Plan',
      description: 'Not live yet',
      splitType: 'legs',
      difficulty: 'advanced',
      durationMin: 60,
      exercises: [{ exerciseId: 'barbell_back_squat', sets: 5, reps: 5 }],
      isPublished: false,
    });

    await localStore.logout();

    // Regular user sees live published workout, NOT draft, and cannot create admin workouts
    const userBoot = await localStore.register('Regular', 'regular@test.com', 'UserPass123!');
    expect(userBoot.user.role).toBe('user');
    expect(userBoot.publishedWorkouts.some((w) => w.title === 'Community Pull Day')).toBe(true);
    expect(userBoot.publishedWorkouts.some((w) => w.title === 'Secret Draft Plan')).toBe(false);

    await expect(
      localStore.createPublishedWorkout({
        title: 'Sneaky Workout',
        description: '',
        splitType: 'push',
        difficulty: 'beginner',
        durationMin: 30,
        exercises: [{ exerciseId: 'push_up', sets: 3, reps: 15 }],
      })
    ).rejects.toThrow(/Admin access required/i);
  });

  it('auto-heals legacy owner admin role in localStorage so listUsers works without re-login', async () => {
    await localStore.register('Regular Athlete', 'athlete@test.com', 'Athlete123!');
    await localStore.logout();
    const admin = await localStore.register('Niamath', 'niamathbasha@gmail.com', 'OwnerPass123!');

    // Simulate legacy stored DB where owner was previously saved with role: 'user'
    const raw = JSON.parse(memory.get('fitcoach_static_db_v2') || '{}');
    raw.accounts[admin.user.id].role = 'user';
    memory.set('fitcoach_static_db_v2', JSON.stringify(raw));

    const { users } = await localStore.listUsers();
    expect(users.map((u) => u.email)).toContain('athlete@test.com');
    expect(users.map((u) => u.email)).toContain('niamathbasha@gmail.com');
  });
});
