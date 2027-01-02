import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, In } from 'typeorm';
import { UserRole } from '../common/enums';
import { SellerApplication, User } from '../entities';
import { Payout, SellerBankAccount } from './payouts.entities';
import { NotificationsService } from '../notifications/notifications.service';

function envNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

export interface Balance {
  /** Seluruh hak penjual dari pesanan Selesai (produk - komisi + ongkir). */
  totalEarned: number;
  /** Sudah lewat masa tahan, boleh dicairkan (belum dikurangi pencairan). */
  availableEarned: number;
  paidOut: number;
  /** Yang bisa dicairkan sekarang. */
  available: number;
  /** Masih ditahan (masa komplain). */
  pending: number;
  /** Semua yang belum ditransfer, termasuk yang masih ditahan. */
  outstanding: number;
}

const rupiah = (n: number) => 'Rp ' + n.toLocaleString('id-ID');
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Saldo penjual dihitung langsung dari pesanan berstatus `selesai` dikurangi pencairan,
 * jadi tidak ada tabel saldo yang bisa tidak sinkron. Pengaturan lewat .env:
 *   COMMISSION_PERCENT (bawaan 0), PAYOUT_HOLD_DAYS (bawaan 3), PAYOUT_MIN_AMOUNT (bawaan 50000).
 */
