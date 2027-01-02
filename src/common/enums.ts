/**
 * Nilai enum SAMA PERSIS dengan nama enum di Flutter (Dart `enum.name`),
 * sehingga di app cukup `Enum.values.byName(json['status'])`.
 */
export enum UserRole {
  pembeli = 'pembeli', penjual = 'penjual', admin = 'admin',
  /** Staf panel admin dengan izin terbatas (lihat tabel roles/permissions). */
  admin_keuangan = 'admin_keuangan', moderator = 'moderator',
}
export enum ApplicationStatus { menunggu = 'menunggu', disetujui = 'disetujui', ditolak = 'ditolak' }
export enum ProductReviewStatus { pending = 'pending', approved = 'approved', rejected = 'rejected' }

export enum OrderStatus {
  menungguPembayaran = 'menungguPembayaran',
  diproses = 'diproses',
  dikirim = 'dikirim',
  selesai = 'selesai',
  dibatalkan = 'dibatalkan',
}

/** Status pesanan versi penjual. `menunggu` = belum dibayar, tidak tampil ke penjual. */
export enum SellerOrderStatus {
  menunggu = 'menunggu',
  baru = 'baru',
  diproses = 'diproses',
  dikirim = 'dikirim',
  selesai = 'selesai',
  dibatalkan = 'dibatalkan',
}

export enum PaymentMethod { transferBank = 'transferBank', eWallet = 'eWallet', qris = 'qris', cod = 'cod' }

/** Mengikuti PaymentResult di Flutter / status transaksi Midtrans. */
export enum PaymentResult {
  settlement = 'settlement',
  pending = 'pending',
  denied = 'denied',
  cancelled = 'cancelled',
  expired = 'expired',
}

export enum ProductionType { kompos = 'kompos', maggot = 'maggot' }
export enum ProductionStatus { berjalan = 'berjalan', selesai = 'selesai', gagal = 'gagal' }
export enum FeedbackCategory { saran = 'saran', masalah = 'masalah', fitur = 'fitur', lainnya = 'lainnya' }

export const PRODUCT_CATEGORIES = ['Kompos', 'Maggot BSF', 'Pupuk Organik', 'Perlengkapan'] as const;

/** Tarif contoh, sama dengan `_couriers` di checkout_screen.dart. Server yang menentukan ongkir. */
export const COURIERS: Record<string, { fee: number; pickup: boolean }> = {
  Reguler: { fee: 10000, pickup: false },
  Ekonomi: { fee: 7000, pickup: false },
  Kilat: { fee: 20000, pickup: false },
  'Ambil sendiri': { fee: 0, pickup: true },
};