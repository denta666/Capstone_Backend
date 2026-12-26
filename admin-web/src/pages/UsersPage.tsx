import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pagination } from '../components/Pagination';
import type { AdminUser, PagedResponse } from '../types';
import { formatTanggal } from '../utils';

const LIMIT = 20;

export function UsersPage() {
  const [search, setSearch] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [role, setRole] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PagedResponse<AdminUser> | null>(null);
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
    if (role) qs.set('role', role);

    api<PagedResponse<AdminUser>>('GET', `/admin/users?${qs}`)
      .then((res) => active && setData(res))
      .catch((err) => active && setError((err as Error).message));
    return () => {
      active = false;
    };
  }, [debouncedQ, role, offset]);

  return (
    <div>
      <div className="page-head">
        <h2>Pengguna</h2>
        <div className="tools">
          <input
            type="search"
            placeholder="Cari nama / email"
            aria-label="Cari pengguna"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Peran"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">Semua peran</option>
            <option value="pembeli">Pembeli</option>
            <option value="penjual">Penjual</option>
            <option value="admin">Admin</option>
          </select>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!error && !data && <p className="mute">Memuat…</p>}
      {!error && data && data.items.length === 0 && (
        <div className="card empty">Tidak ada pengguna.</div>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Peran</th>
                  <th>Telepon</th>
                  <th>Terdaftar</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span
                        className={`chip ${
                          u.role === 'admin'
                            ? 'info'
                            : u.role === 'penjual'
                              ? ''
                              : 'mute'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td>{u.phone || '-'}</td>
                    <td>{formatTanggal(u.createdAt)}</td>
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
