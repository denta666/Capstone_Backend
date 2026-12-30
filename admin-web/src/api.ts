import type { AuthSession } from './types';

const API_BASE = (import.meta.env.VITE_API_BASE || '/api/v1').replace(/\/+$/, '');
const STORAGE_KEY = 'eh_admin';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const sessionStore = {
  get(): AuthSession | null {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      return null;
    }
  },
  set(session: AuthSession) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  },
  clear() {
    sessionStorage.removeItem(STORAGE_KEY);
  },
};

let onUnauthorized: ((msg?: string) => void) | null = null;
const refreshRequests = new Map<string, Promise<AuthSession>>();

export function setUnauthorizedHandler(fn: (msg?: string) => void) {
  onUnauthorized = fn;
}

async function rawRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server');
  }

  const data =
    res.status === 204 ? null : await res.json().catch(() => null);

  if (!res.ok) {
    const m = data && typeof data === 'object' ? (data as { message?: unknown }).message : null;
    const msg = Array.isArray(m)
      ? m.join(', ')
      : typeof m === 'string'
        ? m
        : 'Terjadi kesalahan';
    throw new ApiError(res.status, msg);
  }

  return data as T;
}

async function refreshSession(session: AuthSession): Promise<AuthSession> {
  const current = sessionStore.get();
  if (!current || current.user.id !== session.user.id) {
    throw new ApiError(401, 'Sesi berubah, silakan masuk lagi.');
  }
  if (current.refresh !== session.refresh) return current;

  const active = refreshRequests.get(session.refresh);
  if (active) return active;

  const pending = rawRequest<{
    accessToken: string;
    refreshToken: string;
  }>('POST', '/auth/refresh', { refreshToken: session.refresh }).then((tokens) => {
    const latest = sessionStore.get();
    if (!latest || latest.user.id !== session.user.id) {
      throw new ApiError(401, 'Sesi berubah, silakan masuk lagi.');
    }
    if (latest.refresh !== session.refresh) return latest;
    const next: AuthSession = {
      ...latest,
      access: tokens.accessToken,
      refresh: tokens.refreshToken,
    };
    sessionStore.set(next);
    return next;
  });

  refreshRequests.set(session.refresh, pending);
  try {
    return await pending;
  } finally {
    if (refreshRequests.get(session.refresh) === pending) {
      refreshRequests.delete(session.refresh);
    }
  }
}

export async function loginAdmin(email: string, password: string): Promise<AuthSession> {
  const r = await rawRequest<{
    accessToken: string;
    refreshToken: string;
    user: AuthSession['user'];
  }>('POST', '/auth/login', {
    email: email.trim().toLowerCase(),
    password,
  });
  if (r.user.role !== 'admin') {
    throw new ApiError(403, 'Akun ini bukan admin');
  }
  const session: AuthSession = {
    access: r.accessToken,
    refresh: r.refreshToken,
    user: r.user,
  };
  sessionStore.set(session);
  return session;
}

export async function api<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const session = sessionStore.get();
  if (!session) {
    onUnauthorized?.('Sesi berakhir, silakan masuk lagi.');
    throw new ApiError(401, 'Sesi berakhir');
  }

  try {
    return await rawRequest<T>(method, path, body, session.access);
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;

    let refreshed: AuthSession;
    try {
      refreshed = await refreshSession(session);
    } catch (refreshError) {
      if (sessionStore.get()?.refresh === session.refresh) {
        sessionStore.clear();
        onUnauthorized?.('Sesi berakhir, silakan masuk lagi.');
      }
      throw refreshError;
    }

    try {
      return await rawRequest<T>(method, path, body, refreshed.access);
    } catch (retryError) {
      if (
        retryError instanceof ApiError &&
        retryError.status === 401 &&
        sessionStore.get()?.refresh === refreshed.refresh
      ) {
        sessionStore.clear();
        onUnauthorized?.('Sesi berakhir, silakan masuk lagi.');
      }
      throw retryError;
    }
  }
}