@Injectable()
export class PayoutsService {
  private readonly log = new Logger(PayoutsService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly configService: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  get config() {
    return {
      commissionPercent: envNumber('COMMISSION_PERCENT', 0, 0, 50),
      holdDays: envNumber('PAYOUT_HOLD_DAYS', 3, 0, 60),
      minAmount: envNumber('PAYOUT_MIN_AMOUNT', 50000, 1, 100_000_000),
    };
  }

  private async compute(m: EntityManager, sellerId?: string): Promise<Map<string, Balance>> {
    const { commissionPercent, holdDays } = this.config;
    const cutoff = Date.now() - holdDays * 86_400_000;
    const params = sellerId ? [sellerId] : [];
    const orders: { sellerId: string; shipping: number; doneAt: Date; gross: number }[] = await m.query(
      `SELECT so.seller_id AS "sellerId", so.shipping AS shipping,
              COALESCE(so.completed_at, so.updated_at) AS "doneAt",
              COALESCE(SUM(oi.price * oi.qty), 0)::int AS gross
         FROM seller_orders so
         JOIN orders o ON o.id = so.order_id
         LEFT JOIN order_items oi ON oi.seller_order_id = so.id
        WHERE so.status = 'selesai'
          AND so.seller_id IS NOT NULL
          AND o.method <> 'cod'
          ${sellerId ? 'AND so.seller_id = $1' : ''}
        GROUP BY so.id`,
      params,
    );
    const paid: { sellerId: string; paid: number }[] = await m.query(
      `SELECT seller_id AS "sellerId", COALESCE(SUM(amount), 0)::int AS paid FROM payouts
        ${sellerId ? 'WHERE seller_id = $1' : ''} GROUP BY seller_id`,
      params,
    );

    const result = new Map<string, Balance>();
    const get = (id: string) => {
      let b = result.get(id);
      if (!b) {
        b = { totalEarned: 0, availableEarned: 0, paidOut: 0, available: 0, pending: 0, outstanding: 0 };
        result.set(id, b);
      }
      return b;
    };
    for (const o of orders) {
      const commission = Math.floor((o.gross * commissionPercent) / 100);
      const net = o.gross - commission + o.shipping;
      const b = get(o.sellerId);
      b.totalEarned += net;
      if (new Date(o.doneAt).getTime() <= cutoff) b.availableEarned += net;
    }
    for (const p of paid) get(p.sellerId).paidOut = p.paid;
    for (const b of result.values()) {
      b.available = Math.max(0, b.availableEarned - b.paidOut);
      b.pending = Math.max(0, b.totalEarned - b.availableEarned);
      b.outstanding = Math.max(0, b.totalEarned - b.paidOut);
    }
    return result;
  }

  async balanceOf(sellerId: string, m: EntityManager = this.ds.manager): Promise<Balance> {
    return (await this.compute(m, sellerId)).get(sellerId)
      ?? { totalEarned: 0, availableEarned: 0, paidOut: 0, available: 0, pending: 0, outstanding: 0 };
  }

  // ---------------------------- penjual ----------------------------

  getBank(userId: string) {
    return this.ds.getRepository(SellerBankAccount).findOne({ where: { userId } });
  }

  async saveBank(userId: string, d: { bankName: string; accountNumber: string; accountName: string }) {
    await this.ds.getRepository(SellerBankAccount).save({ userId, ...d, updatedAt: new Date() });
    return this.getBank(userId);
  }

  async summary(sellerId: string) {
    const b = await this.balanceOf(sellerId);
    const cfg = this.config;
    const bank = await this.getBank(sellerId);
    return { ...b, ...cfg, hasBank: !!bank };
  }

  async history(sellerId: string) {
    return this.ds.query(
      `SELECT id, amount, bank_name AS "bankName", account_number AS "accountNumber", reference, note, created_at AS "createdAt"
         FROM payouts WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [sellerId],
    );
  }

  // ------------------------------ admin ------------------------------

  /** Penjual yang punya saldo untuk dicairkan atau masih ditahan, terbesar dulu. */
  async due() {
    const balances = await this.compute(this.ds.manager);
    const ids = [...balances.entries()].filter(([, b]) => b.outstanding > 0).map(([id]) => id);
    if (ids.length === 0) return { config: this.config, items: [] };
    const users = await this.ds.getRepository(User).find({ where: { id: In(ids) } });
    const apps = await this.ds.getRepository(SellerApplication).find({ where: { userId: In(ids) } });
    const banks = await this.ds.getRepository(SellerBankAccount).find({ where: { userId: In(ids) } });
    const items = users.map((u) => {
      const b = balances.get(u.id)!;
      const bank = banks.find((x) => x.userId === u.id);
      return {
        sellerId: u.id,
        name: u.name,
        email: u.email,
        storeName: apps.find((a) => a.userId === u.id)?.storeName ?? u.name,
        ...b,
        bank: bank ? { bankName: bank.bankName, accountNumber: bank.accountNumber, accountName: bank.accountName } : null,
      };
    });
    items.sort((a, b) => b.available - a.available);
    return { config: this.config, items };
  }

  allHistory() {
    return this.ds.query(
      `SELECT p.id, p.amount, p.bank_name AS "bankName", p.account_number AS "accountNumber", p.account_name AS "accountName",
              p.reference, p.note, p.paid_by AS "paidBy", p.status, p.provider, p.raw,
              p.created_at AS "createdAt",
              u.name AS "sellerName", u.email AS "sellerEmail"
         FROM payouts p JOIN users u ON u.id = p.seller_id
        ORDER BY p.created_at DESC LIMIT 200`,
    );
  }

  /** Mencatat pencairan admin. Referensi Iris disimpan sebelum memanggil layanan eksternal. */
  async createPayout(
    admin: User,
    dto: { sellerId: string; idempotencyKey: string; amount: number; reference?: string; note?: string },
  ) {
    const reservation = await this.ds.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [dto.sellerId]);
      const seller = await m.findOne(User, { where: { id: dto.sellerId } });
      if (!seller || seller.role !== UserRole.penjual) throw new NotFoundException('Penjual tidak ditemukan');

      const prior = await m.findOne(Payout, {
        where: { sellerId: seller.id, idempotencyKey: dto.idempotencyKey },
      });
      if (prior) {
        return { payout: prior, seller, bank: null, automatic: false, existing: true };
      }

      const pending = await m.findOne(Payout, {
        where: { sellerId: seller.id, provider: 'midtrans-iris', status: 'pending' },
        order: { createdAt: 'DESC' },
      });
      if (pending) {
        if (pending.amount !== dto.amount) {
          throw new ConflictException(
            `Pencairan ${pending.reference} belum terkonfirmasi. Periksa status di Midtrans Iris sebelum membuat pencairan lain.`,
          );
        }
        return { payout: pending, seller, bank: null, automatic: false, existing: true };
      }

      const bank = await m.findOne(SellerBankAccount, { where: { userId: seller.id } });
      if (!bank) throw new ConflictException('Penjual belum mengisi rekening bank');

      const automatic =
        this.configService.get('PAYOUT_PROVIDER') === 'midtrans' &&
        !!this.configService.get<string>('IRIS_API_KEY')?.trim();
      if (automatic && !this.irisBankCode(bank.bankName)) {
        throw new BadRequestException(`Bank "${bank.bankName}" belum didukung untuk pencairan otomatis`);
      }

      const b = await this.balanceOf(seller.id, m);
      const { minAmount } = this.config;
      if (dto.amount > b.available) {
        throw new ConflictException(`Melebihi saldo yang bisa dicairkan (${rupiah(b.available)})`);
      }
      if (dto.amount < minAmount && dto.amount !== b.available) {
        throw new BadRequestException(`Minimal pencairan ${rupiah(minAmount)}, atau cairkan seluruh saldo (${rupiah(b.available)})`);
      }
      const payoutData: {
        sellerId: string;
        idempotencyKey: string;
        amount: number;
        bankName: string;
        accountNumber: string;
        accountName: string;
        reference: string | null;
        note: string | null;
        paidBy: string;
        status: string;
        provider: string;
        raw: unknown;
      } = {
        sellerId: seller.id,
        idempotencyKey: dto.idempotencyKey,
        amount: dto.amount,
        bankName: bank.bankName,
        accountNumber: bank.accountNumber,
        accountName: bank.accountName,
        reference: automatic
          ? `ecohome-${seller.id.slice(0, 8)}-${randomUUID()}`
          : dto.reference || null,
        note: dto.note || null,
        paidBy: admin.email,
        status: automatic ? 'pending' : 'manual',
        provider: automatic ? 'midtrans-iris' : 'manual',
        raw: automatic ? { state: 'reserved' } : null,
      };

      const payout = await m.save(Payout, payoutData);
      return { payout, seller, bank, automatic, existing: false };
    });

    if (reservation.existing) return reservation.payout;
    if (!reservation.automatic) {
      await this.notifications.create({
        userId: reservation.seller.id,
        type: 'payout',
        title: 'Pencairan dicatat',
        body: `Pencairan ${rupiah(dto.amount)} dicatat oleh admin.`,
        link: '/seller/balance',
      });
      return reservation.payout;
    }

    let disbursement: { status: string; raw: Record<string, unknown> };
    try {
      disbursement = await this.disburseViaIris(
        reservation.seller,
        reservation.bank!,
        dto.amount,
        dto.note,
        reservation.payout.reference!,
      );
    } catch (error) {
      this.log.warn(
        `Status pencairan ${reservation.payout.reference} belum terkonfirmasi: ${(error as Error).message}`,
      );
      await this.ds.getRepository(Payout).update(reservation.payout.id, {
        raw: { state: 'unconfirmed', error: (error as Error).message },
      });
      await this.notifications.create({
        userId: reservation.seller.id,
        type: 'payout',
        title: 'Pencairan perlu dikonfirmasi',
        body: `Status pencairan ${rupiah(dto.amount)} belum pasti. Admin akan mencocokkan referensi Iris sebelum mencoba lagi.`,
        link: '/seller/balance',
      });
      return this.ds.getRepository(Payout).findOneByOrFail({ id: reservation.payout.id });
    }

    await this.ds.getRepository(Payout).update(reservation.payout.id, {
      status: disbursement.status,
      raw: disbursement.raw,
    });
    await this.notifications.create({
      userId: reservation.seller.id,
      type: 'payout',
      title: 'Pencairan diproses',
      body: `Pencairan ${rupiah(dto.amount)} dikirim melalui Midtrans Iris.`,
      link: '/seller/balance',
    });
    return this.ds.getRepository(Payout).findOneByOrFail({ id: reservation.payout.id });
  }

  private async disburseViaIris(
    seller: User,
    bank: SellerBankAccount,
    amount: number,
    note?: string,
    payoutRef?: string,
  ): Promise<{ status: string; raw: Record<string, unknown> }> {
    const bankCode = this.irisBankCode(bank.bankName);
    if (!bankCode) throw new BadRequestException(`Bank "${bank.bankName}" belum didukung untuk pencairan otomatis`);

    const key = this.configService.get<string>('IRIS_API_KEY')!.trim();
    const prod = this.configService.get('MIDTRANS_IS_PRODUCTION') === 'true';
    const base = prod ? 'https://app.midtrans.com/iris/api/v2.1' : 'https://app.sandbox.midtrans.com/iris/api/v2.1';
    if (!payoutRef) throw new BadRequestException('Referensi pencairan belum tersedia');
    try {
      const res = await fetch(`${base}/payouts`, {
        method: 'POST',
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        },
        body: JSON.stringify({
          payouts: [{
            payout_ref_id: payoutRef,
            beneficiary_name: bank.accountName,
            beneficiary_account: bank.accountNumber,
            beneficiary_bank: bankCode,
            beneficiary_email: seller.email,
            amount,
            notes: note?.trim() || 'Pencairan saldo EcoHome',
          }],
        }),
      });
      const body: unknown = await res.json().catch(() => ({}));
      if (!isRecord(body)) throw new Error('Respons Midtrans Iris tidak valid');
      const raw = body;
      if (!res.ok) throw new Error(JSON.stringify(raw));
      return { status: 'processing', raw };
    } catch (err) {
      this.log.error(`Pencairan Iris gagal untuk ${seller.email}: ${(err as Error).message}`);
      throw new BadGatewayException('Pencairan otomatis gagal. Gunakan pencatatan pencairan manual.');
    }
  }

  private irisBankCode(bankName: string): string | null {
    const normalized = bankName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const map: Record<string, string> = {
      bca: 'bca',
      bni: 'bni',
      bri: 'bri',
      mandiri: 'mandiri',
      permata: 'permata',
      cimbniaga: 'cimb',
      cimb: 'cimb',
      danamon: 'danamon',
      bsi: 'bsi',
      btn: 'btn',
    };
    return map[normalized] ?? null;
  }
}