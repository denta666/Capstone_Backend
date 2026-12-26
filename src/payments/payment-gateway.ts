import { PaymentResult } from '../common/enums';
import { Order, User } from '../entities';

export interface GatewaySession { token: string; redirectUrl: string | null }

/** Status transaksi dari gateway, sudah dinormalisasi. */
export interface GatewayStatus { result: PaymentResult; grossAmount: number; raw: unknown }

/**
 * Kontrak gateway di sisi server. Padanan `PaymentService` di Flutter:
 * ganti implementasi lewat PAYMENT_PROVIDER, tanpa mengubah alur lain.
 */
export abstract class PaymentGateway {
  abstract readonly provider: string;
  abstract createSession(order: Order, buyer: User): Promise<GatewaySession>;
  /** Tanya status ke gateway (untuk sinkronisasi manual saat webhook belum sampai). */
  abstract fetchStatus(orderId: string): Promise<GatewayStatus | null>;
}
