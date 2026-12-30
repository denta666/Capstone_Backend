# Menyambungkan app Flutter ke backend

Prinsip: **UI tidak berubah**. Yang diganti hanya isi controller/repository (singleton `ChangeNotifier`) dari list di memori menjadi
panggilan HTTP. Controller tetap `notifyListeners()` sehingga layar yang sudah ada ikut bekerja.

## 1. Dependensi & konfigurasi

```yaml
# pubspec.yaml
dependencies:
  http: ^1.2.0
  flutter_secure_storage: ^9.2.0   # simpan accessToken & refreshToken (bukan SharedPreferences)
  url_launcher: ^6.3.0             # atau webview_flutter untuk halaman Snap
```

```dart
class ApiConfig {
  // Emulator Android: 10.0.2.2. Simulator iOS/web: localhost. Perangkat fisik: IP LAN / domain server.
  static const base = String.fromEnvironment('API_BASE', defaultValue: 'http://10.0.2.2:3100/api/v1');
  static const host = String.fromEnvironment('API_HOST', defaultValue: 'http://10.0.2.2:3100'); // untuk gambar /uploads
}
```
Android rilis wajib HTTPS (cleartext HTTP hanya untuk debug). Untuk dev Android tambahkan `android:usesCleartextTraffic="true"` pada manifest *debug*.

## 2. Klien HTTP dengan token & refresh otomatis

```dart
class ApiException implements Exception {
  ApiException(this.status, this.message);
  final int status;
  final String message; // sudah berbahasa Indonesia, aman ditampilkan di SnackBar
  @override String toString() => message;
}

class ApiClient {
  ApiClient._();
  static final instance = ApiClient._();
  final _store = const FlutterSecureStorage();
  String? _access, _refresh;

  Future<void> saveTokens(String access, String refresh) async {
    _access = access; _refresh = refresh;
    await _store.write(key: 'access', value: access);
    await _store.write(key: 'refresh', value: refresh);
  }

  Future<void> restore() async {
    _access = await _store.read(key: 'access');
    _refresh = await _store.read(key: 'refresh');
  }

  Future<void> clear() async { _access = _refresh = null; await _store.deleteAll(); }

  Future<dynamic> send(String method, String path, {Object? body, bool retry = true}) async {
    final req = http.Request(method, Uri.parse('${ApiConfig.base}$path'));
    req.headers['Content-Type'] = 'application/json';
    if (_access != null) req.headers['Authorization'] = 'Bearer $_access';
    if (body != null) req.body = jsonEncode(body);
    final res = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 20)));

    if (res.statusCode == 401 && retry && _refresh != null && await _refreshTokens()) {
      return send(method, path, body: body, retry: false);
    }
    final data = res.body.isEmpty ? null : jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final m = data is Map ? data['message'] : null;
      throw ApiException(res.statusCode, m is List ? m.join('\n') : (m ?? 'Terjadi kesalahan').toString());
    }
    return data;
  }

  Future<bool> _refreshTokens() async {
    try {
      final res = await http.post(Uri.parse('${ApiConfig.base}/auth/refresh'),
          headers: {'Content-Type': 'application/json'}, body: jsonEncode({'refreshToken': _refresh}));
      if (res.statusCode != 200) { await clear(); return false; }
      final d = jsonDecode(res.body);
      await saveTokens(d['accessToken'], d['refreshToken']);
      return true;
    } catch (_) { return false; }
  }
}
```

## 3. Pemetaan model

Nama enum di JSON **sama dengan** `enum.name` Dart, jadi: `OrderStatus.values.byName(json['status'])`.

| Model Flutter | JSON dari server | Catatan |
|---|---|---|
| `UserAccount` | `{id,name,email,role,phone,address}` | `UserRole` perlu nilai ketiga `admin`, atau petakan yang tak dikenal ke `pembeli` |
| `Product` | `{id,name,category,price,unit,rating,reviews,stock,seller,location,description,imageUrl,ownerEmail,isActive,isListed}` | `imagePath` → `imageUrl` (path `/uploads/..`, awali dengan `ApiConfig.host`). `icon` tidak ada di JSON: ambil dari kategori (`DummyData.categories`). `AppImage` perlu mendukung `Image.network` |
| `OrderRecord` | `{id,ownerEmail,date,lines[],shipping,subtotal,total,itemCount,status,address{recipient,phone,address,city},courier,method,note,expiresAt,paidAt}` | `date` ISO-8601 → `DateTime.parse(..).toLocal()`. `id` dibuat server, jadi hapus `OrderController.newId()` |
| `SellerOrder` | `{id,orderId,sellerEmail,buyerName,buyerCity,date,lines[],shipping,subtotal,total,itemCount,status}` | `SellerOrderStatus` hanya `baru…dibatalkan` (server tidak pernah mengirim `menunggu` ke penjual) |
| `ProductReview` | `{id,productId,orderId,authorName,rating,comment,date}` | `authorName` sudah disamarkan ("Budi T."); jangan `maskedName` dua kali |
| `ProductionRecord` | `{id,type,startDate:"YYYY-MM-DD",material,inputKg,cost,notes,hasPhoto,photoUrl,yieldKg,status,efficiency,costPerKg}` | `efficiency`/`costPerKg` boleh dipakai langsung |
| `SellerApplication` | `{id,email,storeName,productTypes[],source,city,address,phone,description,submittedAt,status,rejectionNote}` | |
| `AppFeedback` | `{id,email,rating,category,message,screenshotUrl,createdAt}` | |

## 4. Controller yang diganti

