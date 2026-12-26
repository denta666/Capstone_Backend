import { Order, SellerOrder } from '../entities';

/** Bentuk sama dengan OrderRecord di Flutter. */
export function toOrderDto(o: Order) {
  const lines = (o.items ?? []).map((i) => ({ productId: i.productId, name: i.name, unit: i.unit, qty: i.qty, price: i.price }));
  return {
    id: o.id,
    ownerEmail: o.buyer?.email,
    date: o.createdAt,
    lines,
    shipping: o.shipping,
    subtotal: o.subtotal,
    total: o.total,
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
    status: o.status,
    address: { recipient: o.recipient, phone: o.phone, address: o.address, city: o.city },
    courier: o.courier,
    method: o.method,
    note: o.note,
    expiresAt: o.expiresAt,
    paidAt: o.paidAt,
  };
}

/** Bentuk sama dengan SellerOrder di Flutter. */
export function toSellerOrderDto(s: SellerOrder) {
  const lines = (s.items ?? []).map((i) => ({ name: i.name, unit: i.unit, qty: i.qty, price: i.price }));
  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.price, 0);
  return {
    id: s.id,
    orderId: s.orderId,
    sellerEmail: s.seller?.email ?? null,
    buyerName: s.order?.recipient,
    buyerCity: s.order?.city ?? '',
    date: s.createdAt,
    lines,
    shipping: s.shipping,
    subtotal,
    total: subtotal + s.shipping,
    itemCount: lines.reduce((sum, l) => sum + l.qty, 0),
    status: s.status,
  };
}
