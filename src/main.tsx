import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/app.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="auth-screen">
          <div className="auth-card stack-md">
            <h1 className="page-title" style={{ fontSize: 20 }}>
              Something went wrong
            </h1>
            <div className="error-banner">{this.state.error.message}</div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                try {
                  localStorage.removeItem('fitcoach_static_db_v2');
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
            >
              Reset Local Cache &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {
        // Ignore SW registration failure
      });
  });
}
