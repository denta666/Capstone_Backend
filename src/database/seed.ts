/**
 * Seed idempoten. Jalankan: `npm run seed` (setelah build) atau otomatis lewat docker compose.
 *
 *  - Selalu: katalog produk contoh (p1..p8) kalau tabel produk masih kosong.
 *  - ADMIN_EMAIL + ADMIN_PASSWORD terisi: buat akun admin.
 *  - SEED_DEMO_DATA=true: akun demo (sama dengan di aplikasi) + pesanan/ulasan contoh. HANYA untuk pengembangan.
 */
import 'reflect-metadata';
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { buildDbOptions } from '../config/database.config';
import { OrderStatus, PaymentMethod, SellerOrderStatus, UserRole } from '../common/enums';
import { Order, OrderItem, Product, Review, SellerOrder, User } from '../entities';

type P = [id: string, name: string, category: string, price: number, unit: string, rating: number, reviews: number, stock: number, seller: string, location: string, description: string];

const CATALOG: P[] = [
  ['p1', 'Kompos Organik Premium', 'Kompos', 45000, 'karung 5 kg', 4.8, 126, 40, 'Bank Sampah Hijau Lestari', 'Kab. Tegal', 'Kompos matang dari sisa sayur dan daun, bertekstur remah dan tidak berbau menyengat. Data dummy untuk demo.'],
  ['p2', 'Kompos Granul Siap Pakai', 'Kompos', 32000, 'kemasan 1 kg', 4.7, 88, 25, 'Griya Kompos Mandiri', 'Kota Semarang', 'Kompos berbentuk granul yang praktis ditabur, cocok untuk tanaman pot dan kebun kecil. Data dummy untuk demo.'],
  ['p3', 'Kompos Kascing (Kompos Cacing)', 'Kompos', 55000, 'karung 5 kg', 4.6, 64, 18, 'Griya Kompos Mandiri', 'Kota Semarang', 'Kascing hasil olahan cacing tanah, kaya unsur hara dan gembur untuk media tanam. Data dummy untuk demo.'],
  ['p4', 'Pupuk Kompos Organik', 'Kompos', 70000, 'karung 10 kg', 4.9, 203, 52, 'Tani Lestari', 'Kota Bandung', 'Pupuk kompos untuk tanaman sayur dan buah di pot maupun kebun. Data dummy untuk demo.'],
  ['p5', 'Pupuk Organik Cair (POC)', 'Kompos', 25000, 'botol 1 L', 4.5, 47, 33, 'Eco Garden', 'Kab. Brebes', 'Pupuk cair dari fermentasi sisa organik, dipakai dengan pengenceran sesuai petunjuk. Data dummy untuk demo.'],
  ['p6', 'Kompos Daun Kering', 'Kompos', 30000, 'karung 5 kg', 4.4, 29, 60, 'Griya Kompos Mandiri', 'Kota Semarang', 'Kompos dari daun kering yang sudah terurai, ringan dan mudah dicampur ke media tanam. Data dummy untuk demo.'],
  ['p7', 'Komposter Ember 20 L', 'Kompos', 85000, 'per unit', 4.7, 71, 14, 'Eco Garden', 'Kab. Brebes', 'Ember komposter berpenutup untuk skala rumah tangga. Data dummy untuk demo.'],
  ['p8', 'Starter Dekomposer', 'Kompos', 18000, 'botol 250 ml', 4.3, 35, 45, 'Tani Lestari', 'Kota Bandung', 'Starter pembantu penguraian bahan organik. Data dummy untuk demo.'],
];

const DEMO_OWNED = new Set(['p1', 'p2', 'p3', 'p6']); // nama toko tampil "Mitra Demo", sama dengan ProductRepository._demoOwned di Flutter
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

