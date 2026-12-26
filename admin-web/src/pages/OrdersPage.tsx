import { useEffect, useState } from 'react';
import { api } from '../api';
import { Chip } from '../components/Chip';
import { Pagination } from '../components/Pagination';
import type { Order, PagedResponse } from '../types';
import {
  formatRupiah,
  formatTanggal,
  METHOD_LABEL,
  ORDER_STATUS,
  PAY_STATUS,
} from '../utils';

const LIMIT = 20;

export function OrdersPage() {
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PagedResponse<Order> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    setData(null);
    const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
    if (status) qs.set('status', status);
    api<PagedResponse<Order>>('GET', `/admin/orders?${qs}`)
      .then((res) => active && setData(res))
      .catch((err) => active && setError((err as Error).message));
    return () => {
      active = false;
    };
  }, [status, offset]);

  return (
    <div>
      <div className="page-head">
        <h2>Pesanan</h2>
        <div className="tools">
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">Semua status</option>
            {Object.entries(ORDER_STATUS).map(([k, [label]]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!error && !data && <p className="mute">Memuat…</p>}
      {!error && data && data.items.length === 0 && (
        <div className="card empty">Tidak ada pesanan.</div>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pesanan</th>
                  <th>Pembeli</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                  <th>Pembayaran</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <b>{o.id}</b>
                      <div className="mute small">{formatTanggal(o.date)}</div>
                      <details>
                        <summary>{o.itemCount} barang</summary>
                        <ul className="lines small">
                          {o.lines.map((l, i) => (
                            <li key={`${o.id}-${i}`}>
                              {l.qty} × {l.name} ({formatRupiah(l.price)})
                            </li>
                          ))}
                        </ul>
                      </details>
                    </td>
                    <td>
                      {o.address.recipient}
                      <div className="mute small">{o.ownerEmail}</div>
                    </td>
                    <td className="num">
                      {formatRupiah(o.total)}
                      <div className="mute small">
                        ongkir {formatRupiah(o.shipping)}
                      </div>
                    </td>
                    <td>
                      <Chip map={ORDER_STATUS} value={o.status} />
                    </td>
                    <td>
                      <div>{METHOD_LABEL[o.method] || o.method}</div>
                      {o.paymentStatus ? (
                        <Chip map={PAY_STATUS} value={o.paymentStatus} />
                      ) : (
                        <span className="mute small">
                          {o.method === 'cod' ? 'bayar di tempat' : '-'}
                        </span>
                      )}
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
