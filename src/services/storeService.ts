import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_GAMES,
  DEFAULT_ITEMS,
  DEFAULT_STORE_SETTINGS,
} from '../data/defaultCatalog';
import type {
  CatalogGame,
  CatalogItem,
  OrderRecord,
  OrderStatus,
  PaymentMethodCode,
  StoreSettings,
} from '../types/store';
import {
  generateInvoiceCode,
  maskWhatsapp,
  normalizeWhatsapp,
} from '../utils/orders';
import {
  calculatePromoOrderTotals,
  FREE_PROMO_TAG,
  type PromoValidationResult,
} from '../utils/promo';
import { convertStaticQrisToDynamic } from '../utils/qris';

export const ADMIN_EMAIL = 'alfanurfadhillah23@gmail.com';
const RECENT_INVOICES_KEY = 'alfa_recent_invoices_v1';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (typeof val === 'number') {
    return val;
  }
  return Date.now();
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  const path = 'store_settings/payment';
  try {
    const snap = await getDoc(doc(db, 'store_settings', 'payment'));
    if (!snap.exists()) {
      return DEFAULT_STORE_SETTINGS;
    }
    const data = snap.data();
    const rawStaticQris = String(data.qrisStaticPayload || '').trim();
    const effectiveStaticQris = rawStaticQris || DEFAULT_STORE_SETTINGS.qrisStaticPayload || '';
    const storedMerchantName = String(data.qrisMerchantName || '');
    const storedNmid = String(data.qrisNmid || '');

    return {
      storeName: String(data.storeName || DEFAULT_STORE_SETTINGS.storeName),
      danaNumber: String(data.danaNumber || DEFAULT_STORE_SETTINGS.danaNumber),
      danaAccountName: String(data.danaAccountName || DEFAULT_STORE_SETTINGS.danaAccountName),
      gopayNumber: String(data.gopayNumber || DEFAULT_STORE_SETTINGS.gopayNumber),
      gopayAccountName: String(data.gopayAccountName || DEFAULT_STORE_SETTINGS.gopayAccountName),
      qrisMerchantName:
        !rawStaticQris || storedMerchantName === 'ALFA TOPUP STORE'
          ? DEFAULT_STORE_SETTINGS.qrisMerchantName
          : storedMerchantName || DEFAULT_STORE_SETTINGS.qrisMerchantName,
      qrisMerchantCity:
        !rawStaticQris || String(data.qrisMerchantCity || '') === 'JAKARTA'
          ? DEFAULT_STORE_SETTINGS.qrisMerchantCity
          : String(data.qrisMerchantCity || DEFAULT_STORE_SETTINGS.qrisMerchantCity),
      qrisNmid:
        !rawStaticQris || storedNmid === 'ID10200385979529'
          ? DEFAULT_STORE_SETTINGS.qrisNmid
          : storedNmid || DEFAULT_STORE_SETTINGS.qrisNmid,
      qrisStaticPayload: effectiveStaticQris,
      whatsappSupport: String(data.whatsappSupport || DEFAULT_STORE_SETTINGS.whatsappSupport),
      autoProcessEnabled: Boolean(data.autoProcessEnabled ?? true),
      enabledMethods: Array.isArray(data.enabledMethods)
        ? ((data.enabledMethods.filter((m: unknown) => m === 'DANA' || m === 'GOPAY') as PaymentMethodCode[]).length > 0
            ? (data.enabledMethods.filter((m: unknown) => m === 'DANA' || m === 'GOPAY') as PaymentMethodCode[])
            : DEFAULT_STORE_SETTINGS.enabledMethods)
        : DEFAULT_STORE_SETTINGS.enabledMethods,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStoreSettings(settings: StoreSettings): Promise<void> {
  const path = 'store_settings/payment';
  try {
    await setDoc(doc(db, 'store_settings', 'payment'), {
      storeName: settings.storeName.trim().slice(0, 60),
      danaNumber: settings.danaNumber.replace(/[^0-9+]/g, '').slice(0, 20),
      danaAccountName: settings.danaAccountName.trim().slice(0, 60),
      gopayNumber: settings.gopayNumber.replace(/[^0-9+]/g, '').slice(0, 20),
      gopayAccountName: settings.gopayAccountName.trim().slice(0, 60),
      qrisMerchantName: settings.qrisMerchantName.trim().slice(0, 40),
      qrisMerchantCity: settings.qrisMerchantCity.trim().slice(0, 30),
      qrisNmid: settings.qrisNmid.trim().slice(0, 32),
      qrisStaticPayload: (settings.qrisStaticPayload || '').trim().slice(0, 512),
      whatsappSupport: settings.whatsappSupport.replace(/[^0-9+]/g, '').slice(0, 20),
      autoProcessEnabled: settings.autoProcessEnabled,
      enabledMethods: settings.enabledMethods.slice(0, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCatalog(): Promise<{
  games: CatalogGame[];
  items: CatalogItem[];
}> {
  let remoteGamesMap = new Map<string, CatalogGame>();
  let remoteItemsMap = new Map<string, CatalogItem>();

  try {
    const gamesSnap = await getDocs(query(collection(db, 'catalog_games'), limit(100)));
    for (const d of gamesSnap.docs) {
      const data = d.data();
      const base = DEFAULT_GAMES.find((g) => g.id === d.id);
      remoteGamesMap.set(d.id, {
        id: d.id,
        name: String(data.name || base?.name || d.id),
        publisher: String(data.publisher || base?.publisher || ''),
        category: (data.category || base?.category || 'MOBA') as CatalogGame['category'],
        imageUrl: base?.imageUrl,
        accentColor: base?.accentColor || '#0284c7',
        zoneRequired: Boolean(data.zoneRequired),
        zoneLabel: data.zoneLabel ? String(data.zoneLabel) : base?.zoneLabel,
        idPlaceholder: data.idPlaceholder ? String(data.idPlaceholder) : base?.idPlaceholder,
        zonePlaceholder: base?.zonePlaceholder,
        instructions: base?.instructions || 'Masukkan User ID akun game Anda dengan benar.',
        isPopular: Boolean(data.isPopular),
        isActive: Boolean(data.isActive),
        sortOrder: Number(data.sortOrder ?? base?.sortOrder ?? 99),
        customEnabled:
          typeof data.customEnabled === 'boolean'
            ? data.customEnabled
            : base?.customEnabled ?? true,
        customUnitName: data.customUnitName
          ? String(data.customUnitName)
          : base?.customUnitName ?? 'Unit',
        customUnitSellingPrice: Number(
          data.customUnitSellingPrice ?? base?.customUnitSellingPrice ?? 200
        ),
        customUnitCostPrice: Number(
          data.customUnitCostPrice ?? base?.customUnitCostPrice ?? 175
        ),
        customMinQty: Number(data.customMinQty ?? base?.customMinQty ?? 10),
        customMaxQty: Number(data.customMaxQty ?? base?.customMaxQty ?? 10000),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'catalog_games');
  }

  try {
    const itemsSnap = await getDocs(query(collection(db, 'catalog_items'), limit(250)));
    for (const d of itemsSnap.docs) {
      const data = d.data();
      remoteItemsMap.set(d.id, {
        id: d.id,
        gameId: String(data.gameId),
        name: String(data.name),
        category: (data.category || 'Diamonds') as CatalogItem['category'],
        costPrice: Number(data.costPrice ?? 0),
        sellingPrice: Number(data.sellingPrice ?? 0),
        originalPrice: Number(data.originalPrice ?? 0),
        isActive: Boolean(data.isActive),
        sortOrder: Number(data.sortOrder ?? 99),
        providerSku: data.providerSku ? String(data.providerSku) : '',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'catalog_items');
  }

  const mergedGamesMap = new Map<string, CatalogGame>();
  for (const g of DEFAULT_GAMES) {
    mergedGamesMap.set(g.id, remoteGamesMap.get(g.id) ?? g);
  }
  for (const [id, g] of remoteGamesMap.entries()) {
    if (!mergedGamesMap.has(id)) {
      mergedGamesMap.set(id, g);
    }
  }

  const mergedItemsMap = new Map<string, CatalogItem>();
  for (const item of DEFAULT_ITEMS) {
    mergedItemsMap.set(item.id, remoteItemsMap.get(item.id) ?? item);
  }
  for (const [id, item] of remoteItemsMap.entries()) {
    if (!mergedItemsMap.has(id)) {
      mergedItemsMap.set(id, item);
    }
  }

  const games = Array.from(mergedGamesMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  const items = Array.from(mergedItemsMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  return { games, items };
}

export async function saveCatalogItem(item: CatalogItem): Promise<void> {
  const path = `catalog_items/${item.id}`;
  try {
    await setDoc(doc(db, 'catalog_items', item.id), {
      id: item.id,
      gameId: item.gameId,
      name: item.name.trim().slice(0, 80),
      category: item.category,
      costPrice: Math.max(0, Math.round(item.costPrice)),
      sellingPrice: Math.max(100, Math.round(item.sellingPrice)),
      originalPrice: Math.max(0, Math.round(item.originalPrice)),
      isActive: item.isActive,
      sortOrder: Math.max(0, Math.round(item.sortOrder)),
      providerSku: (item.providerSku || '').trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogItem(itemId: string): Promise<void> {
  const path = `catalog_items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'catalog_items', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCatalogGame(game: CatalogGame): Promise<void> {
  const path = `catalog_games/${game.id}`;
  try {
    await setDoc(doc(db, 'catalog_games', game.id), {
      id: game.id,
      name: game.name.trim().slice(0, 80),
      publisher: game.publisher.trim().slice(0, 80),
      category: game.category,
      zoneRequired: game.zoneRequired,
      zoneLabel: (game.zoneLabel || 'Zone ID').slice(0, 40),
      idPlaceholder: (game.idPlaceholder || 'Masukkan User ID').slice(0, 60),
      isPopular: game.isPopular,
      isActive: game.isActive,
      sortOrder: Math.max(0, Math.round(game.sortOrder)),
      customEnabled: game.customEnabled !== false,
      customUnitName: (game.customUnitName || 'Unit').trim().slice(0, 40),
      customUnitSellingPrice: Math.max(1, Math.round(game.customUnitSellingPrice ?? 200)),
      customUnitCostPrice: Math.max(0, Math.round(game.customUnitCostPrice ?? 175)),
      customMinQty: Math.max(1, Math.round(game.customMinQty ?? 10)),
      customMaxQty: Math.max(
        Math.max(1, Math.round(game.customMinQty ?? 10)),
        Math.round(game.customMaxQty ?? 10000)
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CreateOrderInput {
  game: CatalogGame;
  item: CatalogItem;
  playerId: string;
  serverZone: string;
  playerNickname: string;
  targetAccountKey?: string;
  idVerificationSource?: string;
  whatsapp: string;
  paymentMethod: PaymentMethodCode;
  promoCode?: string;
  settings: StoreSettings;
}

export interface PlayerIdVerificationResult {
  verified: boolean;
  nicknameConfirmedByServer?: boolean;
  verificationSource?: string;
  playerId?: string;
  canonicalAccountId?: string;
  serverZone?: string;
  targetAccountKey?: string;
  nickname?: string;
  message?: string;
  error?: string;
}

export interface ProviderStatusInfo {
  digiflazzConfigured: boolean;
  vipResellerConfigured: boolean;
  liveAutoFulfillment: boolean;
  autoDispatchOnConfirm?: boolean;
  webhookConfigured?: boolean;
  robloxLiveLookup: boolean;
  digiflazzBalance: number | null;
  estimatedSecondsLabel?: string;
  modeLabel: string;
}

export async function verifyPlayerIdOnServer(params: {
  gameId: string;
  playerId: string;
  serverZone: string;
}): Promise<PlayerIdVerificationResult> {
  const res = await fetch('/api/verify-player-id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as PlayerIdVerificationResult;
  if (!res.ok) {
    return {
      verified: false,
      error: data.error || 'Format ID atau Server game tidak sesuai.',
    };
  }
  return data;
}

export async function verifyPromoCodeOnServer(
  promoCode: string
): Promise<PromoValidationResult> {
  try {
    const res = await fetch('/api/verify-promo-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ promoCode }),
    });
    const data = (await res.json()) as Partial<PromoValidationResult>;
    return {
      valid: Boolean(data.valid),
      promoTag: String(data.promoTag || ''),
      discountPercent: Number(data.discountPercent || 0),
      message: String(data.message || 'Kode promo tidak dikenali.'),
    };
  } catch {
    return {
      valid: false,
      promoTag: '',
      discountPercent: 0,
      message: 'Gagal memverifikasi kode promo ke server.',
    };
  }
}

export async function fetchProviderStatus(idToken?: string): Promise<ProviderStatusInfo> {
  try {
    const res = await fetch('/api/provider-status', {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
    });
    if (res.ok) {
      return (await res.json()) as ProviderStatusInfo;
    }
  } catch {
    // Ignore transient network errors
  }
  return {
    digiflazzConfigured: false,
    vipResellerConfigured: false,
    liveAutoFulfillment: false,
    autoDispatchOnConfirm: false,
    webhookConfigured: false,
    robloxLiveLookup: true,
    digiflazzBalance: null,
    estimatedSecondsLabel: 'Verifikasi ID Ketat · Pengiriman Admin',
    modeLabel: 'Verifikasi ID Ketat · Pengiriman Resmi Admin',
  };
}

export interface DistributorTestResult {
  ok: boolean;
  configured: boolean;
  provider: string;
  readiness: {
    apiConnected: boolean;
    balanceOk: boolean;
    balance: number | null;
    totalServices: number;
    mlbbCount: number;
    ffCount: number;
    mlbbReady: boolean;
    ffReady: boolean;
    supportedGamesCount?: number;
    totalCatalogGames?: number;
    webhookConfigured: boolean;
  };
  message?: string;
  error?: string;
}

export async function testDistributorConnectionForAdmin(
  idToken: string
): Promise<DistributorTestResult> {
  try {
    const res = await fetch('/api/test-distributor', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    return (await res.json()) as DistributorTestResult;
  } catch {
    return {
      ok: false,
      configured: false,
      provider: 'none',
      readiness: {
        apiConnected: false,
        balanceOk: false,
        balance: null,
        totalServices: 0,
        mlbbCount: 0,
        ffCount: 0,
        mlbbReady: false,
        ffReady: false,
        supportedGamesCount: 0,
        totalCatalogGames: 20,
        webhookConfigured: false,
      },
      error: 'Gagal menghubungi server untuk mengetes koneksi distributor.',
    };
  }
}

export async function dispatchOfficialFulfillment(params: {
  idToken: string;
  order: OrderRecord;
  providerSku?: string;
}): Promise<{
  ok: boolean;
  provider?: string;
  orderStatus?: OrderStatus;
  sn?: string;
  resolvedSku?: string;
  message?: string;
  error?: string;
}> {
  const res = await fetch('/api/fulfill-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      invoiceCode: params.order.invoiceCode,
      gameId: params.order.gameId,
      itemId: params.order.itemId,
      itemName: params.order.itemName,
      playerId: params.order.playerId,
      serverZone: params.order.serverZone,
      providerSku: params.providerSku || '',
    }),
  });
  return (await res.json()) as {
    ok: boolean;
    provider?: string;
    orderStatus?: OrderStatus;
    sn?: string;
    resolvedSku?: string;
    message?: string;
    error?: string;
  };
}

export async function checkH2hStatusOnServer(invoiceCode: string): Promise<{
  ok: boolean;
  found?: boolean;
  provider?: string;
  orderStatus?: OrderStatus;
  sn?: string;
  message?: string;
}> {
  try {
    const res = await fetch('/api/check-h2h-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceCode }),
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as {
      ok: boolean;
      found?: boolean;
      provider?: string;
      orderStatus?: OrderStatus;
      sn?: string;
      message?: string;
    };
  } catch {
    return { ok: false };
  }
}

export async function syncDistributorSkusForAdmin(params: {
  idToken: string;
  items: CatalogItem[];
}): Promise<{
  ok: boolean;
  provider?: string;
  totalServicesFetched?: number;
  matchedCount?: number;
  proposals?: Array<{
    itemId: string;
    gameId: string;
    itemName: string;
    matchedSku: string;
    distributorName: string;
    distributorCost?: number;
  }>;
  error?: string;
}> {
  const res = await fetch('/api/sync-distributor-skus', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      items: params.items.map((i) => ({
        id: i.id,
        gameId: i.gameId,
        name: i.name,
        providerSku: i.providerSku || '',
      })),
    }),
  });
  return (await res.json()) as {
    ok: boolean;
    provider?: string;
    totalServicesFetched?: number;
    matchedCount?: number;
    proposals?: Array<{
      itemId: string;
      gameId: string;
      itemName: string;
      matchedSku: string;
      distributorName: string;
      distributorCost?: number;
    }>;
    error?: string;
  };
}

export async function saveBatchCatalogSkus(
  catalogItems: CatalogItem[],
  proposals: Array<{ itemId: string; matchedSku: string; distributorCost?: number }>
): Promise<number> {
  const proposalMap = new Map(proposals.map((p) => [p.itemId, p]));
  let savedCount = 0;
  const targets = catalogItems.filter((item) => proposalMap.has(item.id));

  for (let i = 0; i < targets.length; i += 400) {
    const chunk = targets.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const match = proposalMap.get(item.id);
      if (!match) continue;
      const nextCost =
        typeof match.distributorCost === 'number' && match.distributorCost > 0
          ? Math.round(match.distributorCost)
          : Math.max(0, Math.round(item.costPrice));
      batch.set(doc(db, 'catalog_items', item.id), {
        id: item.id,
        gameId: item.gameId,
        name: item.name.trim().slice(0, 80),
        category: item.category,
        costPrice: nextCost,
        sellingPrice: Math.max(100, Math.round(item.sellingPrice)),
        originalPrice: Math.max(0, Math.round(item.originalPrice)),
        isActive: item.isActive,
        sortOrder: Math.max(0, Math.round(item.sortOrder)),
        providerSku: match.matchedSku.trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      savedCount += 1;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'catalog_items/batch');
    }
  }
  return savedCount;
}

function recordLocalInvoice(invoiceCode: string): void {
  try {
    const raw = localStorage.getItem(RECENT_INVOICES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const next = [invoiceCode, ...list.filter((id) => id !== invoiceCode)].slice(0, 20);
    localStorage.setItem(RECENT_INVOICES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function getSavedLocalInvoiceCodes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_INVOICES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function createTopUpOrder(input: CreateOrderInput): Promise<OrderRecord> {
  const invoiceCode = generateInvoiceCode();
  const submittedPromoSecret = (input.promoCode || '').trim();
  const hasPromoAttempt = Boolean(submittedPromoSecret);
  const totals = calculatePromoOrderTotals(
    input.item.sellingPrice,
    input.paymentMethod,
    hasPromoAttempt
  );
  const cleanWa = normalizeWhatsapp(input.whatsapp);
  const maskedWa = maskWhatsapp(cleanWa);

  const staticQrisBase =
    (input.settings.qrisStaticPayload || '').trim() ||
    DEFAULT_STORE_SETTINGS.qrisStaticPayload ||
    '';

  const qrisPayload =
    !totals.isFreePromo &&
    staticQrisBase &&
    (input.paymentMethod === 'QRIS' ||
      input.paymentMethod === 'DANA' ||
      input.paymentMethod === 'GOPAY')
      ? convertStaticQrisToDynamic(staticQrisBase, totals.totalAmount)
      : '';

  const trimmedTargetKey = (
    input.targetAccountKey ||
    (input.serverZone.trim() ? `${input.playerId.trim()}(${input.serverZone.trim()})` : input.playerId.trim())
  ).slice(0, 80);
  const verificationSource = (input.idVerificationSource || 'format_checked').slice(0, 40);
  const resolvedNickname = (
    input.playerNickname.trim() || `ID Terverifikasi (${input.playerId.trim().slice(-4)})`
  ).slice(0, 60);

  let initialStatus: OrderStatus = 'pending';
  let paymentReference = '';
  let deliveryProofSn = '';
  let fulfillmentProvider = '';
  let initialLog = [
    `Pesanan dibuat (${input.item.name} · Target ${trimmedTargetKey}) · Menunggu pembayaran via ${input.paymentMethod}.`,
  ];

  if (totals.isFreePromo) {
    const promoRes = await fetch('/api/promo-fulfill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        promoCode: submittedPromoSecret,
        invoiceCode,
        gameId: input.game.id,
        itemId: input.item.id,
        itemName: input.item.name,
        playerId: input.playerId.trim(),
        serverZone: input.serverZone.trim(),
        providerSku: input.item.providerSku || '',
      }),
    });

    const promoJson = (await promoRes.json()) as {
      ok?: boolean;
      fulfilled?: boolean;
      orderStatus?: OrderStatus;
      sn?: string;
      provider?: string;
      promoTag?: string;
      message?: string;
      error?: string;
    };

    if (!promoRes.ok || !promoJson.ok) {
      throw new Error(promoJson.error || 'Gagal memproses kode promo gratis.');
    }

    initialStatus = promoJson.orderStatus || 'paid';
    paymentReference = promoJson.promoTag || FREE_PROMO_TAG;
    deliveryProofSn = String(promoJson.sn || '').slice(0, 120);
    fulfillmentProvider = String(promoJson.provider || 'manual_admin').slice(0, 40);
    initialLog = [
      'Kode promo gratis terverifikasi (100% Diskon · Total Rp 0 / Tanpa Bayar).',
      promoJson.message ||
        `Pesanan gratis siap diproses ke ID ${trimmedTargetKey}.`,
    ];
  }

  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', invoiceCode);
  const privateRef = doc(db, 'orders', invoiceCode, 'private', 'contact');

  batch.set(orderRef, {
    invoiceCode,
    gameId: input.game.id,
    gameName: input.game.name.slice(0, 80),
    itemId: input.item.id,
    itemName: input.item.name.slice(0, 80),
    playerId: input.playerId.trim().slice(0, 50),
    serverZone: input.serverZone.trim().slice(0, 30),
    playerNickname: resolvedNickname,
    targetAccountKey: trimmedTargetKey,
    idVerificationSource: verificationSource,
    deliveryProofSn,
    fulfillmentProvider,
    paymentMethod: input.paymentMethod,
    itemPrice: totals.itemPrice,
    costPrice: Math.max(0, Math.round(input.item.costPrice)),
    adminFee: totals.adminFee,
    discountAmount: totals.discountAmount,
    promoCode: totals.promoCode,
    totalAmount: totals.totalAmount,
    status: initialStatus,
    contactMasked: maskedWa,
    paymentReference,
    qrisPayload,
    deliveryLog: initialLog,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(privateRef, {
    orderId: invoiceCode,
    whatsapp: cleanWa.slice(0, 25),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${invoiceCode}`);
  }

  recordLocalInvoice(invoiceCode);

  const now = Date.now();
  return {
    invoiceCode,
    gameId: input.game.id,
    gameName: input.game.name,
    itemId: input.item.id,
    itemName: input.item.name,
    playerId: input.playerId.trim(),
    serverZone: input.serverZone.trim(),
    playerNickname: resolvedNickname,
    targetAccountKey: trimmedTargetKey,
    idVerificationSource: verificationSource,
    deliveryProofSn,
    fulfillmentProvider,
    paymentMethod: input.paymentMethod,
    itemPrice: totals.itemPrice,
    costPrice: Math.max(0, Math.round(input.item.costPrice)),
    adminFee: totals.adminFee,
    discountAmount: totals.discountAmount,
    promoCode: totals.promoCode,
    totalAmount: totals.totalAmount,
    status: initialStatus,
    contactMasked: maskedWa,
    paymentReference,
    qrisPayload,
    deliveryLog: initialLog,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

function mapOrderDoc(data: Record<string, unknown>, id: string): OrderRecord {
  return {
    invoiceCode: String(data.invoiceCode || id),
    gameId: String(data.gameId || ''),
    gameName: String(data.gameName || ''),
    itemId: String(data.itemId || ''),
    itemName: String(data.itemName || ''),
    playerId: String(data.playerId || ''),
    serverZone: String(data.serverZone || ''),
    playerNickname: String(data.playerNickname || ''),
    targetAccountKey: String(data.targetAccountKey || ''),
    idVerificationSource: String(data.idVerificationSource || ''),
    deliveryProofSn: String(data.deliveryProofSn || ''),
    fulfillmentProvider: String(data.fulfillmentProvider || ''),
    paymentMethod: (data.paymentMethod || 'QRIS') as PaymentMethodCode,
    itemPrice: Number(data.itemPrice ?? 0),
    costPrice: Number(data.costPrice ?? 0),
    adminFee: Number(data.adminFee ?? 0),
    discountAmount: Number(data.discountAmount ?? 0),
    promoCode: String(data.promoCode || ''),
    totalAmount: Number(data.totalAmount ?? 0),
    status: (data.status || 'pending') as OrderStatus,
    contactMasked: String(data.contactMasked || ''),
    paymentReference: String(data.paymentReference || ''),
    qrisPayload: String(data.qrisPayload || ''),
    deliveryLog: Array.isArray(data.deliveryLog) ? data.deliveryLog.map(String) : [],
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

async function overlayH2hStatusIfAvailable(order: OrderRecord): Promise<OrderRecord> {
  if (order.status !== 'paid' && order.status !== 'processing') {
    return order;
  }
  const h2h = await checkH2hStatusOnServer(order.invoiceCode);
  if (!h2h.ok || !h2h.found || !h2h.orderStatus) {
    return order;
  }
  const nextLog =
    h2h.message && !order.deliveryLog.includes(h2h.message)
      ? [...order.deliveryLog, h2h.message].slice(-10)
      : order.deliveryLog;
  return {
    ...order,
    status: h2h.orderStatus,
    deliveryProofSn: h2h.sn || order.deliveryProofSn,
    fulfillmentProvider: h2h.provider || order.fulfillmentProvider,
    deliveryLog: nextLog,
    updatedAtMs: Date.now(),
  };
}

export async function getOrderByInvoice(invoiceCode: string): Promise<OrderRecord | null> {
  const cleanId = invoiceCode.trim();
  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(cleanId)) {
    return null;
  }
  const path = `orders/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'orders', cleanId));
    if (!snap.exists()) return null;
    recordLocalInvoice(cleanId);
    const baseOrder = mapOrderDoc(snap.data(), snap.id);
    return await overlayH2hStatusIfAvailable(baseOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getRecentLocalOrders(): Promise<OrderRecord[]> {
  const codes = getSavedLocalInvoiceCodes().slice(0, 10);
  const results: OrderRecord[] = [];
  for (const code of codes) {
    try {
      const order = await getOrderByInvoice(code);
      if (order) results.push(order);
    } catch {
      // Skip inaccessible or missing local invoice
    }
  }
  return results.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function confirmBuyerPayment(
  order: OrderRecord,
  providerSku = ''
): Promise<OrderRecord> {
  if (order.status !== 'pending') return order;

  const path = `orders/${order.invoiceCode}`;
  const refCode =
    order.paymentReference ||
    `PAY-${order.paymentMethod}-${Math.floor(100000 + Math.random() * 900000)}`;

  let nextLog = [
    ...order.deliveryLog,
    `Pembeli mengonfirmasi transfer via ${order.paymentMethod} (${refCode}). Memeriksa pengiriman resmi ke ID ${order.targetAccountKey || order.playerId}.`,
  ].slice(-10);

  try {
    await updateDoc(doc(db, 'orders', order.invoiceCode), {
      status: 'paid',
      paymentReference: refCode,
      deliveryLog: nextLog,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  let effectiveStatus: OrderStatus = 'paid';
  let effectiveSn = order.deliveryProofSn || '';
  let effectiveProvider = order.fulfillmentProvider || '';

  try {
    const instantRes = await fetch('/api/instant-fulfill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoiceCode: order.invoiceCode,
        gameId: order.gameId,
        itemId: order.itemId,
        itemName: order.itemName,
        playerId: order.playerId,
        serverZone: order.serverZone,
        providerSku,
      }),
    });
    if (instantRes.ok) {
      const instantJson = (await instantRes.json()) as {
        dispatched?: boolean;
        orderStatus?: OrderStatus;
        sn?: string;
        provider?: string;
        message?: string;
      };
      if (instantJson.dispatched && instantJson.orderStatus) {
        effectiveStatus = instantJson.orderStatus;
        effectiveSn = instantJson.sn || effectiveSn;
        effectiveProvider = instantJson.provider || effectiveProvider;
      }
      if (instantJson.message && !nextLog.includes(instantJson.message)) {
        nextLog = [...nextLog, instantJson.message].slice(-10);
      }
    }
  } catch {
    // Keep clean paid state if instant-fulfill request cannot complete
  }

  return {
    ...order,
    status: effectiveStatus,
    deliveryProofSn: effectiveSn,
    fulfillmentProvider: effectiveProvider,
    paymentReference: refCode,
    deliveryLog: nextLog,
    updatedAtMs: Date.now(),
  };
}

export function subscribeOrderByInvoice(
  invoiceCode: string,
  onChange: (order: OrderRecord) => void
): () => void {
  const cleanId = invoiceCode.trim();
  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(cleanId)) {
    return () => {};
  }
  const path = `orders/${cleanId}`;
  return onSnapshot(
    doc(db, 'orders', cleanId),
    (snap) => {
      if (snap.exists()) {
        onChange(mapOrderDoc(snap.data(), snap.id));
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeAdminOrders(
  onChange: (orders: OrderRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => mapOrderDoc(d.data(), d.id)));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    }
  );
}

export async function listAllOrdersForAdmin(): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapOrderDoc(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderStatusByAdmin(
  order: OrderRecord,
  newStatus: OrderStatus,
  note?: string,
  options?: { deliveryProofSn?: string; fulfillmentProvider?: string }
): Promise<OrderRecord> {
  const path = `orders/${order.invoiceCode}`;
  const cleanSn = (options?.deliveryProofSn ?? order.deliveryProofSn ?? '').trim().slice(0, 120);
  const cleanProvider = (options?.fulfillmentProvider ?? order.fulfillmentProvider ?? 'manual_admin')
    .trim()
    .slice(0, 40);

  const defaultNote =
    newStatus === 'success' && cleanSn
      ? `${order.itemName} resmi terkirim ke ${order.targetAccountKey || order.playerId} (SN/Ref: ${cleanSn}).`
      : `Status diperbarui oleh Admin menjadi "${newStatus}" (${new Date().toLocaleTimeString('id-ID')}).`;

  const logEntry = note?.trim() || defaultNote;
  const nextLog = [...order.deliveryLog, logEntry].slice(-10);
  const nextRef =
    order.paymentReference ||
    `ADM-${Math.floor(100000 + Math.random() * 900000)}`;

  try {
    await updateDoc(doc(db, 'orders', order.invoiceCode), {
      status: newStatus,
      paymentReference: nextRef,
      deliveryProofSn: cleanSn,
      fulfillmentProvider: cleanProvider,
      deliveryLog: nextLog,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return {
    ...order,
    status: newStatus,
    paymentReference: nextRef,
    deliveryProofSn: cleanSn,
    fulfillmentProvider: cleanProvider,
    deliveryLog: nextLog,
    updatedAtMs: Date.now(),
  };
}

export async function getOrderPrivateWhatsapp(orderId: string): Promise<string | null> {
  const path = `orders/${orderId}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'orders', orderId, 'private', 'contact'));
    if (!snap.exists()) return null;
    return String(snap.data().whatsapp || '');
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
