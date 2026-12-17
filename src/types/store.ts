export type GameCategory = 'MOBA' | 'Battle Royale' | 'FPS' | 'RPG' | 'Sports' | 'Voucher';

export type ItemCategory = 'Diamonds' | 'Membership' | 'Voucher' | 'Battle Pass' | 'Top Up';

export type PaymentMethodCode =
  | 'QRIS'
  | 'DANA'
  | 'GOPAY'
  | 'OVO'
  | 'SHOPEEPAY'
  | 'VA_BCA'
  | 'VA_BRI'
  | 'VA_MANDIRI'
  | 'VA_BNI';

export type OrderStatus = 'pending' | 'paid' | 'processing' | 'success' | 'failed';

export interface CatalogGame {
  id: string;
  name: string;
  publisher: string;
  category: GameCategory;
  imageUrl?: string;
  accentColor: string;
  zoneRequired: boolean;
  zoneLabel?: string;
  idPlaceholder?: string;
  zonePlaceholder?: string;
  instructions: string;
  isPopular: boolean;
  isActive: boolean;
  sortOrder: number;
  customEnabled?: boolean;
  customUnitName?: string;
  customUnitSellingPrice?: number;
  customUnitCostPrice?: number;
  customMinQty?: number;
  customMaxQty?: number;
}

export interface CatalogItem {
  id: string;
  gameId: string;
  name: string;
  category: ItemCategory;
  costPrice: number;
  sellingPrice: number;
  originalPrice: number;
  isActive: boolean;
  sortOrder: number;
  providerSku?: string;
}

export interface StoreSettings {
  storeName: string;
  danaNumber: string;
  danaAccountName: string;
  gopayNumber: string;
  gopayAccountName: string;
  qrisMerchantName: string;
  qrisMerchantCity: string;
  qrisNmid: string;
  qrisStaticPayload?: string;
  whatsappSupport: string;
  autoProcessEnabled: boolean;
  enabledMethods: PaymentMethodCode[];
}

export interface PaymentMethodDefinition {
  code: PaymentMethodCode;
  label: string;
  group: 'QRIS & E-Wallet' | 'Transfer Virtual Account';
  subtitle: string;
  flatFee: number;
  percentFee: number;
  instantLabel: string;
}

export interface OrderRecord {
  invoiceCode: string;
  gameId: string;
  gameName: string;
  itemId: string;
  itemName: string;
  playerId: string;
  serverZone: string;
  playerNickname: string;
  targetAccountKey?: string;
  idVerificationSource?: string;
  deliveryProofSn?: string;
  fulfillmentProvider?: string;
  paymentMethod: PaymentMethodCode;
  itemPrice: number;
  costPrice: number;
  adminFee: number;
  discountAmount?: number;
  promoCode?: string;
  totalAmount: number;
  status: OrderStatus;
  contactMasked: string;
  paymentReference: string;
  qrisPayload: string;
  deliveryLog: string[];
  createdAtMs: number;
  updatedAtMs: number;
  privateWhatsapp?: string;
}

