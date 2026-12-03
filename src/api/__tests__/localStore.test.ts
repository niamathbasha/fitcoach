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
});
