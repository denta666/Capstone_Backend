(() => {
  'use strict';

  // Semua teks dari server dirender lewat textContent (bukan innerHTML), jadi aman dari XSS.
  const API = `${location.origin}/api/v1`;
  const app = document.getElementById('app');

  // ---------- util DOM ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = (c) => {
      if (Array.isArray(c)) return c.forEach(add);
      if (c === null || c === undefined || c === false) return;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    kids.forEach(add);
    return el;
  }
  const rupiah = (n) => 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(n || 0));
  const tgl = (d) => (d ? new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  const ORDER = {
    menungguPembayaran: ['Menunggu bayar', 'warn'], diproses: ['Diproses', 'info'], dikirim: ['Dikirim', 'info'],
    selesai: ['Selesai', ''], dibatalkan: ['Dibatalkan', 'bad'],
  };
  const PAY = { settlement: ['Lunas', ''], pending: ['Pending', 'warn'], denied: ['Ditolak', 'bad'], cancelled: ['Batal', 'bad'], expired: ['Kedaluwarsa', 'bad'] };
  const APP = { menunggu: ['Menunggu', 'warn'], disetujui: ['Disetujui', ''], ditolak: ['Ditolak', 'bad'] };
  const chip = (map, key) => { const [label, cls] = map[key] || [key ?? '-', 'mute']; return h('span', { class: `chip ${cls}` }, label); };

  // ---------- sesi & API ----------
  const store = {
    get: () => { try { return JSON.parse(sessionStorage.getItem('eh_admin') || 'null'); } catch { return null; } },
    set: (v) => sessionStorage.setItem('eh_admin', JSON.stringify(v)),
    clear: () => sessionStorage.removeItem('eh_admin'),
  };

  async function raw(method, path, body, token) {
    let res;
    try {
      res = await fetch(API + path, {
        method,
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { const e = new Error('Tidak dapat terhubung ke server'); e.status = 0; throw e; }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const m = data && data.message;
      const e = new Error(Array.isArray(m) ? m.join(', ') : m || 'Terjadi kesalahan');
      e.status = res.status; throw e;
    }
    return data;
  }

  async function api(method, path, body) {
    const s = store.get();
    if (!s) throw Object.assign(new Error('Sesi berakhir'), { status: 401 });
    try { return await raw(method, path, body, s.access); }
    catch (e) {
      if (e.status !== 401) throw e;
      try { // access token kedaluwarsa: tukar dengan refresh token, lalu ulangi sekali
        const r = await raw('POST', '/auth/refresh', { refreshToken: s.refresh });
        store.set({ ...s, access: r.accessToken, refresh: r.refreshToken });
        return await raw(method, path, body, r.accessToken);
      } catch { logout('Sesi berakhir, silakan masuk lagi.'); throw e; }
    }
  }

  function logout(message) { store.clear(); renderLogin(message); }

  // ---------- dialog ----------
  function ask({ title, text, input, confirm = 'Ya', danger = false }) {
    return new Promise((resolve) => {
      const dlg = document.getElementById('dlg');
      const ta = input ? h('textarea', { placeholder: input, maxlength: '500', 'aria-label': input }) : null;
      let result = { ok: false };
      const done = (ok) => { result = { ok, value: ta ? ta.value.trim() : '' }; dlg.close(); };
      dlg.replaceChildren(
        h('h3', {}, title), text ? h('p', {}, text) : null, ta,
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => done(false) }, 'Batal'),
          h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onclick: () => done(true) }, confirm)));
      dlg.addEventListener('close', () => resolve(result), { once: true });
      dlg.showModal();
    });
  }

  // ---------- login ----------
  function renderLogin(message) {
    const err = h('div', { class: 'error hidden', role: 'alert' });
    if (message) { err.textContent = message; err.classList.remove('hidden'); }
    const email = h('input', { type: 'email', required: true, autocomplete: 'username', value: '' });
    const pass = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
    const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Masuk');
    const form = h('form', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        btn.disabled = true; err.classList.add('hidden');
        try {
          const r = await raw('POST', '/auth/login', { email: email.value.trim().toLowerCase(), password: pass.value });
          if (r.user.role !== 'admin') throw new Error('Akun ini bukan admin');
          store.set({ access: r.accessToken, refresh: r.refreshToken, user: r.user });
          start();
        } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); btn.disabled = false; }
      },
    }, err,
      h('label', { class: 'field' }, 'Email', email),
      h('label', { class: 'field' }, 'Kata sandi', pass), btn);
    app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'login-card' },
      h('div', { class: 'brand' }, h('span', { class: 'logo' }, 'E'), 'EcoHome Admin'),
      h('h1', {}, 'Masuk admin'), h('p', { class: 'sub' }, 'Khusus pengelola EcoHome.'), form,
      h('p', { class: 'small', style: 'margin:16px 0 0;text-align:center' }, h('a', { href: '/' }, '← Kembali ke beranda')))));
    email.focus();
  }

  // ---------- kerangka ----------
  const TABS = [
    ['ringkasan', 'Ringkasan'], ['pengajuan', 'Pengajuan penjual'], ['pengguna', 'Pengguna'],
    ['produk', 'Produk'], ['pesanan', 'Pesanan'], ['pencairan', 'Pencairan'], ['feedback', 'Feedback'],
  ];
  let pendingBadge = 0;

  function shell() {
    const s = store.get();
    const nav = h('nav', { class: 'tabs', 'aria-label': 'Menu admin' }, TABS.map(([id, label]) =>
      h('a', { href: `#/${id}`, 'data-tab': id }, label, id === 'pengajuan' && pendingBadge ? h('span', { class: 'count' }, pendingBadge) : null)));
    const main = h('main', { id: 'main' });
    app.replaceChildren(
      h('header', { class: 'top' },
        h('div', { class: 'top-in' }, h('div', { class: 'brand' }, h('span', { class: 'logo' }, 'E'), 'EcoHome Admin'),
          h('span', { class: 'spacer' }), h('span', { class: 'who' }, s.user.email),
          h('button', { class: 'btn small', type: 'button', onclick: () => logout() }, 'Keluar')), nav),
      main);
    return main;
  }

  function setBadge(n) {
    pendingBadge = n;
    const a = document.querySelector('a[data-tab="pengajuan"]');
    if (!a) return;
    a.querySelector('.count')?.remove();
    if (n) a.append(h('span', { class: 'count' }, n));
  }

  async function refreshBadge() {
    try { setBadge((await api('GET', '/admin/stats')).pendingApplications); } catch { /* badge hanya pelengkap */ }
  }

  async function route() {
    if (!store.get()) return renderLogin();
    const id = (location.hash.replace('#/', '') || 'ringkasan').split('?')[0];
    const page = PAGES[id] ? id : 'ringkasan';
    if (!document.getElementById('main')) shell();
    document.querySelectorAll('nav.tabs a').forEach((a) => { if (a.dataset.tab === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const main = document.getElementById('main');
    main.replaceChildren(h('p', { class: 'mute' }, 'Memuat…'));
    try { main.replaceChildren(await PAGES[page]()); }
    catch (e) { if (store.get()) main.replaceChildren(h('div', { class: 'error' }, e.message)); }
  }

  function start() {
    pendingBadge = 0; shell();
    if (location.hash) route(); else location.hash = '#/ringkasan'; // hashchange memanggil route()
    refreshBadge();
  }

  // ---------- komponen daftar ----------
  function listPage({ title, path, tools = [], head, row, empty = 'Tidak ada data.', limit = 20 }) {
    const state = { offset: 0, q: '', filters: {} };
    const body = h('div');
    const filterEls = [];
    const toolEls = tools.map((t) => {
      if (t.type === 'search') {
        let timer;
        const i = h('input', { type: 'search', placeholder: t.placeholder || 'Cari…', 'aria-label': 'Cari', oninput: () => { clearTimeout(timer); timer = setTimeout(() => { state.q = i.value.trim(); state.offset = 0; load(); }, 300); } });
        return i;
      }
      const sel = h('select', { 'aria-label': t.label, onchange: () => { state.filters[t.key] = sel.value; state.offset = 0; load(); } },
        t.options.map(([v, l]) => h('option', { value: v }, l)));
      filterEls.push(sel); return sel;
    });

    async function load() {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(state.offset) });
      if (state.q) qs.set('q', state.q);
      for (const [k, v] of Object.entries(state.filters)) if (v) qs.set(k, v);
      body.replaceChildren(h('p', { class: 'mute' }, 'Memuat…'));
      try {
        const data = await api('GET', `${path}?${qs}`);
        if (!data.items.length) return body.replaceChildren(h('div', { class: 'card empty' }, empty));
        const from = state.offset + 1, to = state.offset + data.items.length;
        body.replaceChildren(
          h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((c) => h('th', { class: c.startsWith('#') ? 'num' : '' }, c.replace(/^#/, ''))))),
            h('tbody', {}, data.items.map((it) => row(it, load))))),
          h('div', { class: 'pager' }, `${from}–${to} dari ${data.total}`,
            h('button', { class: 'btn small', disabled: state.offset === 0, onclick: () => { state.offset = Math.max(0, state.offset - limit); load(); } }, 'Sebelumnya'),
            h('button', { class: 'btn small', disabled: to >= data.total, onclick: () => { state.offset += limit; load(); } }, 'Berikutnya')));
      } catch (e) { body.replaceChildren(h('div', { class: 'error' }, e.message)); }
    }
    tools.forEach((t) => { if (t.type === 'select') state.filters[t.key] = t.options[0][0]; });
    load();
    return h('div', {}, h('div', { class: 'page-head' }, h('h2', {}, title), h('div', { class: 'tools' }, toolEls)), body);
  }

  // ---------- halaman ----------
  const PAGES = {
    async ringkasan() {
      const s = await api('GET', '/admin/stats');
      setBadge(s.pendingApplications);
      const stat = (k, v, n) => h('div', { class: 'card stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), n ? h('div', { class: 'n' }, n) : null);
      const max = Math.max(1, ...s.daily.map((d) => d.gmv));
      return h('div', {},
        h('div', { class: 'page-head' }, h('h2', {}, 'Ringkasan')),
        h('div', { class: 'grid' },
          stat('Pengguna', s.users.total, `${s.users.pembeli} pembeli · ${s.users.penjual} penjual · ${s.users.admin} admin`),
          stat('Produk tayang', s.products.listed, `dari ${s.products.total} produk`),
          stat('Pesanan', s.orders.total),
          stat('Omzet (selesai)', rupiah(s.revenue), 'termasuk ongkir'),
          stat('Pengajuan menunggu', s.pendingApplications)),
        h('section', { class: 'block' }, h('h3', {}, 'Pesanan per status'),
          h('div', { class: 'chips' }, Object.entries(ORDER).map(([k]) => h('span', { class: 'card small' }, chip(ORDER, k), ' ', h('b', {}, s.orders.byStatus[k] ?? 0))))),
        h('section', { class: 'block' }, h('h3', {}, 'Nilai pesanan 7 hari terakhir (tanpa yang dibatalkan)'),
          h('div', { class: 'card' }, s.daily.length ? h('div', { class: 'bars' }, s.daily.map((d) =>
            h('div', { class: 'bar', title: `${d.date}: ${d.orders} pesanan, ${rupiah(d.gmv)}` }, h('span', {}, d.gmv ? rupiah(d.gmv).replace('Rp ', '') : ''),
              h('i', { style: `height:${Math.round((d.gmv / max) * 100)}%` }), h('b', {}, d.date.slice(5))))) : h('p', { class: 'mute' }, 'Belum ada pesanan dalam 7 hari terakhir.'))),
        h('section', { class: 'block' }, h('h3', {}, 'Perlu refund manual'),
          s.needRefund.length
            ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Pesanan', 'Penerima', '#Jumlah', 'Tanggal'].map((c) => h('th', { class: c[0] === '#' ? 'num' : '' }, c.replace('#', ''))))),
              h('tbody', {}, s.needRefund.map((r) => h('tr', {}, h('td', {}, r.id), h('td', {}, r.recipient), h('td', { class: 'num' }, rupiah(r.total)), h('td', {}, tgl(r.createdAt)))))))
            : h('div', { class: 'card mute small' }, 'Tidak ada. (Pesanan yang dibatalkan setelah pembayarannya masuk akan muncul di sini; refund dilakukan lewat dashboard Midtrans.)')));
    },

    async pengajuan() {
      const wrap = h('div'); let filter = 'menunggu';
      const sel = h('select', { 'aria-label': 'Status', onchange: () => { filter = sel.value; load(); } },
        [['menunggu', 'Menunggu'], ['disetujui', 'Disetujui'], ['ditolak', 'Ditolak'], ['', 'Semua']].map(([v, l]) => h('option', { value: v }, l)));
      const list = h('div', { class: 'apps' });

      async function decide(a, approve) {
        const r = await ask(approve
          ? { title: 'Setujui pengajuan?', text: `${a.storeName} (${a.email}) akan menjadi penjual dan bisa menjual produk.`, confirm: 'Setujui' }
          : { title: 'Tolak pengajuan?', text: 'Tulis alasan agar pemohon tahu apa yang perlu dilengkapi.', input: 'Alasan penolakan (opsional)', confirm: 'Tolak', danger: true });
        if (!r.ok) return;
        try {
          await api('PATCH', `/admin/seller-applications/${a.id}/decision`, { approve, note: r.value || undefined });
          toast(approve ? 'Pengajuan disetujui' : 'Pengajuan ditolak');
          await load(); refreshBadge();
        } catch (e) { toast(e.message); }
      }

      async function load() {
        list.replaceChildren(h('p', { class: 'mute' }, 'Memuat…'));
        try {
          const items = await api('GET', `/admin/seller-applications${filter ? `?status=${filter}` : ''}`);
          if (!items.length) return list.replaceChildren(h('div', { class: 'card empty' }, 'Tidak ada pengajuan.'));
          list.replaceChildren(...items.map((a) => h('article', { class: 'card' },
            h('div', { class: 'app-head' }, h('h3', {}, a.storeName), chip(APP, a.status)),
            h('dl', { class: 'kv' },
              h('dt', {}, 'Pemohon'), h('dd', {}, a.email), h('dt', {}, 'Jenis produk'), h('dd', {}, a.productTypes.join(', ')),
              h('dt', {}, 'Sumber produk'), h('dd', {}, a.source), h('dt', {}, 'Lokasi'), h('dd', {}, `${a.address}, ${a.city}`),
              h('dt', {}, 'Telepon'), h('dd', {}, a.phone), h('dt', {}, 'Deskripsi'), h('dd', {}, a.description),
              h('dt', {}, 'Diajukan'), h('dd', {}, tgl(a.submittedAt)),
              a.rejectionNote ? [h('dt', {}, 'Catatan'), h('dd', {}, a.rejectionNote)] : null),
            a.status === 'menunggu' ? h('div', { class: 'actions' },
              h('button', { class: 'btn primary', onclick: () => decide(a, true) }, 'Setujui'),
              h('button', { class: 'btn danger', onclick: () => decide(a, false) }, 'Tolak')) : null)));
        } catch (e) { list.replaceChildren(h('div', { class: 'error' }, e.message)); }
      }
      load();
      return h('div', {}, h('div', { class: 'page-head' }, h('h2', {}, 'Pengajuan penjual'), h('div', { class: 'tools' }, sel)), list);
    },

    async pengguna() {
      return listPage({
        title: 'Pengguna', path: '/admin/users', empty: 'Tidak ada pengguna.',
        tools: [{ type: 'search', placeholder: 'Cari nama / email' },
          { type: 'select', key: 'role', label: 'Peran', options: [['', 'Semua peran'], ['pembeli', 'Pembeli'], ['penjual', 'Penjual'], ['admin', 'Admin']] }],
        head: ['Nama', 'Email', 'Peran', 'Telepon', 'Terdaftar'],
        row: (u) => h('tr', {}, h('td', {}, u.name), h('td', {}, u.email),
          h('td', {}, h('span', { class: `chip ${u.role === 'admin' ? 'info' : u.role === 'penjual' ? '' : 'mute'}` }, u.role)),
          h('td', {}, u.phone || '-'), h('td', {}, tgl(u.createdAt))),
      });
    },

    async pencairan() {
      const [due, hist] = await Promise.all([api('GET', '/admin/payouts/due'), api('GET', '/admin/payouts')]);
      const c = due.config;
      async function pay(it) {
        if (!it.bank) return toast('Penjual belum mengisi rekening bank.');
        if (!it.available) return toast('Belum ada saldo yang bisa dicairkan.');
        const r = await ask({
          title: `Tandai sudah ditransfer: ${it.storeName}`,
          text: `Pastikan kamu SUDAH transfer ${rupiah(it.available)} ke ${it.bank.bankName} ${it.bank.accountNumber} a.n. ${it.bank.accountName}. Kolom di bawah: nomor referensi transfer (opsional).`,
          input: 'Nomor referensi transfer', confirm: 'Sudah ditransfer',
        });
        if (!r.ok) return;
        try {
          await api('POST', '/admin/payouts', { sellerId: it.sellerId, amount: it.available, reference: r.value || undefined });
          toast('Pencairan dicatat.');
          route();
        } catch (e) { toast(e.message); }
      }
      const dueBlock = due.items.length
        ? h('div', { class: 'table-wrap' }, h('table', {},
            h('thead', {}, h('tr', {}, ['Toko', 'Rekening', '#Bisa dicairkan', '#Masih ditahan', ''].map((x) => h('th', { class: x[0] === '#' ? 'num' : '' }, x.replace('#', ''))))),
            h('tbody', {}, due.items.map((it) => h('tr', {},
              h('td', {}, h('strong', {}, it.storeName), h('div', { class: 'small mute' }, it.email)),
              h('td', {}, it.bank ? `${it.bank.bankName} ${it.bank.accountNumber} (${it.bank.accountName})` : h('span', { class: 'chip warn' }, 'Belum isi rekening')),
              h('td', { class: 'num' }, rupiah(it.available)),
              h('td', { class: 'num' }, rupiah(it.pending)),
              h('td', {}, it.available > 0 && it.bank
                ? h('button', { class: 'btn primary', onclick: () => pay(it) }, 'Tandai sudah ditransfer') : null))))))
        : h('div', { class: 'card empty' }, 'Belum ada saldo penjual yang menunggu dicairkan.');
      const histBlock = hist.length
        ? h('div', { class: 'table-wrap' }, h('table', {},
            h('thead', {}, h('tr', {}, ['Tanggal', 'Penjual', 'Rekening', '#Jumlah', 'Referensi', 'Oleh'].map((x) => h('th', { class: x[0] === '#' ? 'num' : '' }, x.replace('#', ''))))),
            h('tbody', {}, hist.map((p) => h('tr', {}, h('td', {}, tgl(p.createdAt)), h('td', {}, p.sellerName, h('div', { class: 'small mute' }, p.sellerEmail)),
              h('td', {}, `${p.bankName} ${p.accountNumber}`), h('td', { class: 'num' }, rupiah(p.amount)), h('td', {}, p.reference || '-'), h('td', {}, p.paidBy || '-'))))))
        : h('div', { class: 'card empty' }, 'Belum ada riwayat pencairan.');
      return h('div', {},
        h('div', { class: 'page-head' }, h('h2', {}, 'Pencairan dana penjual')),
        h('p', { class: 'mute' }, `Komisi ${c.commissionPercent}% · saldo cair ${c.holdDays} hari setelah pesanan Selesai · minimum ${rupiah(c.minAmount)}. Transfer dilakukan manual lewat bank/e-banking, lalu catat di sini.`),
        dueBlock, h('h3', { style: 'margin-top:28px' }, 'Riwayat pencairan'), histBlock);
    },

    async produk() {
      return listPage({
        title: 'Produk', path: '/admin/products', empty: 'Tidak ada produk.',
        tools: [{ type: 'search', placeholder: 'Cari produk / toko' },
          { type: 'select', key: 'status', label: 'Status', options: [['', 'Semua'], ['listed', 'Tayang'], ['inactive', 'Nonaktif'], ['empty', 'Stok habis']] }],
        head: ['Produk', 'Toko', '#Harga', '#Stok', 'Status', ''],
        row: (p, reload) => h('tr', {},
          h('td', {}, h('b', {}, p.name), h('div', { class: 'mute small' }, `${p.category} · ${p.unit}`)),
          h('td', {}, p.seller, h('div', { class: 'mute small' }, p.ownerEmail || '(tanpa pemilik)')),
          h('td', { class: 'num' }, rupiah(p.price)), h('td', { class: 'num' }, p.stock),
          h('td', {}, p.isListed ? h('span', { class: 'chip' }, 'Tayang') : p.isActive ? h('span', { class: 'chip warn' }, 'Stok habis') : h('span', { class: 'chip bad' }, 'Nonaktif')),
          h('td', {}, h('button', { class: `btn small ${p.isActive ? 'danger' : ''}`, onclick: async () => {
            const r = await ask({ title: p.isActive ? 'Nonaktifkan produk?' : 'Aktifkan produk?', text: p.isActive ? `"${p.name}" akan hilang dari marketplace.` : `"${p.name}" akan tampil lagi bila stok tersedia.`, confirm: p.isActive ? 'Nonaktifkan' : 'Aktifkan', danger: p.isActive });
            if (!r.ok) return;
            try { await api('PATCH', `/admin/products/${encodeURIComponent(p.id)}/active`, { isActive: !p.isActive }); toast('Produk diperbarui'); reload(); } catch (e) { toast(e.message); }
          } }, p.isActive ? 'Nonaktifkan' : 'Aktifkan'),
            ' ',
            h('button', { class: 'btn small danger', onclick: async () => {
              const r = await ask({ title: 'Hapus produk permanen?', text: `"${p.name}" akan dihapus selamanya beserta ulasannya. Riwayat pesanan tetap tersimpan. Tindakan ini tidak bisa dibatalkan.`, confirm: 'Hapus', danger: true });
              if (!r.ok) return;
              try { await api('DELETE', `/admin/products/${encodeURIComponent(p.id)}`); toast('Produk dihapus'); reload(); } catch (e) { toast(e.message); }
            } }, 'Hapus'))),
      });
    },

    async pesanan() {
      return listPage({
        title: 'Pesanan', path: '/admin/orders', empty: 'Tidak ada pesanan.',
        tools: [{ type: 'select', key: 'status', label: 'Status', options: [['', 'Semua status'], ...Object.entries(ORDER).map(([k, v]) => [k, v[0]])] }],
        head: ['Pesanan', 'Pembeli', '#Total', 'Status', 'Pembayaran'],
        row: (o) => h('tr', {},
          h('td', {}, h('b', {}, o.id), h('div', { class: 'mute small' }, tgl(o.date)),
            h('details', {}, h('summary', {}, `${o.itemCount} barang`), h('ul', { class: 'lines small' }, o.lines.map((l) => h('li', {}, `${l.qty} × ${l.name} (${rupiah(l.price)})`))))),
          h('td', {}, o.address.recipient, h('div', { class: 'mute small' }, o.ownerEmail)),
          h('td', { class: 'num' }, rupiah(o.total), h('div', { class: 'mute small' }, `ongkir ${rupiah(o.shipping)}`)),
          h('td', {}, chip(ORDER, o.status)),
          h('td', {}, h('div', {}, { transferBank: 'Transfer bank', eWallet: 'E-wallet', qris: 'QRIS', cod: 'COD' }[o.method] || o.method), o.paymentStatus ? chip(PAY, o.paymentStatus) : h('span', { class: 'mute small' }, o.method === 'cod' ? 'bayar di tempat' : '-'))),
      });
    },

    async feedback() {
      const wrap = h('div', { class: 'fb' });
      const page = listPage({
        title: 'Feedback', path: '/admin/feedback', empty: 'Belum ada feedback.',
        head: ['Pengirim', 'Nilai', 'Kategori', 'Pesan', 'Waktu'],
        row: (f) => h('tr', {}, h('td', {}, f.email || h('span', { class: 'mute' }, 'Tamu')),
          h('td', {}, h('span', { class: 'stars', 'aria-label': `${f.rating} dari 5` }, '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating))),
          h('td', {}, h('span', { class: 'chip mute' }, f.category)), h('td', {}, f.message), h('td', {}, tgl(f.createdAt))),
      });
      wrap.append(page); return wrap;
    },
  };

  window.addEventListener('hashchange', route);
  if (store.get()) start(); else renderLogin();
})();