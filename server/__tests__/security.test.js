import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitcoach-sec-'));
process.env.FITCOACH_DATA_DIR = tmpDir;
process.env.FITCOACH_AUTH_RATE_LIMIT = '5';

let server;
let baseUrl = '';

beforeAll(async () => {
  const { router } = await import('../routes.js');
  const { csrfOriginGuard, securityHeaders } = await import('../security.js');

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use('/api', csrfOriginGuard, router);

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

describe('Security Hardening (Headers, CSRF, Validation, Rate Limiting & Password Rotation)', () => {
  it('sends strict security headers and removes X-Powered-By', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('content-security-policy')).toContain("object-src 'none'");
  });

  it('blocks cross-origin CSRF POST requests with untrusted Origin header', async () => {
    const res = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(res.status).toBe(403);
  });

  it('rejects weak passwords, invalid muscle IDs, and invalid preferences', async () => {
    const weak1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.1' },
      body: JSON.stringify({ name: 'User', email: 'weak1@test.com', password: 'onlyletters' }),
    });
    expect(weak1.status).toBe(400);

    const weak2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.1' },
      body: JSON.stringify({ name: 'User', email: 'weak2@test.com', password: 'a1' }),
    });
    expect(weak2.status).toBe(400);

    // Valid signup
    const ok = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.2' },
      body: JSON.stringify({ name: 'Valid', email: 'valid@test.com', password: 'StrongPass1!' }),
    });
    expect(ok.status).toBe(201);
    const cookie = ok.headers.get('set-cookie')?.split(';')[0];

    const badMuscle = await fetch(`${baseUrl}/api/recovery/not_a_muscle`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ recoveryPct: 50 }),
    });
    expect(badMuscle.status).toBe(400);

    const badPref = await fetch(`${baseUrl}/api/exercise-preferences/barbell_bench_press`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ preference: 'hacked' }),
    });
    expect(badPref.status).toBe(400);
  });

  it('revokes other active sessions when a user changes their password', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.3' },
      body: JSON.stringify({ name: 'Rotator', email: 'rotate@test.com', password: 'OldPassword1!' }),
    });
    const session1 = reg.headers.get('set-cookie')?.split(';')[0];

    const login2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.4' },
      body: JSON.stringify({ email: 'rotate@test.com', password: 'OldPassword1!' }),
    });
    const session2 = login2.headers.get('set-cookie')?.split(';')[0];

    // Change password from session 1 -> session 2 must be revoked immediately
    const chg = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: session1, 'X-Forwarded-For': '10.0.0.3' },
      body: JSON.stringify({ currentPassword: 'OldPassword1!', newPassword: 'NewPassword2!' }),
    });
    expect(chg.status).toBe(200);

    const me1 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: session1 } });
    expect(me1.status).toBe(200);

    const me2 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: session2 } });
    expect(me2.status).toBe(401);
  });

  it('enforces brute-force rate limiting (HTTP 429) on repeated failed logins', async () => {
    const ip = '10.0.0.99';
    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body: JSON.stringify({ email: 'nobody@test.com', password: 'WrongPassword1!' }),
      });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
