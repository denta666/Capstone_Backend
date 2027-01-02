# EcoHome (Olahin) Backend

Backend REST untuk aplikasi Flutter **EcoHome/Olahin**, dibangun dengan **NestJS 11, TypeORM, dan PostgreSQL 17** serta dijalankan lewat Docker Compose.

Repository ini juga berisi:

- Panel admin React/Vite di [`admin-web/`](admin-web/)
- Layanan deteksi gambar kompos FastAPI/TensorFlow di [`model_api/`](model_api/)
- Landing page statis di [`public/`](public/)
- Panduan integrasi Flutter di [`docs/FLUTTER_INTEGRATION.md`](docs/FLUTTER_INTEGRATION.md)

## Komponen layanan

| Layanan | URL lokal | Fungsi |
|---|---|---|
| API | `http://localhost:3100/api/v1` | REST API, autentikasi, pesanan, pembayaran, upload, dan admin |
| Panel admin | `http://localhost:5173` | Verifikasi penjual, moderasi, laporan, pencairan, dan audit |
| Landing page | `http://localhost:3100/` | Promosi aplikasi dan tautan Google Play |
| Model API | Internal Docker `http://model-api:8000` | SVM prediksi kematangan dari indikator kompos dan pemeriksaan foto produk |
| PostgreSQL | `127.0.0.1:5432` | Database utama |

## Jalankan (Docker)

```bash
cp .env.example .env
# Isi minimal: DB_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET, dan ADMIN_PASSWORD
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

docker compose up -d --build
curl http://localhost:3100/api/v1/health
```

Saat container start: migrasi database → seed (katalog produk contoh, admin, data demo bila diaktifkan) → API. Semua idempoten.
Data Postgres ada di volume `pgdata`, gambar unggahan di volume `uploads`. Postgres hanya dibuka ke `127.0.0.1`.

Dari **emulator Android**, alamat API adalah `http://10.0.2.2:3100/api/v1`; dari simulator iOS/web `http://localhost:3100/api/v1`.

Untuk mencoba cepat, set `SEED_DEMO_DATA=true` pada `.env`. Akun demo yang disediakan adalah:

- Pembeli: `demo@ecohome.id` / `demo1234`
- Penjual: `mitra@ecohome.id` / `mitra1234`

## Jalankan lokal (tanpa container API)

```bash
docker compose up -d db          # hanya Postgres
npm install
cp .env.example .env             # DB_HOST=localhost
npm run build && npm run seed
npm run start:dev
```

Migrasi: `npm run migration:generate -- src/migrations/NamaPerubahan` setelah mengubah entity, lalu commit file-nya. Jangan memakai `synchronize`.

## Landing page (promosi aplikasi)

Dibuka di **`http://localhost:3100/`** (disajikan NestJS dari folder `public/`). Berisi fitur aplikasi dan tombol unduh Google Play. Panel admin terpisah ada di folder [`admin-web/`](admin-web/).

Selama aplikasi belum rilis, tombol tampil "Segera hadir di Google Play". Setelah ada di Play Store, isi di `.env`:

```
PLAYSTORE_URL=https://play.google.com/store/apps/details?id=com.contoh.ecohome
```

lalu `docker compose up -d` (recreate api). Nilai harus diawali `https://play.google.com/`, jika tidak server menolak start. Endpoint pendukung: `GET /api/v1/public/config` → `{ "playStoreUrl": ... }`.

## Halaman admin (React terpisah — `admin-web/`)

Panel admin sudah **dipisahkan dari NestJS** sebagai aplikasi React + Vite + TypeScript di folder [`admin-web/`](admin-web/).

**Lewat Docker Compose:** otomatis berjalan di **`http://localhost:5173`** (Nginx mem-proxy `/api` dan `/uploads` ke container `api`).

**Lewat mode dev lokal:**
```bash
cd admin-web
npm install
npm run dev      # http://localhost:5173 (proxy /api -> http://localhost:3100)
```

