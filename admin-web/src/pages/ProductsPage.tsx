import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import { Pagination } from '../components/Pagination';
import type { PagedResponse, Product } from '../types';
import { formatRupiah } from '../utils';

const LIMIT = 20;

interface ProductsPageProps {
  confirm: (opts: ConfirmOptions) => Promise<{ ok: boolean; value: string }>;
  toast: (msg: string) => void;
}

export function ProductsPage({ confirm, toast }: ProductsPageProps) {
  const [search, setSearch] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PagedResponse<Product> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(search.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setError(null);
    setData(null);
    const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
    if (debouncedQ) qs.set('q', debouncedQ);
    if (status) qs.set('status', status);
    try {
      setData(await api<PagedResponse<Product>>('GET', `/admin/products?${qs}`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [debouncedQ, status, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleActive(p: Product) {
    const r = await confirm({
      title: p.isActive ? 'Nonaktifkan produk?' : 'Aktifkan produk?',
      text: p.isActive
        ? `"${p.name}" akan hilang dari marketplace.`
        : `"${p.name}" akan tampil lagi bila stok tersedia.`,
      confirmLabel: p.isActive ? 'Nonaktifkan' : 'Aktifkan',
      danger: p.isActive,
    });
    if (!r.ok) return;
    try {
      await api('PATCH', `/admin/products/${encodeURIComponent(p.id)}/active`, {
        isActive: !p.isActive,
      });
      toast('Produk diperbarui');
      await load();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  async function review(p: Product, decision: 'approve' | 'reject') {
    const approve = decision === 'approve';
    const r = await confirm({
      title: approve ? 'Setujui produk?' : 'Tolak produk?',
      text: approve
        ? `"${p.name}" akan diaktifkan dan dapat tampil di marketplace.`
        : `"${p.name}" akan ditolak dan tetap tidak tampil di marketplace.`,
      confirmLabel: approve ? 'Setujui' : 'Tolak',
      danger: !approve,
    });
    if (!r.ok) return;
    try {
      await api('PATCH', `/admin/products/${encodeURIComponent(p.id)}/review`, { decision });
      toast(approve ? 'Produk disetujui' : 'Produk ditolak');
      await load();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  async function remove(p: Product) {
    const r = await confirm({
      title: 'Hapus produk permanen?',
      text: `"${p.name}" akan dihapus selamanya beserta ulasannya. Riwayat pesanan tetap tersimpan. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: 'Hapus',
      danger: true,
    });
    if (!r.ok) return;
    try {
      await api('DELETE', `/admin/products/${encodeURIComponent(p.id)}`);
      toast('Produk dihapus');
      await load();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  return (
    <div>
      <div className="page-head">
        <h2>Produk</h2>
        <div className="tools">
          <input
            type="search"
            placeholder="Cari produk / toko"
            aria-label="Cari produk"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">Semua</option>
            <option value="listed">Tayang</option>
            <option value="pending">Menunggu verifikasi</option>
            <option value="inactive">Nonaktif</option>
            <option value="empty">Stok habis</option>
          </select>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!error && !data && <p className="mute">Memuat…</p>}
      {!error && data && data.items.length === 0 && (
        <div className="card empty">Tidak ada produk.</div>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Toko</th>
                  <th className="num">Harga</th>
                  <th className="num">Stok</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name}</b>
                      <div className="mute small">
                        {p.category} · {p.unit}
                      </div>
                    </td>
                    <td>
                      {p.seller}
                      <div className="mute small">
                        {p.ownerEmail || '(tanpa pemilik)'}
                      </div>
                    </td>
                    <td className="num">{formatRupiah(p.price)}</td>
                    <td className="num">{p.stock}</td>
                    <td>
                      {p.reviewStatus === 'pending' ? (
                        <span className="chip warn">Menunggu verifikasi</span>
                      ) : p.reviewStatus === 'rejected' ? (
                        <span className="chip bad">Ditolak</span>
                      ) : p.isListed ? (
                        <span className="chip">Tayang</span>
                      ) : p.isActive ? (
                        <span className="chip warn">Stok habis</span>
                      ) : (
                        <span className="chip bad">Nonaktif</span>
                      )}
                    </td>
                    <td>
                      <div className="actions">
                        {p.reviewStatus === 'pending' ? (
                          <>
                            <button
                              className="btn small"
                              type="button"
                              disabled={!p.imageUrl}
                              title={!p.imageUrl ? 'Penjual harus menambahkan foto sebelum produk dapat disetujui.' : undefined}
                              onClick={() => review(p, 'approve')}
                            >
                              Setujui
                            </button>
                            <button className="btn small danger" type="button" onClick={() => review(p, 'reject')}>
                              Tolak
                            </button>
                          </>
                        ) : p.reviewStatus === 'approved' ? (
                          <button
                            className={`btn small ${p.isActive ? 'danger' : ''}`}
                            type="button"
                            onClick={() => toggleActive(p)}
                          >
                            {p.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        ) : null}
                        <button
                          className="btn small danger"
                          type="button"
                          onClick={() => remove(p)}
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            offset={offset}
            limit={LIMIT}
            count={data.items.length}
            total={data.total}
            onChange={setOffset}
          />
        </>
      )}
    </div>
  );
}
