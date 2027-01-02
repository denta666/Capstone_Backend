/** Daftar izin bawaan EcoHome: [nama, penjelasan]. */
export const PERMISSIONS: [string, string][] = [
  ['dashboard.view', 'Melihat ringkasan statistik platform di panel admin'],

  ['user.view', 'Melihat daftar dan detail semua pengguna'],
  ['user.edit', 'Mengubah data/peran pengguna'],

  ['seller_application.view', 'Melihat pengajuan menjadi penjual'],
  ['seller_application.review', 'Menyetujui atau menolak pengajuan penjual'],

  ['product.view', 'Melihat daftar dan detail semua produk (termasuk yang nonaktif)'],
  ['product.create', 'Menambah produk milik sendiri di toko'],
  ['product.edit', 'Mengubah produk siapa pun (moderasi, mis. menonaktifkan)'],
  ['product.edit.own', 'Mengubah produk milik sendiri'],
  ['product.delete', 'Menghapus produk siapa pun dari katalog'],

  ['order.view', 'Melihat semua pesanan di platform'],
  ['order.create', 'Membuat pesanan dan membayar sebagai pembeli'],
  ['order.view.own', 'Melihat pesanan milik sendiri sebagai pembeli'],
  ['seller_order.view.own', 'Melihat pesanan masuk ke toko sendiri'],
  ['seller_order.update.own', 'Memproses dan mengubah status pesanan toko sendiri'],

  ['review.create', 'Menulis ulasan untuk produk yang sudah dibeli'],
  ['review.delete', 'Menghapus ulasan yang melanggar aturan'],

  ['production.manage.own', 'Mencatat dan melihat catatan produksi kompos milik sendiri'],

  ['feedback.create', 'Mengirim feedback tentang aplikasi'],
  ['feedback.view', 'Melihat semua feedback yang masuk'],

  ['balance.view.own', 'Melihat saldo dan riwayat pencairan milik sendiri'],
  ['bank_account.manage.own', 'Mengisi dan mengubah rekening pencairan milik sendiri'],
  ['payout.view', 'Melihat saldo semua penjual dan riwayat pencairan'],
  ['payout.create', 'Mencatat pencairan dana ke penjual setelah transfer manual'],

  ['rbac.view', 'Melihat daftar peran dan izin'],
  ['rbac.manage', 'Mengubah peran dan izin (hak tertinggi)'],
  ['audit.view', 'Melihat catatan aktivitas admin'],
];

const BUYER = ['order.create', 'order.view.own', 'review.create', 'feedback.create'];
const SELLER = [
  ...BUYER,
  'product.create', 'product.edit.own', 'seller_order.view.own', 'seller_order.update.own',
  'production.manage.own', 'balance.view.own', 'bank_account.manage.own',
];

/** Peran bawaan: [nama, penjelasan, isSystem, daftar izin]. '*' = semua izin. */
export const ROLES: [string, string, boolean, string[]][] = [
  ['admin', 'Administrator dengan akses penuh ke seluruh platform', true, ['*']],
  [
    'admin_keuangan',
    'Staf keuangan: mengelola pencairan dana penjual dan melihat pesanan.',
    false,
    ['dashboard.view', 'order.view', 'payout.view', 'payout.create', 'audit.view'],
  ],
  [
    'moderator',
    'Moderator konten: meninjau pengajuan penjual, produk, ulasan, dan feedback.',
    false,
    [
      'dashboard.view', 'user.view', 'seller_application.view', 'seller_application.review',
      'product.view', 'product.edit', 'product.delete', 'review.delete', 'feedback.view', 'order.view',
    ],
  ],
  ['penjual', 'Pemilik toko kompos: mengelola produk, pesanan masuk, produksi, dan saldo', true, SELLER],
  ['pembeli', 'Pengguna biasa/pelanggan: membeli produk, menulis ulasan, mengirim feedback', true, BUYER],
];