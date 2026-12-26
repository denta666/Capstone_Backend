import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pagination } from '../components/Pagination';
import type { FeedbackItem, PagedResponse } from '../types';
import { formatTanggal, resolveMediaUrl } from '../utils';

const LIMIT = 20;

export function FeedbackPage() {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PagedResponse<FeedbackItem> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    setData(null);
    const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
    api<PagedResponse<FeedbackItem>>('GET', `/admin/feedback?${qs}`)
      .then((res) => active && setData(res))
      .catch((err) => active && setError((err as Error).message));
    return () => {
      active = false;
    };
  }, [offset]);

  return (
    <div>
      <div className="page-head">
        <h2>Feedback</h2>
      </div>

      {error && <div className="error">{error}</div>}
      {!error && !data && <p className="mute">Memuat…</p>}
      {!error && data && data.items.length === 0 && (
        <div className="card empty">Belum ada feedback.</div>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pengirim</th>
                  <th>Nilai</th>
                  <th>Kategori</th>
                  <th>Pesan</th>
                  <th>Lampiran</th>
                  <th>Waktu</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((f) => {
                  const media = resolveMediaUrl(f.screenshotUrl);
                  return (
                    <tr key={f.id}>
                      <td>{f.email || <span className="mute">Tamu</span>}</td>
                      <td>
                        <span
                          className="stars"
                          aria-label={`${f.rating} dari 5`}
                        >
                          {'★'.repeat(f.rating)}
                          {'☆'.repeat(5 - f.rating)}
                        </span>
                      </td>
                      <td>
                        <span className="chip mute">{f.category}</span>
                      </td>
                      <td>{f.message}</td>
                      <td>
                        {media ? (
                          <a
                            className="thumb-link"
                            href={media}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Lihat foto
                          </a>
                        ) : (
                          <span className="mute">-</span>
                        )}
                      </td>
                      <td>{formatTanggal(f.createdAt)}</td>
                    </tr>
                  );
                })}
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
