import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitcoach-test-'));
process.env.FITCOACH_DATA_DIR = tmpDir;

let server;
let baseUrl = '';
let authMod;

beforeAll(async () => {
  authMod = await import('../auth.js');
  const { router } = await import('../routes.js');
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', router);

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Backend Auth Helpers & Cloud Sync API', () => {
  it('hashes and verifies passwords with unique salts', () => {
    const h1 = authMod.hashPassword('StrongPass123!');
    const h2 = authMod.hashPassword('StrongPass123!');
    expect(h1).not.toBe(h2);
    expect(authMod.verifyPassword('StrongPass123!', h1)).toBe(true);
    expect(authMod.verifyPassword('WrongPass', h1)).toBe(false);
    expect(authMod.verifyPassword('StrongPass123!', 'malformed')).toBe(false);
  });

  it('provisions demo account with full gyms, workouts, routines, and body metrics', async () => {
    const res = await fetch(`${baseUrl}/api/auth/demo`, { method: 'POST' });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')?.split(';')[0];
    expect(cookie).toBeTruthy();

    const data = await res.json();
    expect(data.user.email).toBe('demo@fitcoach.app');
    expect(data.gyms.length).toBeGreaterThanOrEqual(2);
    expect(data.workouts.length).toBe(7);
    expect(data.routines.length).toBe(2);
    expect(data.bodyMetrics.length).toBe(7);

    // Calling demo again is idempotent
    const res2 = await fetch(`${baseUrl}/api/auth/demo`, { method: 'POST' });
    const data2 = await res2.json();
    expect(data2.workouts.length).toBe(7);
  });

  it('handles full user lifecycle: register, gyms, active workout sync, logging, recovery & export', async () => {
    // Reject short password
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Short', email: 'short@test.com', password: '123' }),
    });
    expect(badReg.status).toBe(400);

    // Register valid user
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Niamath', email: 'niamath@test.com', password: 'secretpassword' }),
    });
    expect(reg.status).toBe(201);
    const cookie = reg.headers.get('set-cookie')?.split(';')[0];
    const regBody = await reg.json();
    expect(regBody.user.name).toBe('Niamath');
    expect(regBody.gyms).toHaveLength(2);

    // Duplicate email rejected
    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dup', email: 'niamath@test.com', password: 'secretpassword' }),
    });
    expect(dup.status).toBe(409);

    // Create a custom gym profile
    const gymRes = await fetch(`${baseUrl}/api/gyms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Garage Rack',
        equipment: ['barbell', 'squat_rack', 'flat_bench'],
        splitPreference: 'upper',
        goal: 'strength',
        durationMin: 60,
      }),
    });
    expect(gymRes.status).toBe(201);
    const gymBody = await gymRes.json();
    expect(gymBody.gyms).toHaveLength(3);
    const garage = gymBody.gyms.find((g) => g.name === 'Garage Rack');
    expect(garage.isActive).toBe(true);

    // Sync active workout
    const syncRes = await fetch(`${baseUrl}/api/active-workout`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        workout: { id: 'act-1', title: 'In Progress', exercises: [] },
      }),
    });
    expect(syncRes.status).toBe(200);

    // Log completed workout -> clears active workout & computes totals
    const logRes = await fetch(`${baseUrl}/api/workouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        gymProfileId: garage.id,
        title: 'Upper Strength',
        splitType: 'upper',
        startedAt: Date.now() - 3000_000,
        completedAt: Date.now(),
        durationSec: 3000,
        perceivedExertion: 8,
        notes: 'New PR!',
        prs: [],
        trainedMuscles: ['chest', 'triceps'],
        exercises: [
          {
            exerciseId: 'barbell_bench_press',
            name: 'Barbell Bench Press',
            sets: [
              { isWarmup: true, weight: 95, reps: 8, durationSec: 0, rpe: 5, completed: true },
              { isWarmup: false, weight: 200, reps: 5, durationSec: 0, rpe: 8, completed: true },
              { isWarmup: false, weight: 200, reps: 5, durationSec: 0, rpe: 8.5, completed: true },
            ],
          },
        ],
      }),
    });
    expect(logRes.status).toBe(201);
    const logged = await logRes.json();
    expect(logged.workouts).toHaveLength(1);
    expect(logged.workouts[0].totalVolume).toBe(2000); // Warmup excluded
    expect(logged.workouts[0].totalSets).toBe(2);
    expect(logged.activeWorkout).toBeNull();

    // Muscle recovery override & reset
    const ovRes = await fetch(`${baseUrl}/api/recovery/quads`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ recoveryPct: 40 }),
    }).then((r) => r.json());
    expect(ovRes.muscleOverrides.quads.recoveryPct).toBe(40);

    const ovReset = await fetch(`${baseUrl}/api/recovery/quads`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ reset: true }),
    }).then((r) => r.json());
    expect(ovReset.muscleOverrides.quads).toBeUndefined();

    // Save routine, log body weight, export, logout
    const rtRes = await fetch(`${baseUrl}/api/routines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'My Power Split',
        description: 'Heavy barbell focus',
        exercises: [{ exerciseId: 'barbell_bench_press', sets: 4, reps: 5 }],
      }),
    }).then((r) => r.json());
    expect(rtRes.routines).toHaveLength(1);

    const bwRes = await fetch(`${baseUrl}/api/body-metrics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ weightLb: 172.5, date: '2026-12-02' }),
    }).then((r) => r.json());
    expect(bwRes.bodyMetrics).toHaveLength(1);
    expect(bwRes.user.settings.bodyWeightLb).toBe(172.5);

    const expRes = await fetch(`${baseUrl}/api/export`, {
      headers: { Cookie: cookie },
    });
    expect(expRes.status).toBe(200);

    await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
    const afterLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    expect(afterLogout.status).toBe(401);
  });
});