async function main() {
  const ds = new DataSource(buildDbOptions(process.env));
  await ds.initialize();
  await ds.runMigrations();
  const users = ds.getRepository(User);

  const mkUser = async (email: string, name: string, role: UserRole, password: string) => {
    const existing = await users.findOne({ where: { email } });
    if (existing) return existing;
    return users.save(users.create({ email, name, role, passwordHash: await bcrypt.hash(password, 12) }));
  };

  // ---- admin
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    await mkUser(process.env.ADMIN_EMAIL.toLowerCase(), 'Admin EcoHome', UserRole.admin, process.env.ADMIN_PASSWORD);
    console.log(`Admin siap: ${process.env.ADMIN_EMAIL}`);
  }

  const demo = process.env.SEED_DEMO_DATA === 'true';
  let seller: User | undefined;
  let buyer: User | undefined;
  if (demo) {
    buyer = await mkUser('demo@ecohome.id', 'Pengguna Demo', UserRole.pembeli, 'demo1234');
    seller = await mkUser('mitra@ecohome.id', 'Mitra Demo', UserRole.penjual, 'mitra1234');
  }

  // ---- katalog
  const productRepo = ds.getRepository(Product);
  if ((await productRepo.count()) === 0) {
    await productRepo.save(CATALOG.map(([id, name, category, price, unit, rating, reviews, stock, sellerName, location, description]) =>
      productRepo.create({
        id, name, category, price, unit, rating, reviews, stock, location, description,
        seller: demo && DEMO_OWNED.has(id) ? 'Mitra Demo' : sellerName,
        // Mode demo: semua produk dimiliki penjual demo supaya setiap pesanan punya penjual yang memprosesnya.
        ownerId: demo ? seller!.id : null,
      })));
    console.log(`Katalog: ${CATALOG.length} produk contoh`);
  }

  // ---- data contoh (hanya demo)
  if (demo && buyer && seller && (await ds.getRepository(Order).count()) === 0) {
    // Pembeli contoh yang tidak bisa dipakai login (kata sandi acak, tidak disimpan).
    const sample = await mkUser('pembeli.contoh@ecohome.id', 'Pembeli Contoh', UserRole.pembeli, randomBytes(24).toString('hex'));

    type L = [productId: string, qty: number];
    const mk = async (id: string, who: User, recipient: string, city: string, date: Date, shipping: number, status: OrderStatus, soStatus: SellerOrderStatus, method: PaymentMethod, lines: L[]) => {
      const prods = await productRepo.findBy(lines.map(([pid]) => ({ id: pid })));
      const byId = new Map(prods.map((p) => [p.id, p]));
      const subtotal = lines.reduce((s, [pid, q]) => s + byId.get(pid)!.price * q, 0);
      await ds.manager.save(Order, ds.manager.create(Order, {
        id, buyerId: who.id, status, subtotal, shipping, total: subtotal + shipping, courier: 'Reguler', method,
        recipient, phone: '081200000000', address: city ? 'Alamat contoh' : '', city, createdAt: date,
      }));
      const groups = new Map<string | null, L[]>();
      for (const l of lines) {
        const k = byId.get(l[0])!.ownerId;
        groups.set(k, [...(groups.get(k) ?? []), l]);
      }
      let n = 0;
      for (const [ownerId, ls] of groups) {
        n += 1;
        const so = await ds.manager.save(SellerOrder, ds.manager.create(SellerOrder, {
          id: `${id}-${n}`, orderId: id, sellerId: ownerId, status: soStatus, shipping: n === 1 ? shipping : 0, createdAt: date,
        }));
        await ds.manager.save(OrderItem, ls.map(([pid, q]) => ds.manager.create(OrderItem, {
          orderId: id, sellerOrderId: so.id, productId: pid, name: byId.get(pid)!.name, unit: byId.get(pid)!.unit, qty: q, price: byId.get(pid)!.price,
        })));
      }
    };

    // Dua pesanan contoh untuk pembeli demo (EH-CONTOH-01/02 di Flutter).
    await mk('EH-CONTOH-01', buyer, 'Pengguna Demo', 'Kota Semarang', daysAgo(24), 10000, OrderStatus.selesai, SellerOrderStatus.selesai, PaymentMethod.cod, [['p1', 2]]);
    await mk('EH-CONTOH-02', buyer, 'Pengguna Demo', 'Kota Semarang', daysAgo(15), 10000, OrderStatus.dikirim, SellerOrderStatus.dikirim, PaymentMethod.cod, [['p2', 1], ['p5', 1]]);
    // Dua pesanan masuk untuk penjual demo (EH-MITRA-001/002 di Flutter).
    await mk('EH-MITRA-001', sample, 'Ayu Pratiwi', 'Kota Bandung', daysAgo(1), 10000, OrderStatus.diproses, SellerOrderStatus.baru, PaymentMethod.cod, [['p1', 2]]);
    await mk('EH-MITRA-002', sample, 'Rizky Maulana', 'Kab. Tegal', daysAgo(3), 12000, OrderStatus.selesai, SellerOrderStatus.selesai, PaymentMethod.cod, [['p2', 2]]);

    const rv = ds.getRepository(Review);
    const reviews: [string, string, number, string, number][] = [
      ['p1', 'Rina Wulandari', 5, 'Kompos remah dan tidak berbau menyengat. Cocok untuk tanaman di pot.', 6],
      ['p1', 'Budi Santoso', 4, 'Kemasan rapi dan pengiriman cepat. Semoga stoknya selalu ada.', 14],
      ['p2', 'Siti Aminah', 5, 'Granulnya rapi dan mudah ditabur. Tanaman pot jadi subur.', 9],
      ['p2', 'Agus Pratama', 4, 'Butirannya seragam dan packing aman.', 21],
      ['p4', 'Dewi Lestari', 5, 'Cocok untuk tanaman sayur di kebun belakang rumah.', 11],
    ];
    await rv.save(reviews.map(([productId, authorName, rating, comment, d], i) =>
      rv.create({ id: `rv-contoh-${i + 1}`, productId, authorName, rating, comment, createdAt: daysAgo(d) })));
    console.log('Data demo: akun demo@ecohome.id / mitra@ecohome.id, 4 pesanan, 5 ulasan');
  }

  await ds.destroy();
}

main().catch((e) => { console.error(e); process.exit(1); });
