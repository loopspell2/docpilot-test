import { FormEvent, useState } from 'react';
import { api, tokenStore } from './api';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('asha@test.com');
  const [password, setPassword] = useState('test1234');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api.login(email, password);
      tokenStore.set(token);
      onLogin();
    } catch {
      setError('Email or password is wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>DocPilot</h1>
        <p className="muted">PDF tools for everyone</p>
        <label>
          Email
          <input value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
    </div>
  );
}
