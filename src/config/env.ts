/** Validasi env saat start: gagal cepat daripada jalan dengan konfigurasi setengah benar. */
export function validateEnv(raw: Record<string, unknown>): Record<string, unknown> {
  const env = raw as Record<string, string | undefined>;
  const errors: string[] = [];

  const need = (k: string) => {
    if (!env[k]) errors.push(`${k} wajib diisi`);
  };
  ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_SECRET', 'JWT_REFRESH_SECRET'].forEach(need);

  for (const k of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    if (env[k] && env[k]!.length < 32) errors.push(`${k} minimal 32 karakter`);
  }
  if (env.JWT_SECRET && env.JWT_SECRET === env.JWT_REFRESH_SECRET) {
    errors.push('JWT_SECRET dan JWT_REFRESH_SECRET harus berbeda');
  }

  const provider = env.PAYMENT_PROVIDER ?? 'mock';
  if (!['mock', 'midtrans'].includes(provider)) errors.push('PAYMENT_PROVIDER harus mock atau midtrans');
  if (provider === 'midtrans') need('MIDTRANS_SERVER_KEY');
  if (provider === 'mock' && env.NODE_ENV === 'production') {
    errors.push('PAYMENT_PROVIDER=mock tidak boleh dipakai di production');
  }

  if (env.PLAYSTORE_URL && !env.PLAYSTORE_URL.startsWith('https://play.google.com/')) {
    errors.push('PLAYSTORE_URL harus diawali https://play.google.com/');
  }

  const payoutProvider = env.PAYOUT_PROVIDER ?? 'manual';
  if (!['manual', 'midtrans'].includes(payoutProvider)) errors.push('PAYOUT_PROVIDER harus manual atau midtrans');
  if (payoutProvider === 'midtrans' && !env.IRIS_API_KEY) errors.push('IRIS_API_KEY wajib diisi jika PAYOUT_PROVIDER=midtrans');

  if (env.SMTP_HOST) {
    const smtpPort = Number(env.SMTP_PORT ?? '587');
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      errors.push('SMTP_PORT harus berupa angka 1-65535');
    }
    if (env.SMTP_USER && !env.SMTP_PASS) {
      errors.push('SMTP_PASS wajib diisi jika SMTP_USER diisi');
    }
  }

  if (errors.length) throw new Error(`Konfigurasi .env tidak valid:\n - ${errors.join('\n - ')}`);
  return raw;
}

export const num = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== '' ? n : d;
};