Login dengan akun admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD` di `.env`).

| Tab | Fungsi |
|---|---|
| Ringkasan | jumlah pengguna/produk/pesanan, omzet, grafik 7 hari, daftar refund yang masih menunggu tindak lanjut |
| Pengajuan penjual | setujui / tolak (dengan alasan), filter status, badge jumlah yang menunggu |
| Pengguna | cari nama/email, filter peran |
| Produk | cari, filter (tayang / menunggu verifikasi / nonaktif / stok habis), **moderasi**: setujui/tolak produk pending, nonaktifkan, aktifkan, atau hapus |
| Pesanan | filter status, rincian barang, status pembayaran |
| Pencairan | daftar saldo penjual, pencairan manual atau Midtrans Iris, serta riwayat metode pencairan; status Iris yang belum pasti tetap menahan saldo dan referensinya harus dicocokkan sebelum tindakan lain |
| Feedback | feedback dari pengguna beserta tautan foto lampiran |
| Audit Log | jejak permanen aksi ubah data admin dari tabel `admin_audit_logs` |

Keamanan: semua endpoint `/api/v1/admin/*` dicek peran `admin` di server (bukan hanya disembunyikan di UI); admin tidak bisa dibuat lewat pendaftaran, hanya lewat seed. Token disimpan di `sessionStorage` (hilang saat tab ditutup). Di server sungguhan pasang HTTPS dan batasi akses panel admin (IP/VPN) di reverse proxy.

Sesudah mengubah kode: `docker compose up -d --build`.

## Peta arsitektur diagram → backend

| Di diagram Flutter | Di backend |
|---|---|
| `AuthController` (kata sandi plaintext di memori) | `auth/`: bcrypt (cost 12), JWT akses 1 jam + refresh 30 hari, token dicabut saat ganti kata sandi |
| `ProductRepository` | `products/` + `seller/` (CRUD hanya oleh pemilik), filter, pencarian, `/uploads` |
| `CartController` | tetap **lokal di app**; server hanya menerima `productId + qty` saat checkout |
| `OrderController` | `orders/`: harga & ongkir dihitung server, stok dikurangi atomik, status bergerak sesuai pembayaran/penjual |
| `SellerOrderController` | `orders/seller-orders.service.ts`: pesanan pembeli **otomatis masuk** ke dashboard penjual, transisi status divalidasi |
| `ReviewController` | `reviews/`: hanya pembeli pesanan `selesai`, satu ulasan per (pesanan, produk), rating rata-rata diperbarui |
| `ProductionLogController` | `production-log/` (per pengguna, + `efficiency`, `costPerKg`) |
| `FeedbackController` | `feedback/` (tamu boleh) |
| `LearningProgress` | `learning/` (centang per pengguna; **konten** panduan tetap di app karena memuat `IconData`) |
| `PaymentService` (abstrak) | `payments/payment-gateway.ts` → `MockPaymentGateway` / `MidtransPaymentGateway`, dipilih `PAYMENT_PROVIDER` |
| `demoDecideApplication` | panel admin React `http://localhost:5173` (atau `PATCH /admin/seller-applications/:id/decision`), peran `admin` |
| `EcoBotEngine` | **tidak dipindah**: masih pencocokan kata kunci di app (lihat "Belum tercakup") |

### Risiko pada diagram yang ditutup backend ini

1 persistensi · 2 pembayaran (Midtrans Snap + webhook bertanda tangan, status dari server) · 3 pesanan sampai ke penjual · 4 stok berkurang saat checkout (dan kembali saat batal/kedaluwarsa) · 5 kata sandi di-hash, kredensial demo hanya lewat seed bila `SEED_DEMO_DATA=true`.

## Alur pesanan & pembayaran

```
POST /orders ──► status menungguPembayaran (online) | diproses (COD)      stok dikurangi
POST /orders/:id/payment ──► { token, redirectUrl }  ──► app membuka Snap (WebView / browser)
Midtrans ──webhook──► POST /payments/midtrans/notification  (signature SHA512 + cek jumlah)
     settlement ──► diproses (penjual melihat "baru")        deny/cancel/expire ──► dibatalkan + stok kembali
Penjual: baru → diproses → dikirim → selesai   (baru/diproses boleh dibatalkan)  ──► status pesanan pembeli ikut berubah
Tidak dibayar sampai PAYMENT_EXPIRY_MINUTES ──► dibatalkan otomatis, stok kembali
```

Aplikasi **tidak boleh** menentukan status lunas sendiri. Setelah Snap ditutup, app cukup `GET /orders/:id` (atau `POST /orders/:id/payment/sync` untuk menarik status langsung dari Midtrans bila webhook belum terjangkau).

### Mengaktifkan Midtrans sungguhan
1. Daftar di Midtrans, ambil **Server Key** (sandbox dulu). Isi `PAYMENT_PROVIDER=midtrans`, `MIDTRANS_SERVER_KEY=...`.
2. Di dashboard Midtrans → Settings → Configuration → **Payment Notification URL**: `https://<domain-publik-mu>/api/v1/payments/midtrans/notification`
   (saat dev lokal pakai tunnel HTTPS seperti ngrok / Cloudflare Tunnel).
3. Cek channel yang aktif di akunmu; pemetaan metode → channel Snap ada di `src/payments/midtrans-payment.gateway.ts` (`ENABLED_PAYMENTS`).
4. Server Key tidak pernah dikirim ke app.

Mode `mock`: `POST /orders/:id/payment/simulate {"result":"settlement|pending|denied|cancelled|expired"}` meniru webhook, jadi alur Flutter bisa diuji end-to-end tanpa Midtrans. Endpoint itu mati otomatis saat provider `midtrans`, dan `mock` ditolak saat `NODE_ENV=production`.

## Endpoint (prefix `/api/v1`)

`P` = publik · `L` = login · `S` = penjual · `A` = admin

| | Endpoint |
|---|---|
| P | `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/forgot-password` · `POST /auth/reset-password` |
| L | `GET/PATCH /auth/me` · `POST /auth/change-password` · `POST /auth/logout` |
| L | `DELETE /account` |
| P | `GET /products?q=&category=&sort=&limit=&offset=` · `GET /products/featured` · `GET /products/categories` · `GET /products/:id` · `GET /products/:id/reviews` · `GET /health` |
| L | `POST /products/:id/reviews` · `POST /uploads/images` (multipart `file`) · `POST /uploads/product-images` (foto produk) · `POST /photo-check/agent/chat` · `GET /photo-check/agent/predict-production/schema` · `POST /photo-check/agent/predict-production` |
| L | `POST /orders` · `GET /orders` · `GET /orders/:id` · `POST /orders/:id/cancel` · `POST /orders/:id/payment` · `POST /orders/:id/payment/sync` |
| P | `POST /payments/midtrans/notification` (webhook, diverifikasi signature) |
| L | `POST /seller-applications` · `GET /seller-applications/me` |
| S | `GET/POST /seller/products` · `PATCH /seller/products/:id` · `PATCH …/:id/stock` · `PATCH …/:id/active` · `DELETE …/:id` |
| S | `GET /seller/orders` · `GET /seller/orders/:id` · `PATCH /seller/orders/:id/status` · `GET /seller/report?days=7\|30\|0` |
| S | `GET/PUT /seller/bank-account` · `GET /seller/balance` · `GET /seller/payouts` |
| A | `GET /admin/seller-applications?status=` · `PATCH /admin/seller-applications/:id/decision` `{approve, note?}` |
| A | `GET /admin/stats` · `GET /admin/users?q=&role=` · `GET /admin/products?q=&status=` · `PATCH /admin/products/:id/review` · `PATCH /admin/products/:id/active` · `GET /admin/orders?status=` · `GET /admin/feedback` · `GET /admin/audit-logs` |
| A | `GET /admin/payouts/due` · `GET /admin/payouts` · `POST /admin/payouts` |
| L | `GET/POST /production-logs` · `PATCH/DELETE /production-logs/:id` · `GET /production-logs/summary` |
| L/P | `POST /feedback` (tamu boleh) · `GET /feedback/mine` |
| L | `GET/PUT /learning-progress` |
| P | `GET /guides` · `GET /guides/:id` |
| L | `GET /notifications` · `POST /notifications/:id/read` · `POST /notifications/read-all` |

Prediksi kematangan kompos tersedia di tab Produksi pada aplikasi penjual. Form memakai dropdown untuk kelembapan, warna, bau, tekstur, bahan awal yang terlihat, dan kondisi lendir; umur kompos diisi dalam hari. Pilihan dropdown dikodekan ke fitur one-hot yang dipakai SVM. `GET /photo-check/agent/predict-production/schema` memberikan pilihan yang tersedia dari metadata model; `POST /photo-check/agent/predict-production` mengembalikan kelas prediksi dan margin keputusan (bukan probabilitas).

Foto produk diunggah melalui `/uploads/product-images`, lalu diverifikasi ulang oleh server saat produk dibuat atau fotonya diganti. Dengan threshold `0.5` dan margin review default `0.05`, skor `≤ 0.45` ditolak, skor `> 0.45` dan `< 0.55` masuk status pending/inaktif untuk keputusan admin, dan skor `≥ 0.55` disetujui model. Produk tanpa foto juga pending dan tidak dapat disetujui sebelum seller menambahkan foto. Seller tidak dapat mengaktifkan produk pending/ditolak; hanya admin yang dapat menyetujui status pending. Jika model tidak tersedia, penyimpanan produk gagal (tidak fail-open). Threshold dan margin dapat diatur lewat `MODEL_THRESHOLD` dan `MODEL_REVIEW_MARGIN`; batas-batas ini belum dikalibrasi untuk produksi. Model `model_gambarkompos.keras` tetap perlu divalidasi dengan contoh kompos padat/cair, dikemas/tanpa kemasan; perubahan rentang skor tidak melatih ulang model. `/uploads/images` tetap terpisah untuk foto umum seperti lampiran feedback.

Error berbentuk `{ "statusCode": 409, "message": "Stok Kompos tidak cukup (tersisa 3)" }` — `message` berbahasa Indonesia dan aman ditampilkan ke pengguna (untuk validasi, `message` berupa array).

## Keputusan desain yang perlu kamu tahu

- **Server yang menghitung uang.** Klien hanya mengirim `productId` dan `qty`; harga, subtotal, ongkir (tabel kurir di `common/enums.ts`, sama dengan checkout Flutter) dan total dari database. Field tak dikenal ditolak (`forbidNonWhitelisted`), jadi tidak ada mass-assignment (mis. mendaftar sebagai admin).
- **Stok anti-oversell.** Baris produk dikunci (`SELECT … FOR UPDATE`, urut id) di dalam transaksi checkout. Diuji: 8 checkout paralel pada stok 14 × qty 4 → tepat 3 berhasil.
- **Satu pesanan, banyak penjual.** `orders` (milik pembeli) memiliki `seller_orders` (satu per penjual). Status pesanan pembeli diturunkan dari status semua bagian. Ongkir dibebankan ke bagian pertama.
- **Peran dibaca dari DB tiap request**, jadi persetujuan penjual dan penggantian kata sandi berlaku seketika.
- **Snapshot** nama/harga/satuan di `order_items`, sehingga riwayat tidak berubah bila produk diedit atau dihapus.
- Semua akun baru adalah `pembeli`; jadi penjual hanya lewat pengajuan yang disetujui admin.

## Belum tercakup / perlu keputusanmu sebelum production

- **Refund**: setiap pembatalan bagian penjual memakai kunci idempotensi, dicatat kumulatif, dan dibatasi sebesar total pembayaran. Status otomatis yang gagal/belum pasti ditampilkan untuk tindak lanjut manual.
- **Email**: lupa kata sandi hanya mencetak token ke log server. Sambungkan ke layanan email sebelum dipakai nyata.
- **Pesanan untuk produk tanpa pemilik** (`owner_id` null) tidak punya penjual yang bisa memprosesnya. Di mode demo semua produk contoh dimiliki penjual demo.
- **Refresh token** dirotasi dan hash token aktif disimpan per sesi; penggunaan ulang token lama mencabut sesi tersebut. Logout mencabut sesi di server. Perubahan/reset kata sandi membatalkan semua sesi akun.
- **Gambar** disimpan di disk/volume lokal. Untuk beberapa instance server, pindahkan ke object storage (S3/R2).
- **EcoBot** (risiko #6) masih pencocokan kata kunci di app. Backend belum menyediakan AI; itu keputusan terpisah (butuh layanan LLM dan biaya).
- **Konten panduan** tersedia melalui `GET /guides` dan dimuat aplikasi secara dinamis; `GuideData` tetap dipakai sebagai fallback offline.
- Struktur artefak lama seperti ZIP dan folder build sebaiknya tidak dipublikasikan sebagai source; source aktif berada pada folder [`../EcoHome`](../EcoHome) dan [`../ecohome-backend`](.)
- Push eksternal dan ongkir kurir sungguhan masih menunggu penyedia serta kredensial:
  - `PUSH_PROVIDER`/Firebase atau OneSignal belum dikonfigurasi.
  - `COURIER_PROVIDER`/RajaOngkir atau Biteship belum dikonfigurasi.
  - Saat ini notifikasi in-app dan tarif kurir internal tetap aktif sebagai fallback.
- Belum ada ubah peran pengguna langsung dari panel admin.

## Tes

`test/e2e.js` memanggil API sungguhan dan Postgres sungguhan: auth, refresh-token rotation/replay, logout, otorisasi per peran, panduan publik, checkout, stok paralel, pembayaran (mock + webhook bertanda tangan), siklus pesanan penjual, ulasan, unggah gambar, produksi, feedback, pencabutan token.

```bash
# API berjalan, di-seed dengan SEED_DEMO_DATA=true dan ADMIN_*; opsional instance kedua PAYMENT_PROVIDER=midtrans untuk tes webhook
BASE=http://localhost:3100/api/v1 \
DB_URL=postgres://ecohome:PASSWORD@localhost:5432/ecohome \
ADMIN_EMAIL=admin@ecohome.id ADMIN_PASSWORD=... \
BASE_MIDTRANS=http://localhost:3001/api/v1 MIDTRANS_SERVER_KEY=... \
ORDER_SWEEP_SECONDS=1 npm run test:e2e
```
Tes ini membuat data di database yang dipakai, jadi **jangan jalankan di database production**.
