import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { num } from '../config/env';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Pengirim email berbasis SMTP (kompatibel Gmail App Password, Brevo, Mailtrap,
 * Resend SMTP, dll.). Jika SMTP_HOST belum diisi saat pengembangan, tautan reset
 * dicetak ke log server supaya alur tetap bisa diuji lokal.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly publicBaseUrl: string;
  private readonly isProd: boolean;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST')?.trim();
    const port = num(this.config.get<string>('SMTP_PORT'), 587);
    const secure = this.config.get<string>('SMTP_SECURE') === 'true' || port === 465;
    const user = this.config.get<string>('SMTP_USER')?.trim();
    const pass = this.config.get<string>('SMTP_PASS');

    this.from =
      this.config.get<string>('MAIL_FROM')?.trim() ||
      (user ? `EcoHome <${user}>` : 'EcoHome <no-reply@ecohome.local>');
    this.publicBaseUrl = (
      this.config.get<string>('PUBLIC_BASE_URL')?.trim() ||
      `http://localhost:${num(this.config.get<string>('PORT'), 3100)}`
    ).replace(/\/+$/, '');
    this.isProd = this.config.get<string>('NODE_ENV') === 'production';

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        ...(user && pass ? { auth: { user, pass } } : {}),
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      this.log.log(`SMTP aktif: ${host}:${port} (secure=${secure})`);
    } else {
      this.transporter = null;
      this.log.warn('SMTP_HOST belum diisi: email reset kata sandi hanya dicetak ke log saat mode non-production');
    }
  }

  get isConfigured(): boolean {
    return this.transporter !== null;
  }

  async sendPasswordReset(to: string, name: string, token: string): Promise<void> {
    const resetUrl = `${this.publicBaseUrl}/reset-password.html?token=${encodeURIComponent(token)}`;
    const safeName = escapeHtml(name || 'Pengguna');
    const safeUrl = escapeHtml(resetUrl);

    if (!this.transporter) {
      if (this.isProd) {
        this.log.error(`SMTP_HOST belum dikonfigurasi di production; email reset untuk ${to} tidak dikirim.`);
      } else {
        this.log.warn(`[DEV] Tautan reset kata sandi untuk ${to}: ${resetUrl}`);
      }
      return;
    }

    const subject = 'Atur Ulang Kata Sandi — EcoHome';
    const text = [
      `Halo ${name || 'Pengguna'},`,
      '',
      'Kami menerima permintaan untuk mengatur ulang kata sandi akun EcoHome kamu.',
      'Buka tautan berikut (berlaku 30 menit):',
      resetUrl,
      '',
      'Jika kamu tidak merasa meminta ini, abaikan email ini.',
      '',
      'Salam,',
      'Tim EcoHome',
    ].join('\n');

    const html = `<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px;background:#f3f6f2;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#14231a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e1e9e2;border-radius:16px;padding:28px;">
    <div style="font-size:18px;font-weight:800;color:#1f8a4c;margin-bottom:16px;">EcoHome</div>
    <h1 style="font-size:20px;margin:0 0 12px;">Atur ulang kata sandi</h1>
    <p style="margin:0 0 12px;line-height:1.55;">Halo <b>${safeName}</b>,</p>
    <p style="margin:0 0 20px;line-height:1.55;">Kami menerima permintaan untuk mengatur ulang kata sandi akun EcoHome kamu. Klik tombol di bawah untuk membuat kata sandi baru (berlaku <b>30 menit</b>).</p>
    <p style="margin:0 0 22px;text-align:center;">
      <a href="${safeUrl}" style="display:inline-block;background:#1f8a4c;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">Atur Ulang Kata Sandi</a>
    </p>
    <p style="margin:0 0 8px;font-size:12px;color:#5f7266;word-break:break-all;">Atau salin tautan ini ke browser:<br>${safeUrl}</p>
    <hr style="border:0;border-top:1px solid #e1e9e2;margin:20px 0;">
    <p style="margin:0;font-size:12px;color:#5f7266;line-height:1.5;">Jika kamu tidak merasa meminta pengaturan ulang kata sandi, abaikan saja email ini. Kata sandimu tetap aman.</p>
  </div>
</body>
</html>`;

    await this.transporter.sendMail({ from: this.from, to, subject, text, html });
  }
}
