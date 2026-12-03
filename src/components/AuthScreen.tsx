import React, { useState } from 'react';
import { Activity, Cloud, Dumbbell, Flame, Sparkles } from 'lucide-react';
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await api.register(name, email, password)
          : await api.login(email, password);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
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
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 21, letterSpacing: '-0.03em' }}>
              FitCoach
            </div>
            <div className="xs-muted">Adaptive strength &amp; muscle recovery tracker</div>
          </div>
        </div>

        <div className="stack-sm" style={{ marginBottom: 18 }}>
          <div className="row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <Flame size={15} color="var(--accent)" /> Live 16-muscle recovery heatmap &amp; auto fresh-muscle workouts
          </div>
          <div className="row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <Activity size={15} color="var(--fresh)" /> Progressive overload, 1RM &amp; PR tracking, plate calculator
          </div>
          <div className="row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <Cloud size={15} color="var(--recovering)" /> Multi-gym profiles synced securely to your cloud account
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
              className="input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="field-label" htmlFor="auth-password">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              className="input"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </div>

          {error && (
            <div
              className="error-banner"
              style={
                error.startsWith('Account created!')
                  ? { background: 'var(--fresh-soft)', color: 'var(--fresh)' }
                  : undefined
              }
            >
              {error}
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
        </form>
      </div>
    </div>
  );
};
