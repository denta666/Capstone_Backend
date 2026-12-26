export function formatRupiah(n: number): string {
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(n || 0));
}

export function formatTanggal(d?: string | null): string {
  if (!d) return '-';
  return new Date(d).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export const ORDER_STATUS: Record<string, [string, string]> = {
  menungguPembayaran: ['Menunggu bayar', 'warn'],
  diproses: ['Diproses', 'info'],
  dikirim: ['Dikirim', 'info'],
  selesai: ['Selesai', ''],
  dibatalkan: ['Dibatalkan', 'bad'],
};

export const PAY_STATUS: Record<string, [string, string]> = {
  settlement: ['Lunas', ''],
  pending: ['Pending', 'warn'],
  denied: ['Ditolak', 'bad'],
  cancelled: ['Batal', 'bad'],
  expired: ['Kedaluwarsa', 'bad'],
};

export const APP_STATUS: Record<string, [string, string]> = {
  menunggu: ['Menunggu', 'warn'],
  disetujui: ['Disetujui', ''],
  ditolak: ['Ditolak', 'bad'],
};

export const METHOD_LABEL: Record<string, string> = {
  transferBank: 'Transfer bank',
  eWallet: 'E-wallet',
  qris: 'QRIS',
  cod: 'COD',
};

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const host = (import.meta.env.VITE_API_HOST || '').replace(/\/+$/, '');
  return host ? `${host}${url.startsWith('/') ? '' : '/'}${url}` : url;
}
