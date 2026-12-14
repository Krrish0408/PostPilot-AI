import { useEffect, useState } from 'react';
import { api, clearToken, getToken, saveToken } from '../../api/client.js';

export default function AuthGate({ children }) {
  const [expiresAt, setExpiry] = useState(0);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const signedOut = () => { setExpiry(0); setError(''); };
    window.addEventListener('postpilot-signed-out', signedOut);
    if (getToken()) {
      api('/auth/session', { signal: controller.signal })
        .then(session => setExpiry(session.expiresAt))
        .catch(err => { if (!controller.signal.aborted && err.status !== 401) setError(err.message); })
        .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    }
    return () => {
      controller.abort();
      window.removeEventListener('postpilot-signed-out', signedOut);
    };
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(clearToken, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt]);

  async function login(event, demo = false) {
    event.preventDefault();
    const body = demo ? undefined : Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const session = await api(demo ? '/auth/demo' : '/auth/login', { method: 'POST', body });
      saveToken(session.token);
      setExpiry(session.expiresAt);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
      clearToken();
    } catch (err) { if (err.status !== 401) setError(err.message); }
  }
  if (checking) return <main role="status">Checking session…</main>;
  if (expiresAt > Date.now()) return <>{error && <p role="alert">{error}</p>}{children(logout)}</>;
  return <main className="login">
    <form onSubmit={login} className="card form">
      <h1>Sign in to PostPilot</h1>
      <label>Username<input required name="username" autoComplete="username" maxLength={128} /></label>
      <label>Password<input required name="password" type="password" autoComplete="current-password" maxLength={512} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <button type="button" className="demo-entry" disabled={busy} onClick={event => login(event, true)}>Try Live Demo <span aria-hidden="true">→</span></button>
      <small>Explore a private, temporary workspace. Nothing is published.</small>
    </form>
  </main>;
}
