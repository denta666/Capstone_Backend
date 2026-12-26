import { useCallback, useEffect, useRef, useState } from 'react';
import { api, sessionStore, setUnauthorizedHandler } from './api';
import { ConfirmDialog, type ConfirmOptions } from './components/ConfirmDialog';
import { Toast } from './components/Toast';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { LoginPage } from './pages/LoginPage';
import { OrdersPage } from './pages/OrdersPage';
import { PayoutsPage } from './pages/PayoutsPage';
import { ProductsPage } from './pages/ProductsPage';
import { UsersPage } from './pages/UsersPage';
import type { AuthSession, DashboardStats } from './types';

type TabId =
  | 'ringkasan'
  | 'pengajuan'
  | 'pengguna'
  | 'produk'
  | 'pesanan'
  | 'pencairan'
  | 'feedback'
  | 'audit';

const TABS: [TabId, string][] = [
  ['ringkasan', 'Ringkasan'],
  ['pengajuan', 'Pengajuan penjual'],
  ['pengguna', 'Pengguna'],
  ['produk', 'Produk'],
  ['pesanan', 'Pesanan'],
  ['pencairan', 'Pencairan'],
  ['feedback', 'Feedback'],
  ['audit', 'Audit Log'],
];

function getInitialTab(): TabId {
  const hash = location.hash.replace('#/', '').split('?')[0] as TabId;
  return TABS.some(([id]) => id === hash) ? hash : 'ringkasan';
}

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() =>
    sessionStore.get(),
  );
  const [loginMsg, setLoginMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>(getInitialTab);
  const [pendingBadge, setPendingBadge] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    options: ConfirmOptions;
    resolve: (result: { ok: boolean; value: string }) => void;
  } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<{ ok: boolean; value: string }>((resolve) => {
        setDialog({ options, resolve });
      }),
    [],
  );

  const logout = useCallback((message?: string) => {
    sessionStore.clear();
    setSession(null);
    setPendingBadge(0);
    setLoginMsg(message ?? null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(() => {});
  }, [logout]);

  useEffect(() => {
    const onHash = () => setTab(getInitialTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const refreshBadge = useCallback(async () => {
    if (!sessionStore.get()) return;
    try {
      const s = await api<DashboardStats>('GET', '/admin/stats');
      setPendingBadge(s.pendingApplications);
    } catch {
      /* badge hanya pelengkap */
    }
  }, []);

  useEffect(() => {
    if (session) void refreshBadge();
  }, [session, refreshBadge]);

  function selectTab(next: TabId) {
    setTab(next);
    location.hash = `#/${next}`;
  }

  if (!session) {
    return (
      <LoginPage
        initialMessage={loginMsg}
        onLogin={(s) => {
          setLoginMsg(null);
          setSession(s);
          selectTab('ringkasan');
        }}
      />
    );
  }

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="brand">
            <span className="logo">E</span>
            EcoHome Admin
          </div>
          <span className="spacer" />
          <span className="who">{session.user.email}</span>
          <button
            className="btn small"
            type="button"
            onClick={() => logout()}
          >
            Keluar
          </button>
        </div>
        <nav className="tabs" aria-label="Menu admin">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => selectTab(id)}
            >
              {label}
              {id === 'pengajuan' && pendingBadge > 0 && (
                <span className="count">{pendingBadge}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <main>
        {tab === 'ringkasan' && (
          <DashboardPage onPendingChange={setPendingBadge} />
        )}
        {tab === 'pengajuan' && (
          <ApplicationsPage
            confirm={confirm}
            toast={toast}
            onRefreshBadge={refreshBadge}
          />
        )}
        {tab === 'pengguna' && <UsersPage />}
        {tab === 'produk' && <ProductsPage confirm={confirm} toast={toast} />}
        {tab === 'pesanan' && <OrdersPage />}
        {tab === 'pencairan' && (
          <PayoutsPage confirm={confirm} toast={toast} />
        )}
        {tab === 'feedback' && <FeedbackPage />}
        {tab === 'audit' && <AuditLogsPage />}
      </main>

      {dialog && (
        <ConfirmDialog
          options={dialog.options}
          onResolve={(res) => {
            dialog.resolve(res);
            setDialog(null);
          }}
        />
      )}
      <Toast message={toastMsg} />
    </>
  );
}
