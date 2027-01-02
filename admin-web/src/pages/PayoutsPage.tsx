import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import type {
  PayoutDueItem,
  PayoutDueResponse,
  PayoutHistoryItem,
} from '../types';
import { formatRupiah, formatTanggal } from '../utils';

interface PayoutsPageProps {
  confirm: (opts: ConfirmOptions) => Promise<{ ok: boolean; value: string }>;
  toast: (msg: string) => void;
}

export function PayoutsPage({ confirm, toast }: PayoutsPageProps) {
  const [due, setDue] = useState<PayoutDueResponse | null>(null);
  const [history, setHistory] = useState<PayoutHistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [d, h] = await Promise.all([
        api<PayoutDueResponse>('GET', '/admin/payouts/due'),
        api<PayoutHistoryItem[]>('GET', '/admin/payouts'),
      ]);
      setDue(d);
      setHistory(h);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markPaid(it: PayoutDueItem) {
    if (!it.bank) return toast('Penjual belum mengisi rekening bank.');
    if (!it.available) return toast('Belum ada saldo yang bisa dicairkan.');
    const r = await confirm({
      title: `Proses pencairan: ${it.storeName}`,
      text: `Cairkan ${formatRupiah(it.available)} ke ${it.bank.bankName} ${it.bank.accountNumber} a.n. ${it.bank.accountName}. Kalau pencairan otomatis belum dikonfigurasi, konfirmasi ini mencatat transfer manual. Nomor referensi/bukti (opsional):`,
      inputPlaceholder: 'Nomor referensi atau bukti transfer',
      confirmLabel: 'Proses pencairan',
    });
    if (!r.ok) return;
    const storageKey = `ecohome:payout:${it.sellerId}:${it.available}`;
    const idempotencyKey =
      sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
    sessionStorage.setItem(storageKey, idempotencyKey);
    try {
      const payout = await api<Pick<PayoutHistoryItem, 'status' | 'reference'>>(
        'POST',
        '/admin/payouts',
        {
        sellerId: it.sellerId,
        idempotencyKey,
        amount: it.available,
        reference: r.value || undefined,
        },
      );
      if (payout.status !== 'pending') sessionStorage.removeItem(storageKey);
      toast(
        payout.status === 'pending'
          ? `Status belum terkonfirmasi. Periksa referensi ${payout.reference} di Midtrans Iris sebelum melakukan tindakan lain.`
          : 'Pencairan diproses/dicatat.',
      );
      await load();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  if (error) return <div className="error">{error}</div>;
  if (!due) return <p className="mute">Memuat…</p>;

  const c = due.config;

  return (
    <div>
      <div className="page-head">
        <h2>Pencairan dana penjual</h2>
      </div>
      <p className="mute">
        Komisi {c.commissionPercent}% · saldo cair {c.holdDays} hari setelah
        pesanan Selesai (khusus pembayaran online / non-COD) · minimum{' '}
        {formatRupiah(c.minAmount)}. Pencairan otomatis memakai Midtrans Iris
        saat PAYOUT_PROVIDER=midtrans. Jika status belum terkonfirmasi, saldo
        tetap ditahan; cocokkan referensi Iris sebelum melakukan tindakan lain.
        Tanpa konfigurasi otomatis, pencairan dicatat melalui alur manual.
      </p>

      {due.items.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Toko</th>
                <th>Rekening</th>
                <th className="num">Bisa dicairkan</th>
                <th className="num">Masih ditahan</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {due.items.map((it) => (
                <tr key={it.sellerId}>
                  <td>
                    <strong>{it.storeName}</strong>
                    <div className="small mute">{it.email}</div>
                  </td>
                  <td>
                    {it.bank ? (
                      `${it.bank.bankName} ${it.bank.accountNumber} (${it.bank.accountName})`
                    ) : (
                      <span className="chip warn">Belum isi rekening</span>
                    )}
                  </td>
                  <td className="num">{formatRupiah(it.available)}</td>
                  <td className="num">{formatRupiah(it.pending)}</td>
                  <td>
                    {it.available > 0 && it.bank && (
                      <button
                        className="btn primary"
                        type="button"
                        onClick={() => markPaid(it)}
                      >
                        Proses pencairan
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card empty">
          Belum ada saldo penjual yang menunggu dicairkan.
        </div>
      )}

      <h3 style={{ marginTop: 28, marginBottom: 12 }}>Riwayat pencairan</h3>
      {history.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Penjual</th>
                <th>Rekening</th>
                <th className="num">Jumlah</th>
                <th>Referensi</th>
                <th>Metode</th>
                <th>Oleh</th>
              </tr>
            </thead>
            <tbody>
              {history.map((p) => (
                <tr key={p.id}>
                  <td>{formatTanggal(p.createdAt)}</td>
                  <td>
                    {p.sellerName}
                    <div className="small mute">{p.sellerEmail}</div>
                  </td>
                  <td>
                    {p.bankName} {p.accountNumber}
                  </td>
                  <td className="num">{formatRupiah(p.amount)}</td>
                  <td>{p.reference || '-'}</td>
                  <td>
                    {p.provider === 'midtrans-iris'
                      ? `Iris · ${
                          p.status === 'processing'
                            ? 'diproses'
                            : p.status === 'pending'
                              ? 'perlu konfirmasi'
                              : p.status
                        }`
                      : 'Manual'}
                  </td>
                  <td>{p.paidBy || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card empty">Belum ada riwayat pencairan.</div>
      )}
    </div>
  );
}
