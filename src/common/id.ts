import { randomBytes } from 'crypto';

/** ID pendek yang mudah dibaca, mis. EH-20261111-K3F9QZ. */
export function newOrderId(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `EH-${ymd}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export function newId(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString('hex')}`;
}
