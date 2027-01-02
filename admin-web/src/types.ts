export type UserRole = 'pembeli' | 'penjual' | 'admin';
export type OrderStatus =
  | 'menungguPembayaran'
  | 'diproses'
  | 'dikirim'
  | 'selesai'
  | 'dibatalkan';
export type PaymentStatus =
  | 'settlement'
  | 'pending'
  | 'denied'
  | 'cancelled'
  | 'expired';
export type ApplicationStatus = 'menunggu' | 'disetujui' | 'ditolak';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  address?: string;
  createdAt?: string;
}

export interface AuthSession {
  access: string;
  refresh: string;
  user: AdminUser;
}

export interface PagedResponse<T> {
  items: T[];
  total: number;
}

export interface DashboardStats {
  users: { total: number; pembeli: number; penjual: number; admin: number };
  products: { total: number; listed: number };
  orders: { total: number; byStatus: Partial<Record<OrderStatus, number>> };
  revenue: number;
  pendingApplications: number;
  daily: { date: string; orders: number; gmv: number }[];
  needRefund: {
    id: string;
    refundAmount: number;
    refundStatus: string;
    recipient: string;
    createdAt: string;
  }[];
}

export interface SellerApplication {
  id: string;
  email: string;
  storeName: string;
  productTypes: string[];
  source: string;
  city: string;
  address: string;
  phone: string;
  description: string;
  submittedAt: string;
  status: ApplicationStatus;
  rejectionNote: string | null;
  decidedAt: string | null;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  unit: string;
  stock: number;
  imageUrl: string | null;
  seller: string;
  ownerEmail: string | null;
  isActive: boolean;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  isListed: boolean;
}

export interface OrderLine {
  productId: string | null;
  name: string;
  unit: string;
  qty: number;
  price: number;
}

export interface Order {
  id: string;
  ownerEmail: string;
  date: string;
  lines: OrderLine[];
  shipping: number;
  subtotal: number;
  total: number;
  itemCount: number;
  status: OrderStatus;
  address: { recipient: string; phone: string; address: string; city: string };
  method: string;
  paymentStatus: PaymentStatus | null;
}

export interface PayoutDueItem {
  sellerId: string;
  name: string;
  email: string;
  storeName: string;
  available: number;
  pending: number;
  outstanding: number;
  bank: { bankName: string; accountNumber: string; accountName: string } | null;
}

export interface PayoutDueResponse {
  config: { commissionPercent: number; holdDays: number; minAmount: number };
  items: PayoutDueItem[];
}

export interface PayoutHistoryItem {
  id: string;
  amount: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string | null;
  note: string | null;
  paidBy: string;
  status: string;
  provider: string;
  createdAt: string;
  sellerName: string;
  sellerEmail: string;
}

export interface FeedbackItem {
  id: string;
  email: string;
  rating: number;
  category: string;
  message: string;
  screenshotUrl: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  adminId: string | null;
  adminEmail: string;
  method: string;
  path: string;
  statusCode: number;
  body: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}
