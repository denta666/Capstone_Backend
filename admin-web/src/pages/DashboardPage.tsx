import { useEffect, useState } from 'react';
import { api } from '../api';
import { Chip } from '../components/Chip';
import type { DashboardStats } from '../types';
import { formatRupiah, formatTanggal, ORDER_STATUS } from '../utils';

interface DashboardPageProps {
  onPendingChange: (n: number) => void;
}

export function DashboardPage({ onPendingChange }: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<DashboardStats>('GET', '/admin/stats')
      .then((data) => {
        if (!active) return;
        setStats(data);
        onPendingChange(data.pendingApplications);
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      });
    return () => {
      active = false;
    };
  }, [onPendingChange]);

  if (error) return <div className="error">{error}</div>;
  if (!stats) return <p className="mute">Memuat…</p>;

  const maxGmv = Math.max(1, ...stats.daily.map((d) => d.gmv));

  return (
    <div>
      <div className="page-head">
        <h2>Ringkasan</h2>
      </div>

      <div className="grid">
        <div className="card stat">
          <div className="k">Pengguna</div>
          <div className="v">{stats.users.total}</div>
          <div className="n">
            {stats.users.pembeli} pembeli · {stats.users.penjual} penjual ·{' '}
            {stats.users.admin} admin
          </div>
        </div>
        <div className="card stat">
          <div className="k">Produk tayang</div>
          <div className="v">{stats.products.listed}</div>
          <div className="n">dari {stats.products.total} produk</div>
        </div>
        <div className="card stat">
          <div className="k">Pesanan</div>
          <div className="v">{stats.orders.total}</div>
        </div>
        <div className="card stat">
          <div className="k">Omzet (selesai)</div>
          <div className="v">{formatRupiah(stats.revenue)}</div>
          <div className="n">termasuk ongkir</div>
        </div>
        <div className="card stat">
          <div className="k">Pengajuan menunggu</div>
          <div className="v">{stats.pendingApplications}</div>
        </div>
      </div>

      <section className="block">
        <h3>Pesanan per status</h3>
        <div className="chips">
          {Object.keys(ORDER_STATUS).map((k) => (
            <span key={k} className="card small">
              <Chip map={ORDER_STATUS} value={k} />{' '}
              <b>{stats.orders.byStatus[k as keyof typeof stats.orders.byStatus] ?? 0}</b>
            </span>
          ))}
        </div>
      </section>

      <section className="block">
        <h3>Nilai pesanan 7 hari terakhir (tanpa yang dibatalkan)</h3>
        <div className="card">
          {stats.daily.length ? (
            <div className="bars">
              {stats.daily.map((d) => (
                <div
                  key={d.date}
                  className="bar"
                  title={`${d.date}: ${d.orders} pesanan, ${formatRupiah(d.gmv)}`}
                >
                  <span>
                    {d.gmv ? formatRupiah(d.gmv).replace('Rp ', '') : ''}
                  </span>
                  <i style={{ height: `${Math.round((d.gmv / maxGmv) * 100)}%` }} />
                  <b>{d.date.slice(5)}</b>
                </div>
              ))}
            </div>
          ) : (
            <p className="mute">Belum ada pesanan dalam 7 hari terakhir.</p>
          )}
        </div>
      </section>

      <section className="block">
        <h3>Refund perlu ditindaklanjuti</h3>
        {stats.needRefund.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pesanan</th>
                  <th>Penerima</th>
                  <th>Status</th>
                  <th className="num">Jumlah</th>
                  <th>Tanggal</th>
                </tr>
              </thead>
              <tbody>
                {stats.needRefund.map((r) => (
                  <tr key={r.id}>
                    <td>{r.id}</td>
                    <td>{r.recipient}</td>
                    <td>{r.refundStatus === 'processing' ? 'Diproses' : 'Manual'}</td>
                    <td className="num">{formatRupiah(r.refundAmount)}</td>
                    <td>{formatTanggal(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card mute small">
            Tidak ada refund yang masih menunggu tindak lanjut. Refund otomatis
            dicatat saat Midtrans berhasil; kegagalan tetap muncul di sini untuk
            ditindaklanjuti manual.
          </div>
        )}
      </section>
    </div>
  );
}
