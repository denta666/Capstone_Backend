import { FormEvent, useState } from 'react';
import { loginAdmin } from '../api';
import type { AuthSession } from '../types';

interface LoginPageProps {
  initialMessage?: string | null;
  onLogin: (session: AuthSession) => void;
}

export function LoginPage({ initialMessage, onLogin }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(initialMessage ?? null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await loginAdmin(email, password);
      onLogin(session);
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <div className="login">
      <div className="login-card">
        <div className="brand">
          <span className="logo">E</span>
          EcoHome Admin
        </div>
        <h1>Masuk admin</h1>
        <p className="sub">Khusus pengelola EcoHome.</p>
        <form onSubmit={handleSubmit}>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <label className="field">
            Email
            <input
              type="email"
              required
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            Kata sandi
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="btn primary block" type="submit" disabled={loading}>
            {loading ? 'Memproses…' : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  );
}
