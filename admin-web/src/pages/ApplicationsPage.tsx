import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Chip } from '../components/Chip';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import type { SellerApplication } from '../types';
import { APP_STATUS, formatTanggal } from '../utils';

interface ApplicationsPageProps {
  confirm: (opts: ConfirmOptions) => Promise<{ ok: boolean; value: string }>;
  toast: (msg: string) => void;
  onRefreshBadge: () => void;
}

export function ApplicationsPage({
  confirm,
  toast,
  onRefreshBadge,
}: ApplicationsPageProps) {
  const [filter, setFilter] = useState('menunggu');
  const [items, setItems] = useState<SellerApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setItems(null);
    try {
      const data = await api<SellerApplication[]>(
        'GET',
        `/admin/seller-applications${filter ? `?status=${filter}` : ''}`,
      );
      setItems(data);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(a: SellerApplication, approve: boolean) {
    const r = await confirm(
      approve
        ? {
            title: 'Setujui pengajuan?',
            text: `${a.storeName} (${a.email}) akan menjadi penjual dan bisa menjual produk.`,
            confirmLabel: 'Setujui',
          }
        : {
            title: 'Tolak pengajuan?',
            text: 'Tulis alasan agar pemohon tahu apa yang perlu dilengkapi.',
            inputPlaceholder: 'Alasan penolakan (opsional)',
            confirmLabel: 'Tolak',
            danger: true,
          },
    );
    if (!r.ok) return;
    try {
      await api('PATCH', `/admin/seller-applications/${a.id}/decision`, {
        approve,
        note: r.value || undefined,
      });
      toast(approve ? 'Pengajuan disetujui' : 'Pengajuan ditolak');
      await load();
      onRefreshBadge();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  return (
    <div>
      <div className="page-head">
        <h2>Pengajuan penjual</h2>
        <div className="tools">
          <select
            aria-label="Status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="menunggu">Menunggu</option>
            <option value="disetujui">Disetujui</option>
            <option value="ditolak">Ditolak</option>
            <option value="">Semua</option>
          </select>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!error && !items && <p className="mute">Memuat…</p>}
      {!error && items && items.length === 0 && (
        <div className="card empty">Tidak ada pengajuan.</div>
      )}

      {items && items.length > 0 && (
        <div className="apps">
          {items.map((a) => (
            <article key={a.id} className="card">
              <div className="app-head">
                <h3>{a.storeName}</h3>
                <Chip map={APP_STATUS} value={a.status} />
              </div>
              <dl className="kv">
                <dt>Pemohon</dt>
                <dd>{a.email}</dd>
                <dt>Jenis produk</dt>
                <dd>{a.productTypes.join(', ')}</dd>
                <dt>Sumber produk</dt>
                <dd>{a.source}</dd>
                <dt>Lokasi</dt>
                <dd>
                  {a.address}, {a.city}
                </dd>
                <dt>Telepon</dt>
                <dd>{a.phone}</dd>
                <dt>Deskripsi</dt>
                <dd>{a.description}</dd>
                <dt>Diajukan</dt>
                <dd>{formatTanggal(a.submittedAt)}</dd>
                {a.rejectionNote && (
                  <>
                    <dt>Catatan</dt>
                    <dd>{a.rejectionNote}</dd>
                  </>
                )}
              </dl>
              {a.status === 'menunggu' && (
                <div className="actions">
                  <button
                    className="btn primary"
                    type="button"
                    onClick={() => decide(a, true)}
                  >
                    Setujui
                  </button>
                  <button
                    className="btn danger"
                    type="button"
                    onClick={() => decide(a, false)}
                  >
                    Tolak
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