| Controller | Ganti dengan |
|---|---|
| `AuthController.login/register` | `POST /auth/login`, `/auth/register` → `ApiClient.saveTokens` → set `_current`. Fungsinya jadi `Future<String?>` (null = sukses, sama seperti sekarang). Hapus `_users` dan konstanta `demo*Password` dari kode |
| `AuthController.logout` | `POST /auth/logout` untuk mencabut sesi server, lalu hapus token lokal dan kosongkan keranjang |
| `AuthController.updateProfile` | `PATCH /auth/me` |
| `AuthController.submitSellerApplication` | `POST /seller-applications` (status: `GET /seller-applications/me`). Hapus `demoDecideApplication`; keputusan oleh admin lewat `PATCH /admin/seller-applications/:id/decision` |
| `ProductRepository` | `GET /products`, `/products/featured`; penjual: `/seller/products…`. Tetap simpan cache `_items` dan panggil `load()` di `initState` layar |
| `CartController` | **tetap lokal**. Saat checkout kirim hanya `[{productId, qty}]` |
| `OrderController` | `GET /orders`, `POST /orders`, `POST /orders/:id/cancel`. Hapus `updateStatus` (status berasal dari server) |
| `SellerOrderController` | `GET /seller/orders`, `PATCH /seller/orders/:id/status {status}` |
| `ReviewController` | `GET /products/:id/reviews`, `POST /products/:id/reviews {orderId,rating,comment}`. Hapus `ProductRepository.applyReview` (server yang menghitung rating) |
| `ProductionLogController` | `/production-logs` |
| `FeedbackController` | `POST /feedback`, `GET /feedback/mine` |
| `LearningProgress` | `GET/PUT /learning-progress` (`{guideId, step, items:[..], checked}`) |

Checkout (`checkout_screen.dart`), badan request:

```dart
final res = await ApiClient.instance.send('POST', '/orders', body: {
  'items': [for (final l in cart.lines) {'productId': l.product.id, 'qty': l.qty}],
  'courier': courier.name,                 // "Reguler" | "Ekonomi" | "Kilat" | "Ambil sendiri"
  'method': _method.name,                  // transferBank | eWallet | qris | cod
  'recipient': _name.text.trim(), 'phone': _phone.text.trim(),
  'address': courier.pickup ? '' : _address.text.trim(),
  'city': courier.pickup ? '' : _city.text.trim(),
  if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
});
final order = OrderRecord.fromJson(res);
```
Jangan kirim `price`/`total`: server menolaknya (400). Tampilkan `ApiException.message` untuk kasus stok habis (409).

## 5. Pembayaran: `RemotePaymentService` (pengganti `MockPaymentService`)

Kontrak `PaymentService` yang sudah ada tidak berubah. Cukup ganti `PaymentConfig.service`.

```dart
class RemotePaymentService implements PaymentService {
  @override
  Future<PaymentSession> createSession(OrderRecord order) async {
    final d = await ApiClient.instance.send('POST', '/orders/${order.id}/payment');
    return PaymentSession(orderId: d['orderId'], token: d['token'], redirectUrl: d['redirectUrl']);
  }
}
// main.dart
PaymentConfig.service = RemotePaymentService();
```

Di `PaymentScreen`: jika `redirectUrl != null` buka dengan `webview_flutter` (atau `url_launcher` mode `externalApplication`).
Setelah halaman ditutup **jangan percaya hasil dari klien**; baca status dari server:

```dart
// pengganti blok switch(result) di payment_flow.dart
final updated = OrderRecord.fromJson(
    await ApiClient.instance.send('POST', '/orders/${order.id}/payment/sync')); // tarik dari Midtrans
await OrderController.instance.load();   // muat ulang riwayat
switch (updated.status) {
  case OrderStatus.diproses:            say('Pembayaran berhasil. Pesanan diproses.');
  case OrderStatus.menungguPembayaran:  say('Menunggu pembayaran. Cek di Riwayat transaksi.');
  case OrderStatus.dibatalkan:          say('Pembayaran tidak berhasil. Pesanan dibatalkan.');
  default: break;
}
```
`/payment/sync` bermanfaat di dev (webhook tidak terjangkau dari internet). Di production webhook yang utama.

**Mode simulasi** (`PAYMENT_PROVIDER=mock` di server): layar pembayaran simulasi yang sudah ada tetap bisa dipakai; setelah pengguna memilih hasil,
panggil `POST /orders/:id/payment/simulate {"result":"settlement"}` (nilai: `settlement|pending|denied|cancelled|expired`).

## 6. Unggah foto produk

```dart
final req = http.MultipartRequest('POST', Uri.parse('${ApiConfig.base}/uploads/images'))
  ..headers['Authorization'] = 'Bearer $accessToken'
  ..files.add(await http.MultipartFile.fromPath('file', picked.path));   // dari image_picker
final url = jsonDecode(await (await req.send()).stream.bytesToString())['url']; // "/uploads/xxxx.jpg"
// lalu kirim url sebagai imageUrl di POST/PATCH /seller/products
```
JPG/PNG/WebP, maks 5 MB, jenis file dicek dari isi file.

## 7. Urutan migrasi yang disarankan (risiko kecil → besar)

1. `ApiClient` + auth (login/register/me). Cek di Postman/`curl` dulu dengan akun demo.
2. Produk & marketplace (baca) → penjual (CRUD + unggah foto).
3. Checkout COD → riwayat pesanan → dashboard penjual (status bergerak dua arah).
4. `RemotePaymentService` dengan `PAYMENT_PROVIDER=mock`, lalu Midtrans sandbox.
5. Ulasan, catatan produksi, feedback, progres belajar.
6. Setelah semua jalan: hapus data dummy, `_users`, dan kredensial demo dari kode Flutter.
