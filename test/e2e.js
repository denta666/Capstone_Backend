/* E2E terhadap API yang sedang berjalan + Postgres sungguhan.
 * BASE=http://localhost:3111/api/v1  BASE_MIDTRANS=http://localhost:3112/api/v1 (opsional)
 * DB_URL=postgres://... (untuk memanipulasi expires_at) MIDTRANS_SERVER_KEY=... */
const crypto = require('crypto');
const { Client } = require('pg');

const BASE = process.env.BASE || 'http://localhost:3111/api/v1';
const BASE_MID = process.env.BASE_MIDTRANS;
const KEY = process.env.MIDTRANS_SERVER_KEY || '';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✔', m); } else { fail++; console.log('  ✘ FAIL:', m); } };
const section = (t) => console.log(`\n# ${t}`);

async function call(method, path, { token, body, base = BASE, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload = raw;
  if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch(base + path, { method, headers, body: payload });
  let json = null; try { json = await r.json(); } catch {}
  return { s: r.status, j: json };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const addr = { recipient: 'Budi Tester', phone: '081234567890', address: 'Jl. Mawar 1', city: 'Kota Semarang' };

(async () => {
  if (!process.env.DB_URL || !process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    console.error('Set DB_URL, ADMIN_EMAIL, ADMIN_PASSWORD (admin harus sudah di-seed, dan SEED_DEMO_DATA=true). Lihat README.');
    process.exit(2);
  }
  const db = new Client({ connectionString: process.env.DB_URL });
  await db.connect();
  const stock = async (id) => (await db.query('select stock from products where id=$1', [id])).rows[0].stock;
  const email = `tester${Date.now()}@mail.com`;

  section('Auth');
  let r = await call('POST', '/auth/register', { body: { name: 'Budi Tester', email, password: 'rahasia123', phone: '081234567890' } });
  ok(r.s === 201 && r.j.accessToken && r.j.refreshToken && r.j.user.role === 'pembeli', 'register -> pembeli + token');
  ok(!JSON.stringify(r.j).includes('passwordHash') && !JSON.stringify(r.j).includes('password_hash'), 'respons tidak membocorkan hash');
  const buyer = r.j.accessToken;
  let buyerRefresh = r.j.refreshToken;
  r = await call('POST', '/auth/register', { body: { name: 'X', email, password: 'rahasia123' } });
  ok(r.s === 409 || r.s === 400, 'email duplikat ditolak');
  const raceEmail = `race${Date.now()}@mail.com`;
  const raceResults = await Promise.all([
    call('POST', '/auth/register', { body: { name: 'Race A', email: raceEmail, password: 'rahasia123' } }),
    call('POST', '/auth/register', { body: { name: 'Race B', email: raceEmail, password: 'rahasia123' } }),
  ]);
  ok(raceResults.filter((x) => x.s === 201).length === 1 && raceResults.some((x) => x.s === 409), 'registrasi paralel email sama hanya membuat satu akun');
  r = await call('POST', '/auth/register', { body: { name: 'Budi', email: 'a@b.co', password: 'pendek' } });
  ok(r.s === 400, 'kata sandi < 8 ditolak');
  r = await call('POST', '/auth/register', { body: { name: 'Budi', email: 'z@b.co', password: 'rahasia123', role: 'admin' } });
  ok(r.s === 400, 'field tak dikenal (role) ditolak - tidak bisa mendaftar jadi admin');
  r = await call('POST', '/auth/login', { body: { email, password: 'salah-salah' } });
  ok(r.s === 401, 'login salah -> 401');
  r = await call('GET', '/auth/me');
  ok(r.s === 401, '/auth/me tanpa token -> 401');
  r = await call('GET', '/auth/me', { token: buyer });
  ok(r.s === 200 && r.j.email === email, '/auth/me dengan token');
  r = await call('POST', '/auth/refresh', { body: { refreshToken: buyerRefresh } });
  ok(r.s === 200 && r.j.accessToken, 'refresh token menghasilkan access token baru');
  buyerRefresh = r.j.refreshToken;
  r = await call('POST', '/auth/refresh', { body: { refreshToken: buyer } });
  ok(r.s === 401, 'access token tidak bisa dipakai sebagai refresh token');

  const replaySession = (await call('POST', '/auth/login', { body: { email, password: 'rahasia123' } })).j;
  const oldRefresh = replaySession.refreshToken;
  r = await call('POST', '/auth/refresh', { body: { refreshToken: oldRefresh } });
  ok(r.s === 200 && r.j.refreshToken !== oldRefresh, 'refresh merotasi refresh token');
  const currentRefresh = r.j.refreshToken;
  r = await call('POST', '/auth/refresh', { body: { refreshToken: oldRefresh } });
  ok(r.s === 401, 'refresh token yang sudah dipakai ditolak sebagai replay');
  r = await call('POST', '/auth/refresh', { body: { refreshToken: currentRefresh } });
  ok(r.s === 401, 'replay mencabut sesi refresh terkait');

  const logoutSession = (await call('POST', '/auth/login', { body: { email, password: 'rahasia123' } })).j;
  r = await call('POST', '/auth/logout', { token: logoutSession.accessToken });
  ok(r.s === 204, 'logout mencabut sesi di server');
  r = await call('GET', '/auth/me', { token: logoutSession.accessToken });
  ok(r.s === 401, 'access token tidak berlaku setelah logout');
  r = await call('POST', '/auth/refresh', { body: { refreshToken: logoutSession.refreshToken } });
  ok(r.s === 401, 'refresh token tidak berlaku setelah logout');
  r = await call('PATCH', '/auth/me', { token: buyer, body: { name: 'Budi Tester', phone: '081234567890', address: 'Jl. Baru 2' } });
  ok(r.s === 200 && r.j.address === 'Jl. Baru 2', 'update profil');

  section('Panduan produksi');
  r = await call('GET', '/guides');
  ok(r.s === 200 && r.j.some((g) => g.id === 'compost' && g.steps.length >= 1), 'panduan publik tersedia dari backend');

  section('Produk (publik)');
  r = await call('GET', '/products');
  ok(r.s === 200 && r.j.total >= 8, `daftar produk (${r.j.total})`);
  const p1 = r.j.items.find((p) => p.id === 'p1');
  ok(p1 && p1.ownerEmail === 'mitra@ecohome.id' && p1.seller === 'Mitra Demo' && typeof p1.rating === 'number', 'bentuk produk cocok dengan model Flutter (rating number, ownerEmail)');
  r = await call('GET', '/products?category=Kompos');
  ok(r.j.items.every((p) => p.category === 'Kompos') && r.j.items.length >= 1, 'filter kategori');
  r = await call('GET', '/products?q=kompos');
  ok(r.j.items.length >= 2, 'pencarian teks');
  r = await call('GET', "/products?q=%25%27%3B--");
  ok(r.s === 200 && r.j.items.length === 0, 'karakter khusus di pencarian aman');
  r = await call('GET', '/products?category=Hacker');
  ok(r.s === 400, 'kategori tak valid ditolak');
  r = await call('GET', '/products/categories'); ok(r.j.length === 1 && r.j[0] === 'Kompos', 'kategori (hanya Kompos)');
  r = await call('GET', '/products/p1/reviews'); ok(r.s === 200 && r.j.length >= 2 && /^Rina W\.$/.test(r.j[r.j.length - 1].authorName || '') || r.j.some((x) => x.authorName === 'Rina W.'), 'ulasan, nama disamarkan');

  section('Checkout & stok');
  r = await call('GET', '/orders'); ok(r.s === 401, 'orders butuh login');
  const s4 = await stock('p4'), s1 = await stock('p1');
  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p4', qty: 2 }, { productId: 'p1', qty: 1 }], courier: 'Reguler', method: 'transferBank', ...addr, price: 1, total: 1 } });
  ok(r.s === 400, 'klien tidak boleh mengirim price/total');
  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p4', qty: 2 }, { productId: 'p1', qty: 1 }], courier: 'Reguler', method: 'transferBank', ...addr } });
  ok(r.s === 201, 'buat pesanan online');
  const o1 = r.j;
  ok(o1.status === 'menungguPembayaran', 'status awal menungguPembayaran');
  ok(o1.subtotal === 70000 * 2 + 45000 && o1.shipping === 10000 && o1.total === 195000, `total dihitung server dari DB (${o1.total})`);
  ok((await stock('p4')) === s4 - 2 && (await stock('p1')) === s1 - 1, 'stok langsung berkurang saat checkout');
  const sellerLogin = (await call('POST', '/auth/login', { body: { email: 'mitra@ecohome.id', password: 'mitra1234' } })).j;
  const seller = sellerLogin.accessToken;
  r = await call('GET', '/seller/orders', { token: seller });
  ok(!r.j.some((o) => o.orderId === o1.id), 'penjual belum melihat pesanan yang belum dibayar');
  r = await call('POST', `/orders/${o1.id}/payment`, { token: buyer });
  ok(r.s === 200 && r.j.token === `SIMULASI-${o1.id}`, 'sesi pembayaran (mock) dibuat');
  const tok1 = r.j.token;
  r = await call('POST', `/orders/${o1.id}/payment`, { token: buyer });
  ok(r.j.token === tok1, 'sesi pembayaran idempoten');
  const other = (await call('POST', '/auth/register', { body: { name: 'Orang Lain', email: `o${Date.now()}@mail.com`, password: 'rahasia123' } })).j.accessToken;
  r = await call('GET', `/orders/${o1.id}`, { token: other }); ok(r.s === 404, 'pesanan orang lain -> 404');
  r = await call('POST', `/orders/${o1.id}/payment/simulate`, { token: other, body: { result: 'settlement' } }); ok(r.s === 404, 'orang lain tidak bisa menandai lunas');
  r = await call('POST', `/orders/${o1.id}/payment/simulate`, { token: buyer, body: { result: 'settlement' } });
  ok(r.s === 200 && r.j.status === 'diproses', 'settlement -> diproses');
  r = await call('POST', `/orders/${o1.id}/payment/simulate`, { token: buyer, body: { result: 'settlement' } });
  ok(r.s === 200 && r.j.status === 'diproses', 'settlement berulang idempoten');
  r = await call('POST', `/orders/${o1.id}/cancel`, { token: buyer }); ok(r.s === 409, 'pesanan yang sudah dibayar tidak bisa dibatalkan pembeli');

  section('Penjual');
  r = await call('GET', '/seller/orders', { token: seller });
  const so = r.j.find((o) => o.orderId === o1.id);
  ok(so && so.status === 'baru' && so.lines.length === 2 && so.lines.some((l) => l.name === 'Kompos Organik Premium'), 'pesanan masuk ke penjual pemilik p1 sebagai "baru"');
  ok(so.buyerName === 'Budi Tester' && so.shipping === 10000 && so.subtotal === 70000 * 2 + 45000 && so.total === 195000, 'bentuk SellerOrder (buyerName, shipping, total)');
  r = await call('GET', '/seller/orders', { token: buyer }); ok(r.s === 403, 'pembeli tidak bisa akses /seller');
  r = await call('PATCH', `/seller/orders/${so.id}/status`, { token: seller, body: { status: 'selesai' } }); ok(r.s === 409, 'tidak boleh loncat baru -> selesai');
  for (const st of ['diproses', 'dikirim']) {
    r = await call('PATCH', `/seller/orders/${so.id}/status`, { token: seller, body: { status: st } });
    ok(r.s === 200 && r.j.status === st, `penjual: -> ${st}`);
  }
  r = await call('GET', `/orders/${o1.id}`, { token: buyer }); ok(r.j.status === 'dikirim', 'status pesanan pembeli ikut "dikirim"');
  r = await call('PATCH', `/seller/orders/${so.id}/status`, { token: seller, body: { status: 'dibatalkan' } }); ok(r.s === 409, 'sudah dikirim tidak bisa dibatalkan');
  r = await call('PATCH', `/seller/orders/${so.id}/status`, { token: seller, body: { status: 'selesai' } }); ok(r.s === 200, 'penjual: -> selesai');
  r = await call('GET', `/orders/${o1.id}`, { token: buyer }); ok(r.j.status === 'selesai', 'pesanan pembeli "selesai"');
  r = await call('GET', '/seller/report?days=30', { token: seller });
  ok(r.s === 200 && r.j.revenue >= 45000 && r.j.completedOrders >= 1 && r.j.daily.length === 7, `laporan penjual (pendapatan ${r.j.revenue})`);

  section('Ulasan');
  r = await call('POST', '/products/p1/reviews', { token: buyer, body: { orderId: o1.id, rating: 5, comment: 'Mantap' } });
  ok(r.s === 201 && r.j.authorName === 'Budi T.', 'ulasan dibuat, nama disamarkan');
  r = await call('POST', '/products/p1/reviews', { token: buyer, body: { orderId: o1.id, rating: 4, comment: 'Lagi' } }); ok(r.s === 409, 'ulasan ganda ditolak');
  r = await call('POST', '/products/p1/reviews', { token: other, body: { orderId: o1.id, rating: 5 } }); ok(r.s === 404, 'bukan pembeli pesanan itu -> ditolak');
  r = await call('POST', '/products/p5/reviews', { token: buyer, body: { orderId: o1.id, rating: 5 } }); ok(r.s === 403, 'produk yang tidak ada di pesanan -> ditolak');
  r = await call('POST', '/products/p1/reviews', { token: buyer, body: { orderId: o1.id, rating: 9 } }); ok(r.s === 400, 'rating 9 ditolak');
  r = await call('GET', '/products/p1'); ok(r.j.reviews === 127 && Math.abs(r.j.rating - (4.8 * 126 + 5) / 127) < 0.01, `rating rata-rata diperbarui (${r.j.rating}, ${r.j.reviews} ulasan)`);

  section('Stok: batas, pembatalan, balapan');
  const s7 = await stock('p7');
  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p7', qty: s7 + 1 }], courier: 'Ekonomi', method: 'cod', ...addr } });
  ok(r.s === 409 && (await stock('p7')) === s7, 'melebihi stok -> 409, stok tidak berubah');
  r = await call('POST', '/orders', { token: seller, body: { items: [{ productId: 'p1', qty: 1 }], courier: 'Ekonomi', method: 'cod', ...addr } });
  ok(r.s === 400, 'tidak bisa membeli produk sendiri');
  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p7', qty: 1 }], courier: 'Reguler', method: 'cod', recipient: 'Budi', phone: '081234567890' } });
  ok(r.s === 400, 'pengiriman tanpa alamat ditolak');
  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p7', qty: 1 }], courier: 'Ambil sendiri', method: 'cod', recipient: 'Budi', phone: '081234567890' } });
  ok(r.s === 201 && r.j.shipping === 0 && r.j.status === 'diproses', 'ambil sendiri + COD: tanpa alamat, ongkir 0, langsung diproses');
  const codOrder = r.j;
  r = await call('GET', '/seller/orders', { token: seller }); // p7 tak berpemilik
  r = await call('POST', `/orders/${codOrder.id}/cancel`, { token: buyer });
  ok(r.s === 200 && r.j.status === 'dibatalkan' && (await stock('p7')) === s7, 'batal COD sebelum diproses -> stok kembali');
  r = await call('POST', `/orders/${codOrder.id}/cancel`, { token: buyer }); ok(r.s === 409, 'batal dua kali ditolak (stok tidak dobel kembali)');
  ok((await stock('p7')) === s7, 'stok tetap benar setelah batal ganda');

  const before = await stock('p7');
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p7', qty: 4 }], courier: 'Reguler', method: 'cod', ...addr } })));
  const won = results.filter((x) => x.s === 201).length;
  const expected = Math.floor(before / 4);
  ok(won === expected, `8 checkout paralel, stok ${before}, qty 4 -> tepat ${expected} berhasil (dapat ${won})`);
  ok((await stock('p7')) === before - won * 4 && (await stock('p7')) >= 0, `stok akhir benar & tidak negatif (${await stock('p7')})`);

  section('Pembayaran gagal / kedaluwarsa');
  const s5 = await stock('p5');
  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p5', qty: 3 }], courier: 'Kilat', method: 'qris', ...addr } });
  const o2 = r.j; ok(o2.total === 25000 * 3 + 20000, 'ongkir Kilat dari server');
  await call('POST', `/orders/${o2.id}/payment`, { token: buyer });
  r = await call('POST', `/orders/${o2.id}/payment/simulate`, { token: buyer, body: { result: 'expired' } });
  ok(r.j.status === 'dibatalkan' && (await stock('p5')) === s5, 'expire -> dibatalkan, stok kembali');
  r = await call('POST', `/orders/${o2.id}/payment`, { token: buyer }); ok(r.s === 409, 'pesanan batal tidak bisa dibayar lagi');

  r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p5', qty: 2 }], courier: 'Reguler', method: 'eWallet', ...addr } });
  const o3 = r.j; await call('POST', `/orders/${o3.id}/payment`, { token: buyer });
  r = await call('POST', `/orders/${o3.id}/payment/simulate`, { token: buyer, body: { result: 'pending' } });
  ok(r.j.status === 'menungguPembayaran', 'pending tetap menunggu');
  await db.query(`update orders set expires_at = now() - interval '1 minute' where id=$1`, [o3.id]);
  await sleep(Number(process.env.SWEEP_WAIT_MS || 4000));
  r = await call('GET', `/orders/${o3.id}`, { token: buyer });
  ok(r.j.status === 'dibatalkan' && (await stock('p5')) === s5, 'pesanan lewat batas waktu dibatalkan otomatis, stok kembali');

  if (BASE_MID && !KEY) { console.log('\n(webhook dilewati: set MIDTRANS_SERVER_KEY yang sama dengan instance BASE_MIDTRANS)'); }
  if (BASE_MID && KEY) {
    section('Webhook Midtrans (signature SHA512)');
    r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p8', qty: 2 }], courier: 'Reguler', method: 'transferBank', ...addr } });
    const o4 = r.j; const s8 = await stock('p8');
    const note = (o, status, amount = `${o.total}.00`, code = '200', extra = {}) => ({
      order_id: o.id, status_code: code, gross_amount: amount, transaction_status: status, fraud_status: 'accept', payment_type: 'bank_transfer',
      signature_key: crypto.createHash('sha512').update(`${o.id}${code}${amount}${KEY}`).digest('hex'), ...extra });
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: { ...note(o4, 'settlement'), signature_key: 'x'.repeat(128) } });
    ok(r.s === 403, 'signature palsu -> 403');
    r = await call('GET', `/orders/${o4.id}`, { token: buyer }); ok(r.j.status === 'menungguPembayaran', 'signature palsu tidak mengubah status');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o4, 'settlement', '1.00') });
    ok(r.s === 400, 'jumlah tidak cocok -> ditolak');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o4, 'pending') });
    ok(r.s === 200, 'notifikasi pending diterima');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o4, 'capture', undefined, '200', { fraud_status: 'challenge' }) });
    r = await call('GET', `/orders/${o4.id}`, { token: buyer }); ok(r.j.status === 'menungguPembayaran', 'capture + fraud challenge tidak dianggap lunas');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o4, 'settlement') });
    ok(r.s === 200, 'settlement sah diterima');
    r = await call('GET', `/orders/${o4.id}`, { token: buyer }); ok(r.j.status === 'diproses' && r.j.paidAt, 'webhook settlement -> diproses');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o4, 'settlement') });
    ok(r.s === 200, 'webhook dikirim ulang aman (idempoten)');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o4, 'expire') });
    r = await call('GET', `/orders/${o4.id}`, { token: buyer }); ok(r.j.status === 'diproses', 'expire susulan tidak membatalkan pesanan yang sudah lunas');
    r = await call('POST', '/orders', { token: buyer, body: { items: [{ productId: 'p8', qty: 1 }], courier: 'Reguler', method: 'qris', ...addr } });
    const o5 = r.j;
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: note(o5, 'expire') });
    r = await call('GET', `/orders/${o5.id}`, { token: buyer }); ok(r.j.status === 'dibatalkan', 'webhook expire -> dibatalkan');
    ok((await stock('p8')) === s8, 'stok p8 kembali untuk pesanan yang expire');
    r = await call('POST', '/payments/midtrans/notification', { base: BASE_MID, body: { order_id: 'tidak-ada', status_code: '200', gross_amount: '1.00', transaction_status: 'settlement', signature_key: crypto.createHash('sha512').update(`tidak-ada2001.00${KEY}`).digest('hex') } });
    ok(r.s === 200, 'order tak dikenal (tes dashboard) dijawab 200 tanpa efek');
    r = await call('POST', `/orders/${o5.id}/payment/simulate`, { base: BASE_MID, token: buyer, body: { result: 'settlement' } });
    ok(r.s === 404, 'endpoint simulate mati saat provider=midtrans');
  }

  section('Pengajuan penjual & admin');
  r = await call('POST', '/seller-applications', { body: { storeName: 'Toko Tanpa Login' } });
  ok(r.s === 401, 'pengajuan penjual wajib login');
  r = await call('POST', '/seller-applications', { token: buyer, body: { storeName: 'Toko Invalid', productTypes: ['Produk terlarang'], source: 'Produksi sendiri', city: 'Kota Semarang', address: 'Jl. Mawar 1 Semarang', phone: '081234567890', description: 'Deskripsi produk yang cukup panjang.' } });
  ok(r.s === 400, 'jenis produk pengajuan divalidasi');
  r = await call('POST', '/seller-applications', { token: buyer, body: { storeName: 'Toko Budi', productTypes: ['Kompos'], source: 'Produksi sendiri', city: 'Kota Semarang', address: 'Jl. Mawar 1 Semarang', phone: '081234567890', description: 'Kompos dari sisa dapur rumah tangga.' } });
  ok(r.s === 201 && r.j.status === 'menunggu', 'ajukan jadi penjual');
  r = await call('POST', '/seller-applications', { token: buyer, body: { storeName: 'Toko Budi', productTypes: ['Kompos'], source: 'Produksi sendiri', city: 'Kota Semarang', address: 'Jl. Mawar 1 Semarang', phone: '081234567890', description: 'Kompos dari sisa dapur rumah tangga.' } });
  ok(r.s === 409, 'ajukan ganda saat menunggu ditolak');
  const appId = (await call('GET', '/seller-applications/me', { token: buyer })).j.id;
  r = await call('PATCH', `/admin/seller-applications/${appId}/decision`, { token: buyer, body: { approve: true } }); ok(r.s === 403, 'pembeli tidak bisa menyetujui diri sendiri');
  const admin = (await call('POST', '/auth/login', { body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } })).j.accessToken;
  r = await call('GET', '/admin/seller-applications?status=menunggu', { token: admin }); ok(r.s === 200 && r.j.some((a) => a.id === appId), 'admin melihat antrean');
  r = await call('PATCH', `/admin/seller-applications/${appId}/decision`, { token: admin, body: { approve: true } }); ok(r.s === 200 && r.j.status === 'disetujui', 'admin menyetujui');
  r = await call('GET', '/auth/me', { token: buyer }); ok(r.j.role === 'penjual', 'peran langsung menjadi penjual (tanpa login ulang)');
  r = await call('POST', '/seller-applications', { token: buyer, body: { storeName: 'Toko Kedua', productTypes: ['Kompos'], source: 'Produksi sendiri', city: 'Kota Semarang', address: 'Jl. Mawar 1 Semarang', phone: '081234567890', description: 'Pengajuan ulang setelah disetujui.' } });
  ok(r.s === 409, 'akun penjual tidak bisa mengajukan ulang');

  section('Endpoint admin');
  const adminTok = (await call('POST', '/auth/login', { body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } })).j.accessToken;
  for (const path of ['/admin/stats', '/admin/users', '/admin/products', '/admin/orders', '/admin/feedback']) {
    r = await call('GET', path, { token: buyer }); ok(r.s === 403, `${path}: pembeli/penjual -> 403`);
    r = await call('GET', path); ok(r.s === 401, `${path}: tanpa token -> 401`);
  }
  r = await call('GET', '/admin/stats', { token: adminTok });
  ok(r.s === 200 && r.j.users.total >= 4 && r.j.products.total >= 8 && Array.isArray(r.j.daily) && Array.isArray(r.j.needRefund) && typeof r.j.revenue === 'number', 'stats lengkap');
  r = await call('GET', `/admin/users?q=${encodeURIComponent(email.slice(0, 12))}`, { token: adminTok });
  ok(r.s === 200 && r.j.items.some((u) => u.email === email) && !JSON.stringify(r.j).includes('password'), 'cari pengguna, tanpa hash');
  r = await call('GET', '/admin/users?role=admin', { token: adminTok }); ok(r.j.items.length >= 1 && r.j.items.every((u) => u.role === 'admin'), 'filter peran');
  r = await call('GET', '/admin/users?role=superuser', { token: adminTok }); ok(r.s === 400, 'peran tak valid ditolak');
  r = await call('GET', '/admin/users?limit=1000', { token: adminTok }); ok(r.s === 400, 'limit > 100 ditolak');
  r = await call('GET', '/admin/orders?status=selesai', { token: adminTok }); ok(r.s === 200 && r.j.items.length >= 1 && r.j.items.every((o) => o.status === 'selesai') && 'paymentStatus' in r.j.items[0], 'pesanan + status bayar');
  r = await call('PATCH', '/admin/products/p8/active', { token: adminTok, body: { isActive: false } }); ok(r.s === 200 && r.j.isActive === false, 'admin menonaktifkan produk');
  r = await call('GET', '/products'); ok(!r.j.items.some((p) => p.id === 'p8'), 'produk nonaktif hilang dari marketplace');
  r = await call('GET', '/admin/products?status=inactive', { token: adminTok }); ok(r.j.items.some((p) => p.id === 'p8'), 'admin masih melihatnya (status=inactive)');
  r = await call('PATCH', '/admin/products/p8/active', { token: adminTok, body: { isActive: true } }); ok(r.s === 200, 'diaktifkan lagi');
  r = await call('PATCH', '/admin/products/tidak-ada/active', { token: adminTok, body: { isActive: true } }); ok(r.s === 404, 'produk tak ada -> 404');
  r = await call('GET', '/admin/feedback', { token: adminTok }); ok(r.s === 200 && Array.isArray(r.j.items) && typeof r.j.total === 'number', 'daftar feedback');
  await sleep(100);
  r = await call('GET', '/admin/audit-logs', { token: adminTok });
  ok(r.s === 200 && Array.isArray(r.j.items) && r.j.items.some((a) => a.path.includes('/admin/products/p8/active')), 'jejak audit admin tersimpan di DB');
  r = await call('GET', '/admin/audit-logs', { token: buyer }); ok(r.s === 403, 'non-admin ditolak membaca audit log');

  section('Produk penjual & unggah gambar');
  r = await call('POST', '/seller/products', { token: buyer, body: { name: 'Kompos Budi', category: 'Kompos', price: 20000, unit: 'kg', stock: 10, location: 'Semarang', description: 'Kompos buatan sendiri' } });
  ok(r.s === 201 && r.j.seller === 'Toko Budi' && r.j.ownerEmail === email &&
    r.j.reviewStatus === 'pending' && r.j.isActive === false, 'produk tanpa foto menunggu moderasi');
  const mine = r.j.id;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
  const form = new FormData(); form.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  r = await call('POST', '/uploads/images', { token: buyer, raw: form }); ok(r.s === 201 && /^\/uploads\/.+\.png$/.test(r.j.url), 'unggah PNG');
  const img = r.j.url;
  const up = await fetch(BASE.replace('/api/v1', '') + img); ok(up.status === 200 && up.headers.get('content-type').includes('image/png'), 'gambar bisa diambil lewat /uploads');
  const bad = new FormData(); bad.append('file', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
  r = await call('POST', '/uploads/images', { token: buyer, raw: bad }); ok(r.s === 400, 'file palsu (bukan gambar asli) ditolak walau Content-Type image/png');
  r = await call('GET', '/admin/products?status=pending', { token: adminTok });
  ok(r.s === 200 && r.j.items.some((p) => p.id === mine), 'produk pending masuk antrean moderasi');
  r = await call('PATCH', `/seller/products/${mine}`, { token: buyer, body: { name: 'Kompos Budi', category: 'Kompos', price: 25000, unit: 'kg', stock: 10, location: 'Semarang', description: 'Kompos buatan sendiri', imageUrl: img } });
  ok(r.s === 400, 'foto umum tidak bisa dipakai sebagai foto produk');
  r = await call('PATCH', `/seller/products/${mine}/active`, { token: buyer, body: { isActive: true } });
  ok(r.s === 403, 'penjual tidak bisa mengaktifkan produk pending');
  r = await call('PATCH', `/admin/products/${mine}/review`, { token: adminTok, body: { decision: 'approve' } });
  ok(r.s === 409, 'produk tanpa foto tidak bisa disetujui admin');
  r = await call('PATCH', '/seller/products/p4', { token: buyer, body: { name: 'Nama Valid', category: 'Kompos', price: 100, unit: 'kg', stock: 1, location: 'Semarang', description: 'deskripsi' } }); ok(r.s === 403, 'tidak bisa mengubah produk orang lain');
  r = await call('PATCH', `/seller/products/${mine}/stock`, { token: buyer, body: { stock: 0 } });
  r = await call('GET', '/products'); ok(!r.j.items.some((p) => p.id === mine), 'stok 0 -> hilang dari marketplace');
  r = await call('GET', `/products/${mine}`); ok(r.s === 404, 'produk tak tampil -> 404 untuk publik');
  r = await call('GET', `/products/${mine}`, { token: buyer }); ok(r.s === 200, 'pemilik tetap bisa melihat');
  r = await call('PATCH', `/seller/products/${mine}/stock`, { token: buyer, body: { stock: 5 } });
  r = await call('PATCH', `/seller/products/${mine}/active`, { token: buyer, body: { isActive: false } });
  r = await call('GET', '/products'); ok(!r.j.items.some((p) => p.id === mine), 'nonaktif -> hilang dari marketplace');
  r = await call('DELETE', `/seller/products/${mine}`, { token: buyer }); ok(r.s === 204, 'hapus produk');

  section('Catatan produksi, feedback, progres belajar');
  const prod = { type: 'kompos', startDate: '2026-11-01', material: 'Sisa sayur', inputKg: 20, cost: 15000, notes: 'uji', status: 'selesai', yieldKg: 8 };
  r = await call('POST', '/production-logs', { token: buyer, body: prod });
  ok(r.s === 201 && r.j.efficiency === 40 && r.j.costPerKg === 1875 && r.j.hasPhoto === false, 'catatan produksi: efisiensi 40%, biaya/kg 1875');
  const pid = r.j.id;
  r = await call('PATCH', `/production-logs/${pid}`, { token: buyer, body: { ...prod, status: 'berjalan', yieldKg: null } }); ok(r.s === 200 && r.j.efficiency === null, 'ubah catatan');
  r = await call('GET', '/production-logs/summary', { token: buyer }); ok(r.j.berjalan === 1, 'ringkasan produksi');
  r = await call('GET', '/production-logs', { token: other }); ok(r.s === 403, 'pembeli ditolak mengakses catatan produksi');
  r = await call('DELETE', `/production-logs/${pid}`, { token: other }); ok(r.s === 403, 'pembeli ditolak menghapus catatan produksi');
  r = await call('DELETE', `/production-logs/${pid}`, { token: seller }); ok(r.s === 404, 'catatan penjual lain tidak bisa dihapus');
  r = await call('GET', '/production-logs', { token: seller }); ok(r.s === 200 && !r.j.some((x) => x.id === pid), 'catatan terisolasi per penjual');
  r = await call('POST', '/feedback', { body: { rating: 5, category: 'saran', message: 'Aplikasinya bagus' } }); ok(r.s === 201 && r.j.email === '', 'feedback tamu');
  r = await call('POST', '/feedback', { token: buyer, body: { rating: 4, category: 'masalah', message: 'Ada bug kecil' } }); ok(r.s === 201 && r.j.email === email, 'feedback login');
  r = await call('GET', '/feedback/mine', { token: buyer }); ok(r.j.length === 1, 'feedback saya');
  r = await call('PUT', '/learning-progress', { token: buyer, body: { guideId: 'compost', step: 0, items: [0, 1, 2], checked: true } });
  ok(r.s === 200 && r.j.checked.length === 3 && r.j.lastGuideId === 'compost', 'progres belajar: centang');
  r = await call('PUT', '/learning-progress', { token: buyer, body: { guideId: 'compost', step: 0, items: [1], checked: false } });
  ok(r.j.checked.length === 2, 'progres belajar: hapus centang');

  section('Ganti kata sandi mencabut token lama');
  r = await call('POST', '/auth/change-password', { token: buyer, body: { currentPassword: 'rahasia123', newPassword: 'baru-baru-123' } });
  ok(r.s === 200 && r.j.accessToken, 'ganti kata sandi');
  r = await call('GET', '/auth/me', { token: buyer }); ok(r.s === 401, 'token lama tidak berlaku lagi');
  r = await call('POST', '/auth/refresh', { body: { refreshToken: buyerRefresh } }); ok(r.s === 401, 'refresh token lama tidak berlaku lagi');
  r = await call('POST', '/auth/login', { body: { email, password: 'baru-baru-123' } }); ok(r.s === 200, 'login dengan kata sandi baru');
  r = await call('POST', '/auth/forgot-password', { body: { email: 'tidak-ada@mail.com' } }); ok(r.s === 200, 'forgot-password tidak membocorkan email terdaftar');

  console.log(`\n${pass} lulus, ${fail} gagal`);
  await db.end();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
