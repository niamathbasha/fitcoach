import React, { useState } from 'react';
import { Activity, Check, Cloud, Dumbbell, Flame, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { BootstrapPayload } from '../types';

interface AuthScreenProps {
  onAuthenticated: (data: BootstrapPayload) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const hasMinLen = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const passwordValid = hasMinLen && hasLetter && hasNumber;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (mode === 'register' && !passwordValid) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await api.register(name, email, password)
          : await api.login(email, password);
      onAuthenticated(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      if (msg.startsWith('Account created!')) {
        setNotice(msg);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Enter your email above first, then click Forgot password.');
      return;
    }
    setLoading(true);
    try {
      await api.resetPassword(email);
      setNotice('Password reset link sent! Check your email inbox.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await api.loginDemo();
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start demo');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="row" style={{ marginBottom: 14 }}>
          <div className="brand-icon" style={{ width: 38, height: 38, borderRadius: 11 }}>
            <Dumbbell size={20} />
          </div>
          <div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                fontSize: 21,
                letterSpacing: '-0.03em',
              }}
            >
              FitCoach
            </div>
            <div className="xs-muted">Adaptive strength &amp; muscle recovery tracker</div>
          </div>
        </div>

        <div className="stack-sm" style={{ marginBottom: 18 }}>
          <div className="row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <Flame size={15} color="var(--accent)" /> Live 16-muscle recovery heatmap &amp; auto
            fresh-muscle workouts
          </div>
          <div className="row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <Activity size={15} color="var(--fresh)" /> Progressive overload, 1RM &amp; PR tracking,
            plate calculator
          </div>
          <div className="row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <Cloud size={15} color="var(--recovering)" /> Encrypted auth &amp; isolated per-user
            cloud sync
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          onClick={handleDemo}
          disabled={loading}
          id="btn-try-demo"
        >
          <Sparkles size={17} />
          {loading ? 'Loading...' : 'Try Demo Account (3 Weeks of History)'}
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            margin: '16px 0 4px',
            color: 'var(--text-muted)',
            fontSize: 12,
          }}
        >
          <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          or continue with your account
          <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        <div className="auth-tabs">
          <button
            type="button"
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
              setNotice('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
              setNotice('');
            }}
          >
            Create Account
          </button>
        </div>

        <form className="stack-md" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div>
              <label className="field-label" htmlFor="auth-name">
                Your Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                className="input"
                placeholder="e.g. Niamath"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="auth-email">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              className="input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <label className="field-label" htmlFor="auth-password" style={{ margin: 0 }}>
                Password
              </label>
              {mode === 'login' && api.isSupabaseEnabled() && (
                <button
                  type="button"
                  onClick={handleResetPassword}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: 'var(--accent)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  Forgot password?
                </button>
              )}
            </div>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              className="input"
              placeholder={mode === 'register' ? '8+ chars with letters & numbers' : 'Your password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'register' ? 8 : 1}
              maxLength={128}
            />

            {mode === 'register' && password.length > 0 && (
              <div className="row-wrap" style={{ marginTop: 8, gap: 6 }}>
                {[
                  { ok: hasMinLen, label: '8+ chars' },
                  { ok: hasLetter, label: 'Letter' },
                  { ok: hasNumber, label: 'Number' },
                ].map((req) => (
                  <span
                    key={req.label}
                    className={`pill-tag ${req.ok ? 'pill-fresh' : 'pill-neutral'}`}
                  >
                    {req.ok && <Check size={10} />} {req.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {error && <div className="error-banner">{error}</div>}
          {notice && (
            <div
              className="error-banner"
              style={{ background: 'var(--fresh-soft)', color: 'var(--fresh)' }}
            >
              {notice}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-secondary btn-block btn-lg"
            disabled={loading}
            id="btn-auth-submit"
          >
            {loading ? 'Please wait...' : mode === 'register' ? 'Create Free Account' : 'Sign In'}
          </button>

          <div
            className="row"
            style={{ justifyContent: 'center', gap: 5, fontSize: 11.5, color: 'var(--text-muted)' }}
          >
            <ShieldCheck size={13} color="var(--fresh)" />
            <span>Salted password hashing · Row-level access control</span>
          </div>
        </form>
      </div>
    </div>
  );
};
