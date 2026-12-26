import { Injectable } from '@nestjs/common';
import { Order } from '../entities';
import { GatewaySession, GatewayStatus, PaymentGateway } from './payment-gateway';

/** SIMULASI untuk pengembangan: tidak menghubungi Midtrans. Hasil dipicu lewat endpoint simulate. */
@Injectable()
export class MockPaymentGateway extends PaymentGateway {
  readonly provider = 'mock';
  async createSession(order: Order): Promise<GatewaySession> {
    return { token: `SIMULASI-${order.id}`, redirectUrl: null };
  }
  async fetchStatus(): Promise<GatewayStatus | null> { return null; }
}
