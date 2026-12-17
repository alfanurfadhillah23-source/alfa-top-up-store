import type { CatalogGame, CatalogItem, PaymentMethodCode, PaymentMethodDefinition } from '../types/store';

export const PAYMENT_METHODS: PaymentMethodDefinition[] = [
  {
    code: 'DANA',
    label: 'DANA E-Wallet',
    group: 'QRIS & E-Wallet',
    subtitle: 'Pembayaran resmi via DANA tanpa biaya admin tambahan',
    flatFee: 0,
    percentFee: 0,
    instantLabel: 'Gratis Admin',
  },
  {
    code: 'GOPAY',
    label: 'GoPay E-Wallet',
    group: 'QRIS & E-Wallet',
    subtitle: 'Pembayaran resmi via GoPay tanpa biaya admin tambahan',
    flatFee: 0,
    percentFee: 0,
    instantLabel: 'Gratis Admin',
  },
];

export function formatRupiah(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safeAmount.toLocaleString('id-ID')}`;
}

export function getPaymentMethodDefinition(code: PaymentMethodCode): PaymentMethodDefinition {
  return PAYMENT_METHODS.find((m) => m.code === code) ?? PAYMENT_METHODS[0];
}

export function calculatePaymentFee(itemPrice: number, method: PaymentMethodCode): number {
  const safePrice = Math.max(0, Math.round(itemPrice));
  const def = getPaymentMethodDefinition(method);
  const percentPart = Math.round((safePrice * def.percentFee) / 100);
  return def.flatFee + percentPart;
}

export function calculateOrderTotals(
  itemPrice: number,
  method: PaymentMethodCode
): { itemPrice: number; adminFee: number; totalAmount: number } {
  const safePrice = Math.max(0, Math.round(itemPrice));
  const adminFee = calculatePaymentFee(safePrice, method);
  return {
    itemPrice: safePrice,
    adminFee,
    totalAmount: safePrice + adminFee,
  };
}

export function calculateProfitMargin(
  sellingPrice: number,
  costPrice: number
): { profit: number; marginPercent: number } {
  const profit = Math.round(sellingPrice - costPrice);
  const marginPercent = sellingPrice > 0 ? Math.round((profit / sellingPrice) * 1000) / 10 : 0;
  return { profit, marginPercent };
}

export function validateAdminPriceUpdate(
  sellingPrice: number,
  costPrice: number
): { valid: boolean; error?: string } {
  if (!Number.isFinite(sellingPrice) || sellingPrice < 100) {
    return { valid: false, error: 'Harga jual minimal Rp 100.' };
  }
  if (sellingPrice > 100_000_000) {
    return { valid: false, error: 'Harga jual maksimal Rp 100.000.000.' };
  }
  if (!Number.isFinite(costPrice) || costPrice < 0) {
    return { valid: false, error: 'Harga modal tidak boleh negatif.' };
  }
  return { valid: true };
}

export interface CustomNominalQuote {
  valid: boolean;
  quantity: number;
  unitName: string;
  unitSellingPrice: number;
  unitCostPrice: number;
  sellingPrice: number;
  costPrice: number;
  error?: string;
}

export function calculateCustomNominalQuote(
  game: Pick<
    CatalogGame,
    | 'customUnitName'
    | 'customUnitSellingPrice'
    | 'customUnitCostPrice'
  >,
  rawQuantity: number
): CustomNominalQuote {
  const unitName = (game.customUnitName || 'Unit').trim();
  const unitSellingPrice = Math.max(1, Math.round(game.customUnitSellingPrice ?? 200));
  const unitCostPrice = Math.max(0, Math.round(game.customUnitCostPrice ?? 175));

  if (
    !Number.isFinite(rawQuantity) ||
    !Number.isSafeInteger(rawQuantity) ||
    rawQuantity < 1
  ) {
    return {
      valid: false,
      quantity: 0,
      unitName,
      unitSellingPrice,
      unitCostPrice,
      sellingPrice: 0,
      costPrice: 0,
      error: `Masukkan angka jumlah ${unitName} bulat minimal 1.`,
    };
  }

  const sellingPrice = rawQuantity * unitSellingPrice;
  const costPrice = rawQuantity * unitCostPrice;

  if (!Number.isSafeInteger(sellingPrice) || !Number.isSafeInteger(costPrice)) {
    return {
      valid: false,
      quantity: rawQuantity,
      unitName,
      unitSellingPrice,
      unitCostPrice,
      sellingPrice: 0,
      costPrice: 0,
      error: 'Angka melebihi batas perhitungan sistem.',
    };
  }

  if (sellingPrice < 100) {
    return {
      valid: false,
      quantity: rawQuantity,
      unitName,
      unitSellingPrice,
      unitCostPrice,
      sellingPrice,
      costPrice,
      error: 'Total nominal transaksi minimal Rp 100.',
    };
  }

  return {
    valid: true,
    quantity: rawQuantity,
    unitName,
    unitSellingPrice,
    unitCostPrice,
    sellingPrice,
    costPrice,
  };
}

export function buildCustomCatalogItem(
  game: CatalogGame,
  rawQuantity: number
): CatalogItem | null {
  const quote = calculateCustomNominalQuote(game, rawQuantity);
  if (!quote.valid) return null;

  const formattedQty = quote.quantity.toLocaleString('id-ID');
  return {
    id: `custom-${game.id}-${quote.quantity}`.slice(0, 128),
    gameId: game.id,
    name: `${formattedQty} ${quote.unitName} (Nominal Bebas)`.slice(0, 80),
    category: 'Top Up',
    costPrice: quote.costPrice,
    sellingPrice: quote.sellingPrice,
    originalPrice: quote.sellingPrice,
    isActive: true,
    sortOrder: 999,
  };
}

export function validateCustomRateUpdate(
  unitSellingPrice: number,
  unitCostPrice: number
): { valid: boolean; error?: string } {
  if (!Number.isFinite(unitSellingPrice) || unitSellingPrice < 1) {
    return { valid: false, error: 'Harga jual per 1 unit minimal Rp 1.' };
  }
  if (!Number.isFinite(unitCostPrice) || unitCostPrice < 0) {
    return { valid: false, error: 'Harga modal per 1 unit tidak boleh negatif.' };
  }
  return { valid: true };
}

