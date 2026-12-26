import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pagination } from '../components/Pagination';
import type { AuditLogItem, PagedResponse } from '../types';
import { formatTanggal } from '../utils';

const LIMIT = 20;

const METHOD_CLASS: Record<string, string> = {
  POST: 'info',
  PATCH: 'warn',
  PUT: 'warn',
  DELETE: 'bad',
};

export function AuditLogsPage() {
  const [search, setSearch] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PagedResponse<AuditLogItem> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(search.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    setError(null);
    setData(null);
    const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
    if (debouncedQ) qs.set('q', debouncedQ);
    api<PagedResponse<AuditLogItem>>('GET', `/admin/audit-logs?${qs}`)
      .then((res) => active && setData(res))
      .catch((err) => active && setError((err as Error).message));
    return () => {
      active = false;
    };
  }, [debouncedQ, offset]);

  return (
    <div>
      <div className="page-head">
        <h2>Audit Log</h2>
        <div className="tools">
          <input
            type="search"
            placeholder="Cari admin / endpoint / method"
            aria-label="Cari audit log"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!error && !data && <p className="mute">Memuat…</p>}
      {!error && data && data.items.length === 0 && (
        <div className="card empty">Belum ada catatan audit admin.</div>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Admin</th>
                  <th>Aksi</th>
                  <th>Payload</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id}>
                    <td>{formatTanggal(a.createdAt)}</td>
                    <td>
                      {a.adminEmail}
                      {a.ip && <div className="mute small">{a.ip}</div>}
                    </td>
                    <td>
                      <span
                        className={`chip ${METHOD_CLASS[a.method] || 'mute'}`}
                      >
                        {a.method}
                      </span>{' '}
                      <span className="small">{a.path}</span>
                    </td>
                    <td>
                      {a.body ? (
                        <details>
                          <summary>Lihat JSON</summary>
                          <pre className="json">
                            {JSON.stringify(a.body, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        <span className="mute">-</span>
                      )}
                    </td>
                    <td>
                      <span className="chip mute">{a.statusCode}</span>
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
