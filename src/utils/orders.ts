import type { CatalogGame, OrderRecord, OrderStatus, PaymentMethodCode } from '../types/store';
import { validateGameAccountId } from './gameAccounts.ts';

export function generateInvoiceCode(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const randomPart = Math.floor(1000 + Math.random() * 9000);
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `ALFA-${year}${month}${day}-${randomPart}${suffix}`;
}

export function normalizeWhatsapp(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.startsWith('62')) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function maskWhatsapp(raw: string): string {
  const clean = normalizeWhatsapp(raw);
  if (clean.length <= 6) return '••••••';
  const head = clean.slice(0, 4);
  const tail = clean.slice(-4);
  return `${head}••••${tail}`;
}

export interface CheckoutValidationInput {
  game?: Pick<CatalogGame, 'id' | 'name' | 'zoneRequired' | 'zoneLabel'>;
  playerId: string;
  serverZone: string;
  zoneRequired: boolean;
  whatsapp: string;
  itemId: string | null;
  customError?: string;
}

export function validateCheckoutForm(input: CheckoutValidationInput): {
  valid: boolean;
  errors: Record<string, string>;
  targetAccountKey?: string;
} {
  const errors: Record<string, string> = {};
  const trimmedPlayer = input.playerId.trim();
  const trimmedZone = input.serverZone.trim();
  const cleanWa = normalizeWhatsapp(input.whatsapp);
  let targetAccountKey = trimmedZone ? `${trimmedPlayer}(${trimmedZone})` : trimmedPlayer;

  if (input.game) {
    const accountCheck = validateGameAccountId(input.game, trimmedPlayer, trimmedZone);
    if (!accountCheck.valid) {
      if (accountCheck.errors.playerId) errors.playerId = accountCheck.errors.playerId;
      if (accountCheck.errors.serverZone) errors.serverZone = accountCheck.errors.serverZone;
    }
    targetAccountKey = accountCheck.targetAccountKey;
  } else {
    if (trimmedPlayer.length < 3 || trimmedPlayer.length > 50) {
      errors.playerId = 'Masukkan User ID akun game yang valid (min. 3 karakter).';
    }
    if (input.zoneRequired && (trimmedZone.length < 1 || trimmedZone.length > 30)) {
      errors.serverZone = 'Masukkan Server / Zone ID akun game.';
    }
  }

  if (cleanWa.length < 9 || cleanWa.length > 16) {
    errors.whatsapp = 'Masukkan nomor WhatsApp aktif untuk bukti transaksi (9-16 digit).';
  }
  if (input.customError) {
    errors.itemId = input.customError;
  } else if (!input.itemId) {
    errors.itemId = 'Pilih nominal top-up terlebih dahulu.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    targetAccountKey,
  };
}

/**
 * Pembeli hanya dapat mengonfirmasi pembayaran (pending -> paid).
 * Status processing dan success hanya boleh ditetapkan setelah verifikasi & pengiriman resmi (Admin / H2H Provider).
 */
export function getNextBuyerConfirmStatus(current: OrderStatus): OrderStatus | null {
  if (current === 'pending') {
    return 'paid';
  }
  return null;
}

export function getNextAutoStatus(current: OrderStatus): OrderStatus | null {
  return getNextBuyerConfirmStatus(current);
}

export interface OrderStatusMeta {
  label: string;
  description: string;
  toneClass: string;
}

export function getOrderStatusMeta(status: OrderStatus): OrderStatusMeta {
  switch (status) {
    case 'pending':
      return {
        label: 'Menunggu Pembayaran',
        description: 'Silakan selesaikan pembayaran via DANA / GoPay / QRIS tepat sesuai nominal tagihan.',
        toneClass: 'text-amber-700 bg-amber-50 border-amber-200',
      };
    case 'paid':
      return {
        label: 'Pembayaran Dikonfirmasi',
        description: 'Konfirmasi bayar diterima. Dana dan ID Game Anda sedang diverifikasi sebelum pengiriman resmi.',
        toneClass: 'text-sky-700 bg-sky-50 border-sky-200',
      };
    case 'processing':
      return {
        label: 'Diproses ke Server Game',
        description: 'Sistem sedang meneruskan top-up ke ID akun game tujuan Anda.',
        toneClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
      };
    case 'success':
      return {
        label: 'Sukses Terkirim Resmi',
        description: 'Top-up telah resmi dikirim ke ID akun game tujuan sesuai Serial Number / Referensi di bawah.',
        toneClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      };
    case 'failed':
      return {
        label: 'Gagal / Dibatalkan',
        description: 'Transaksi dibatalkan atau ID tidak valid. Silakan buat pesanan ulang atau cek detail invoice.',
        toneClass: 'text-rose-700 bg-rose-50 border-rose-200',
      };
  }
}

export function generateVirtualAccountNumber(method: PaymentMethodCode, phoneSeed = '0895385979529'): string {
  const digits = phoneSeed.replace(/[^0-9]/g, '').slice(-10).padStart(10, '0');
  switch (method) {
    case 'VA_BCA':
      return `3901${digits}`;
    case 'VA_BRI':
      return `88810${digits}`;
    case 'VA_MANDIRI':
      return `89508${digits}`;
    case 'VA_BNI':
      return `8810${digits}`;
    default:
      return phoneSeed;
  }
}

export interface OrderSummaryMetrics {
  totalOrders: number;
  successOrders: number;
  pendingOrders: number;
  grossRevenue: number;
  estimatedProfit: number;
}

export function summarizeOrders(orders: OrderRecord[]): OrderSummaryMetrics {
  let successOrders = 0;
  let pendingOrders = 0;
  let grossRevenue = 0;
  let estimatedProfit = 0;

  for (const order of orders) {
    if (order.status === 'success') {
      successOrders += 1;
      grossRevenue += order.totalAmount;
      if (order.totalAmount > 0) {
        estimatedProfit += Math.max(0, order.itemPrice - order.costPrice);
      }
    } else if (order.status === 'pending' || order.status === 'paid' || order.status === 'processing') {
      pendingOrders += 1;
    }
  }

  return {
    totalOrders: orders.length,
    successOrders,
    pendingOrders,
    grossRevenue,
    estimatedProfit,
  };
}
