import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { DEFAULT_GAMES, DEFAULT_ITEMS } from './src/data/defaultCatalog.ts';
import { validateGameAccountId } from './src/utils/gameAccounts.ts';
import {
  findMatchingProviderSku,
  FREE_PROMO_TAG,
  matchCatalogItemsToDistributor,
  planDistributorFulfillment,
  type DistributorServiceItem,
} from './src/utils/promo.ts';

const ADMIN_EMAIL = 'alfanurfadhillah23@gmail.com';
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_PROMO_SHA256_HEX =
  '9edb9a48ac5b933785e436c7d0d8752fdaf6819c643c9a851e85bf3a62844d43';

function verifyPromoCodeSecret(rawCode: string): {
  valid: boolean;
  message: string;
} {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      message: 'Masukkan kode promo terlebih dahulu.',
    };
  }

  const candidateDigest = crypto.createHash('sha256').update(normalized).digest();
  const envSecret = (process.env.FREE_PROMO_CODE || '').trim().toLowerCase();
  const expectedDigest = envSecret
    ? crypto.createHash('sha256').update(envSecret).digest()
    : Buffer.from(DEFAULT_PROMO_SHA256_HEX, 'hex');

  if (
    candidateDigest.length === expectedDigest.length &&
    crypto.timingSafeEqual(candidateDigest, expectedDigest)
  ) {
    return {
      valid: true,
      message:
        'Kode promo gratis terverifikasi! Total tagihan menjadi Rp 0 (Tanpa Bayar).',
    };
  }

  return {
    valid: false,
    message: 'Kode promo tidak dikenali atau sudah tidak berlaku.',
  };
}

interface FirebaseConfigJson {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebApiKey(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigJson;
    return String(parsed.apiKey || '');
  } catch {
    return '';
  }
}

const FIREBASE_WEB_API_KEY = loadFirebaseWebApiKey();

function isRealCredential(val: string | undefined): string {
  const clean = (val || '').trim();
  if (!clean) return '';
  if (/^(MY_|your_|placeholder|example)/i.test(clean)) return '';
  return clean;
}

function getProviderConfig() {
  const digiflazzUser = isRealCredential(process.env.DIGIFLAZZ_USERNAME);
  const digiflazzKey = isRealCredential(process.env.DIGIFLAZZ_API_KEY);
  const vipId = isRealCredential(process.env.VIP_RESELLER_API_ID);
  const vipKey = isRealCredential(process.env.VIP_RESELLER_API_KEY);
  const requirePaymentWebhook = process.env.REQUIRE_PAYMENT_WEBHOOK === 'true';
  const autoDispatchOnConfirm =
    !requirePaymentWebhook && process.env.AUTO_DISPATCH_ON_CONFIRM !== 'false';
  const digiflazzWebhookSecret = isRealCredential(process.env.DIGIFLAZZ_WEBHOOK_SECRET);
  const paymentWebhookSecret = isRealCredential(process.env.PAYMENT_WEBHOOK_SECRET);

  const digiflazzConfigured = Boolean(digiflazzUser && digiflazzKey);
  const vipResellerConfigured = Boolean(vipId && vipKey);

  return {
    digiflazzUser,
    digiflazzKey,
    vipId,
    vipKey,
    digiflazzConfigured,
    vipResellerConfigured,
    liveAutoFulfillment: digiflazzConfigured || vipResellerConfigured,
    autoDispatchOnConfirm,
    requirePaymentWebhook,
    digiflazzWebhookSecret,
    paymentWebhookSecret,
    webhookConfigured: Boolean(digiflazzWebhookSecret || paymentWebhookSecret),
  };
}

interface DispatchedH2hEntry {
  invoiceCode: string;
  provider: string;
  providerSku: string;
  targetAccountKey: string;
  trxId: string;
  orderStatus: 'processing' | 'success' | 'failed';
  sn: string;
  message: string;
  updatedAt: number;
}

const recentH2hDispatches = new Map<string, DispatchedH2hEntry>();
const verifiedPaidWebhookInvoices = new Map<string, { amount?: number; receivedAt: number }>();

function rememberH2hDispatch(entry: DispatchedH2hEntry) {
  if (recentH2hDispatches.size >= 500) {
    const oldestKey = recentH2hDispatches.keys().next().value;
    if (oldestKey) recentH2hDispatches.delete(oldestKey);
  }
  recentH2hDispatches.set(entry.invoiceCode, entry);
}

function rememberPaidWebhookInvoice(invoiceCode: string, amount?: number) {
  if (verifiedPaidWebhookInvoices.size >= 500) {
    const oldestKey = verifiedPaidWebhookInvoices.keys().next().value;
    if (oldestKey) verifiedPaidWebhookInvoices.delete(oldestKey);
  }
  verifiedPaidWebhookInvoices.set(invoiceCode, { amount, receivedAt: Date.now() });
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function md5Hex(input: string): string {
  return crypto.createHash('md5').update(input).digest('hex');
}

async function verifyAdminBearerToken(authHeader: string | undefined): Promise<{
  ok: boolean;
  email?: string;
  error?: string;
}> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Token otentikasi admin wajib disertakan.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, error: 'Format token admin tidak valid.' };
  }
  if (!FIREBASE_WEB_API_KEY) {
    return { ok: false, error: 'Konfigurasi Firebase Auth server tidak ditemukan.' };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) {
      return { ok: false, error: 'Sesi login admin tidak valid atau kedaluwarsa.' };
    }
    const payload = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = payload.users?.[0];
    if (!user || user.email !== ADMIN_EMAIL || user.emailVerified !== true) {
      return { ok: false, error: 'Akses ditolak. Hanya pemilik toko terverifikasi yang diizinkan.' };
    }
    return { ok: true, email: user.email };
  } catch {
    return { ok: false, error: 'Gagal memverifikasi sesi admin ke server auth.' };
  }
}

const VIP_NICKNAME_SERVICE_MAP: Record<string, string> = {
  mlbb: 'mobile-legends',
  'magic-chess-go-go': 'mobile-legends',
  'free-fire': 'free-fire',
  'pubg-mobile': 'pubg-mobile',
  valorant: 'valorant',
  'genshin-impact': 'genshin-impact',
  'honkai-star-rail': 'honkai-star-rail',
  'honor-of-kings': 'honor-of-kings',
  'cod-mobile': 'call-of-duty-mobile',
  'arena-breakout': 'arena-breakout',
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(
  express.json({
    limit: '64kb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);

app.get('/api/provider-status', async (req, res) => {
  const cfg = getProviderConfig();
  let digiflazzBalance: number | null = null;

  if (cfg.digiflazzConfigured && req.headers.authorization) {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (authCheck.ok) {
      try {
        const sign = md5Hex(`${cfg.digiflazzUser}${cfg.digiflazzKey}depo`);
        const depoRes = await fetch('https://api.digiflazz.com/v1/cek-saldo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cmd: 'deposit',
            username: cfg.digiflazzUser,
            sign,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (depoRes.ok) {
          const depoJson = (await depoRes.json()) as { data?: { deposit?: number } };
          if (typeof depoJson.data?.deposit === 'number') {
            digiflazzBalance = depoJson.data.deposit;
          }
        }
      } catch {
        // Ignore transient balance fetch error
      }
    }
  }

  res.json({
    digiflazzConfigured: cfg.digiflazzConfigured,
    vipResellerConfigured: cfg.vipResellerConfigured,
    liveAutoFulfillment: cfg.liveAutoFulfillment,
    autoDispatchOnConfirm: cfg.autoDispatchOnConfirm,
    webhookConfigured: cfg.webhookConfigured,
    robloxLiveLookup: true,
    digiflazzBalance,
    estimatedSecondsLabel: cfg.liveAutoFulfillment
      ? 'Otomatis Masuk 5–60 Detik'
      : 'Verifikasi ID Ketat · Pengiriman Admin',
    modeLabel: cfg.liveAutoFulfillment
      ? 'Otomatis H2H Aktif (< 1 Menit ke ID Game)'
      : 'Verifikasi ID Ketat · Pengiriman Resmi Admin',
  });
});

app.post('/api/verify-player-id', async (req, res) => {
  const body = req.body as {
    gameId?: unknown;
    playerId?: unknown;
    serverZone?: unknown;
  };

  const gameId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim() : '';
  const serverZone = typeof body?.serverZone === 'string' ? body.serverZone.trim() : '';

  if (!gameId || gameId.length > 64) {
    res.status(400).json({ verified: false, error: 'Game ID tidak valid.' });
    return;
  }

  const gameMeta = DEFAULT_GAMES.find((g) => g.id === gameId) ?? {
    id: gameId,
    name: gameId,
    zoneRequired: Boolean(serverZone),
    zoneLabel: 'Zone / Server',
  };

  const formatCheck = validateGameAccountId(gameMeta, playerId, serverZone);
  if (!formatCheck.valid) {
    const firstError =
      formatCheck.errors.playerId ||
      formatCheck.errors.serverZone ||
      'Format ID atau Server game tidak sesuai.';
    res.status(400).json({
      verified: false,
      error: firstError,
      errors: formatCheck.errors,
    });
    return;
  }

  // 1. Live Official Roblox Public Users API Check (No key required)
  if (gameId === 'roblox') {
    try {
      const robloxRes = await fetch('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usernames: [formatCheck.playerId],
          excludeBannedUsers: true,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (robloxRes.ok) {
        const robloxJson = (await robloxRes.json()) as {
          data?: Array<{ id: number; name: string; displayName: string }>;
        };
        const found = robloxJson.data?.[0];
        if (!found) {
          res.status(404).json({
            verified: false,
            error: `Username Roblox "${formatCheck.playerId}" tidak ditemukan di server resmi Roblox. Periksa kembali ejaan username Anda.`,
          });
          return;
        }
        res.json({
          verified: true,
          nicknameConfirmedByServer: true,
          verificationSource: 'roblox_official_api',
          playerId: found.name,
          canonicalAccountId: String(found.id),
          serverZone: '',
          targetAccountKey: `${found.name} (UID: ${found.id})`,
          nickname: found.displayName || found.name,
          message: `Akun Roblox asli ditemukan: ${found.displayName} (@${found.name}, ID ${found.id}).`,
        });
        return;
      }
    } catch {
      // Fall through cleanly if Roblox upstream API is temporarily unreachable
    }
  }

  // 2. Live VIP Reseller Nickname Inquiry (if server credentials configured)
  const cfg = getProviderConfig();
  const vipService = VIP_NICKNAME_SERVICE_MAP[gameId];
  if (cfg.vipResellerConfigured && vipService) {
    try {
      const sign = md5Hex(`${cfg.vipId}${cfg.vipKey}`);
      const formParams = new URLSearchParams({
        key: cfg.vipKey,
        sign,
        type: 'get-nickname',
        code: vipService,
        target: formatCheck.playerId,
        ...(formatCheck.serverZone ? { additional_target: formatCheck.serverZone } : {}),
      });
      const vipRes = await fetch('https://vip-reseller.co.id/api/game-feature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formParams.toString(),
        signal: AbortSignal.timeout(9000),
      });
      if (vipRes.ok) {
        const vipJson = (await vipRes.json()) as {
          result?: boolean;
          data?: string;
          message?: string;
        };
        if (vipJson.result === true && vipJson.data) {
          res.json({
            verified: true,
            nicknameConfirmedByServer: true,
            verificationSource: 'vip_reseller_api',
            playerId: formatCheck.playerId,
            serverZone: formatCheck.serverZone,
            targetAccountKey: formatCheck.targetAccountKey,
            nickname: vipJson.data.trim(),
            message: `Akun ${gameMeta.name} ditemukan: ${vipJson.data.trim()} (${formatCheck.targetAccountKey}).`,
          });
          return;
        }
        if (vipJson.result === false && vipJson.message) {
          res.status(404).json({
            verified: false,
            error: `ID tidak ditemukan di server ${gameMeta.name}: ${vipJson.message}`,
          });
          return;
        }
      }
    } catch {
      // Fall back to strict format verification if upstream lookup fails
    }
  }

  // 3. Honest Strict Format Verification (Never fabricates fake nicknames!)
  res.json({
    verified: true,
    nicknameConfirmedByServer: false,
    verificationSource: 'format_checked',
    playerId: formatCheck.playerId,
    serverZone: formatCheck.serverZone,
    targetAccountKey: formatCheck.targetAccountKey,
    nickname: '',
    message: `Format ID & Server valid untuk ${gameMeta.name} (Target: ${formatCheck.targetAccountKey}). Pastikan angka ID & Nickname sesuai profil di dalam game Anda.`,
  });
});

interface H2hDispatchResult {
  ok: boolean;
  statusCode?: number;
  provider?: string;
  orderStatus?: 'success' | 'processing';
  sn?: string;
  message?: string;
  targetAccountKey?: string;
  error?: string;
  rc?: string;
}

async function dispatchH2hTopUp(params: {
  invoiceCode: string;
  providerSku: string;
  playerId: string;
  serverZone: string;
  targetAccountKey: string;
}): Promise<H2hDispatchResult> {
  const cfg = getProviderConfig();

  if (cfg.digiflazzConfigured) {
    try {
      const sign = md5Hex(`${cfg.digiflazzUser}${cfg.digiflazzKey}${params.invoiceCode}`);
      const dfRes = await fetch('https://api.digiflazz.com/v1/transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cfg.digiflazzUser,
          buyer_sku_code: params.providerSku,
          customer_no: params.targetAccountKey,
          ref_id: params.invoiceCode,
          sign,
        }),
        signal: AbortSignal.timeout(15000),
      });

      const dfJson = (await dfRes.json()) as {
        data?: {
          ref_id?: string;
          status?: string;
          message?: string;
          sn?: string;
          rc?: string;
        };
      };

      const statusText = String(dfJson.data?.status || '');
      const isSuccess = statusText.toLowerCase() === 'sukses';
      const isPending = statusText.toLowerCase() === 'pending';

      if (!isSuccess && !isPending) {
        return {
          ok: false,
          statusCode: 400,
          provider: 'digiflazz',
          error: dfJson.data?.message || 'Transaksi ditolak oleh server Digiflazz.',
          rc: dfJson.data?.rc || '',
        };
      }

      const out: H2hDispatchResult = {
        ok: true,
        provider: 'digiflazz',
        orderStatus: isSuccess ? 'success' : 'processing',
        sn: dfJson.data?.sn || '',
        message:
          dfJson.data?.message ||
          (isSuccess ? 'Top-up resmi berhasil dikirim.' : 'Sedang diproses di server game (5–60 detik).'),
        targetAccountKey: params.targetAccountKey,
      };
      rememberH2hDispatch({
        invoiceCode: params.invoiceCode,
        provider: 'digiflazz',
        providerSku: params.providerSku,
        targetAccountKey: params.targetAccountKey,
        trxId: dfJson.data?.ref_id || params.invoiceCode,
        orderStatus: out.orderStatus!,
        sn: out.sn || '',
        message: out.message || '',
        updatedAt: Date.now(),
      });
      return out;
    } catch {
      return {
        ok: false,
        statusCode: 502,
        provider: 'digiflazz',
        error:
          'Koneksi ke server Digiflazz timeout atau gagal. Cek status di dashboard Digiflazz sebelum kirim ulang.',
      };
    }
  }

  try {
    const sign = md5Hex(`${cfg.vipId}${cfg.vipKey}`);
    const formParams = new URLSearchParams({
      key: cfg.vipKey,
      sign,
      type: 'order',
      service: params.providerSku,
      data_no: params.playerId,
      ...(params.serverZone ? { data_zone: params.serverZone } : {}),
    });
    const vipRes = await fetch('https://vip-reseller.co.id/api/game-feature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formParams.toString(),
      signal: AbortSignal.timeout(15000),
    });
    const vipJson = (await vipRes.json()) as {
      result?: boolean;
      data?: { trxid?: string; status?: string; note?: string };
      message?: string;
    };

    if (!vipJson.result) {
      return {
        ok: false,
        statusCode: 400,
        provider: 'vip_reseller',
        error: vipJson.message || 'Transaksi ditolak oleh VIP Reseller.',
      };
    }

    const trxStatus = String(vipJson.data?.status || '').toLowerCase();
    const out: H2hDispatchResult = {
      ok: true,
      provider: 'vip_reseller',
      orderStatus: trxStatus === 'success' ? 'success' : 'processing',
      sn: vipJson.data?.trxid || '',
      message: vipJson.message || 'Pesanan diteruskan ke server game melalui VIP Reseller.',
      targetAccountKey: params.targetAccountKey,
    };
    rememberH2hDispatch({
      invoiceCode: params.invoiceCode,
      provider: 'vip_reseller',
      providerSku: params.providerSku,
      targetAccountKey: params.targetAccountKey,
      trxId: vipJson.data?.trxid || '',
      orderStatus: out.orderStatus!,
      sn: vipJson.data?.note || vipJson.data?.trxid || '',
      message: out.message || '',
      updatedAt: Date.now(),
    });
    return out;
  } catch {
    return {
      ok: false,
      statusCode: 502,
      provider: 'vip_reseller',
      error: 'Koneksi ke server VIP Reseller gagal.',
    };
  }
}

let cachedDistributorServices: {
  expiresAt: number;
  items: DistributorServiceItem[];
} | null = null;

async function fetchDistributorServicesCached(): Promise<DistributorServiceItem[]> {
  if (cachedDistributorServices && cachedDistributorServices.expiresAt > Date.now()) {
    return cachedDistributorServices.items;
  }

  const cfg = getProviderConfig();
  const collected: DistributorServiceItem[] = [];

  if (cfg.digiflazzConfigured) {
    try {
      const sign = md5Hex(`${cfg.digiflazzUser}${cfg.digiflazzKey}pricelist`);
      const plRes = await fetch('https://api.digiflazz.com/v1/price-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cmd: 'prepaid',
          username: cfg.digiflazzUser,
          sign,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (plRes.ok) {
        const plJson = (await plRes.json()) as {
          data?: Array<{
            buyer_sku_code?: string;
            product_name?: string;
            brand?: string;
            price?: number;
            buyer_product_status?: boolean;
            seller_product_status?: boolean;
          }>;
        };
        if (Array.isArray(plJson.data)) {
          for (const row of plJson.data) {
            if (
              row.buyer_sku_code &&
              row.product_name &&
              row.buyer_product_status !== false &&
              row.seller_product_status !== false
            ) {
              collected.push({
                sku: String(row.buyer_sku_code),
                name: String(row.product_name),
                brand: String(row.brand || ''),
                price: typeof row.price === 'number' ? row.price : undefined,
              });
            }
          }
        }
      }
    } catch {
      // Ignore transient Digiflazz pricelist error
    }
  } else if (cfg.vipResellerConfigured) {
    try {
      const sign = md5Hex(`${cfg.vipId}${cfg.vipKey}`);
      const formParams = new URLSearchParams({
        key: cfg.vipKey,
        sign,
        type: 'services',
      });
      const vipRes = await fetch('https://vip-reseller.co.id/api/game-feature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formParams.toString(),
        signal: AbortSignal.timeout(10000),
      });
      if (vipRes.ok) {
        const vipJson = (await vipRes.json()) as {
          result?: boolean;
          data?: Array<{
            code?: string;
            name?: string;
            game?: string;
            status?: string;
            price?: { basic?: number; special?: number; premium?: number };
          }>;
        };
        if (vipJson.result && Array.isArray(vipJson.data)) {
          for (const row of vipJson.data) {
            if (row.code && row.name && String(row.status || '').toLowerCase() === 'available') {
              collected.push({
                sku: String(row.code),
                name: String(row.name),
                brand: String(row.game || ''),
                price: typeof row.price?.basic === 'number' ? row.price.basic : undefined,
              });
            }
          }
        }
      }
    } catch {
      // Ignore transient VIP Reseller services fetch error
    }
  }

  cachedDistributorServices = {
    expiresAt: Date.now() + 5 * 60 * 1000,
    items: collected,
  };
  return collected;
}

async function resolveAndDispatchH2hOrder(params: {
  invoiceCode: string;
  gameId: string;
  itemId: string;
  itemName: string;
  rawSku: string;
  playerId: string;
  serverZone: string;
  targetAccountKey: string;
}): Promise<H2hDispatchResult & { resolvedSku?: string; missingSku?: boolean }> {
  const cleanSku = /^[a-zA-Z0-9_\-\.]{2,40}$/.test(params.rawSku) ? params.rawSku : '';
  if (cleanSku) {
    const res = await dispatchH2hTopUp({
      invoiceCode: params.invoiceCode,
      providerSku: cleanSku,
      playerId: params.playerId,
      serverZone: params.serverZone,
      targetAccountKey: params.targetAccountKey,
    });
    return { ...res, resolvedSku: cleanSku };
  }

  if (!params.itemName) {
    return {
      ok: false,
      missingSku: true,
      statusCode: 400,
      error: 'Item ini belum memiliki Kode SKU Provider yang cocok di distributor.',
    };
  }

  const services = await fetchDistributorServicesCached();
  if (services.length === 0) {
    return {
      ok: false,
      missingSku: false,
      statusCode: 502,
      error:
        'Koneksi ke katalog produk distributor (Digiflazz / VIP Reseller) belum merespons. Periksa kredensial API & IP whitelist di akun distributor Anda.',
    };
  }

  const plan = planDistributorFulfillment(services, {
    gameId: params.gameId,
    itemId: params.itemId,
    itemName: params.itemName,
  });

  if (plan.length === 0) {
    return {
      ok: false,
      missingSku: true,
      statusCode: 400,
      error:
        'Item ini belum memiliki Kode SKU Provider yang cocok di distributor. Klik "Auto-Hubungkan SKU 20 Game" di tab Kelola Harga & Produk.',
    };
  }

  if (plan.length === 1) {
    const singleSku = plan[0].sku;
    const res = await dispatchH2hTopUp({
      invoiceCode: params.invoiceCode,
      providerSku: singleSku,
      playerId: params.playerId,
      serverZone: params.serverZone,
      targetAccountKey: params.targetAccountKey,
    });
    return { ...res, resolvedSku: singleSku };
  }

  // Bounded multi-SKU exact custom nominal fulfillment (max 3 official SKU calls)
  const snList: string[] = [];
  let allSuccess = true;
  let lastProvider = '';
  let lastError = '';
  for (let idx = 0; idx < plan.length; idx += 1) {
    const step = plan[idx];
    const subRef = `${params.invoiceCode}-P${idx + 1}`;
    const stepRes = await dispatchH2hTopUp({
      invoiceCode: subRef,
      providerSku: step.sku,
      playerId: params.playerId,
      serverZone: params.serverZone,
      targetAccountKey: params.targetAccountKey,
    });
    if (!stepRes.ok) {
      lastError = stepRes.error || `Gagal mengirim paket ${step.name}.`;
      return {
        ok: false,
        statusCode: stepRes.statusCode || 400,
        provider: stepRes.provider,
        resolvedSku: plan.map((s) => s.sku).join('+'),
        error: snList.length > 0
          ? `Sebagian terkirim (${snList.join(', ')}), namun tahap berikutnya gagal: ${lastError}`
          : lastError,
      };
    }
    lastProvider = stepRes.provider || lastProvider;
    if (stepRes.orderStatus !== 'success') allSuccess = false;
    if (stepRes.sn) snList.push(stepRes.sn);
  }

  const combinedSku = plan.map((s) => s.sku).join('+');
  const combinedSn = snList.join(' | ');
  const combinedStatus: 'success' | 'processing' = allSuccess ? 'success' : 'processing';
  const combinedMessage = allSuccess
    ? `${params.itemName} resmi terkirim (${plan.length} paket SKU) ke ${params.targetAccountKey}.`
    : `${params.itemName} sedang diproses (${plan.length} paket SKU) ke ${params.targetAccountKey} (5–60 detik).`;

  rememberH2hDispatch({
    invoiceCode: params.invoiceCode,
    provider: lastProvider || 'digiflazz',
    providerSku: combinedSku,
    targetAccountKey: params.targetAccountKey,
    trxId: params.invoiceCode,
    orderStatus: combinedStatus,
    sn: combinedSn,
    message: combinedMessage,
    updatedAt: Date.now(),
  });

  return {
    ok: true,
    provider: lastProvider || 'digiflazz',
    orderStatus: combinedStatus,
    sn: combinedSn,
    message: combinedMessage,
    targetAccountKey: params.targetAccountKey,
    resolvedSku: combinedSku,
  };
}

app.post('/api/fulfill-order', async (req, res) => {
  const authCheck = await verifyAdminBearerToken(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(401).json({ ok: false, error: authCheck.error });
    return;
  }

  const body = req.body as {
    invoiceCode?: unknown;
    gameId?: unknown;
    itemId?: unknown;
    itemName?: unknown;
    playerId?: unknown;
    serverZone?: unknown;
    providerSku?: unknown;
  };

  const invoiceCode = typeof body?.invoiceCode === 'string' ? body.invoiceCode.trim() : '';
  const gameId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
  const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
  const itemName = typeof body?.itemName === 'string' ? body.itemName.trim() : '';
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim() : '';
  const serverZone = typeof body?.serverZone === 'string' ? body.serverZone.trim() : '';
  const rawSku = typeof body?.providerSku === 'string' ? body.providerSku.trim() : '';

  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(invoiceCode)) {
    res.status(400).json({ ok: false, error: 'Kode invoice tidak valid.' });
    return;
  }

  const gameMeta = DEFAULT_GAMES.find((g) => g.id === gameId) ?? {
    id: gameId,
    name: gameId,
    zoneRequired: Boolean(serverZone),
    zoneLabel: 'Zone / Server',
  };
  const accountCheck = validateGameAccountId(gameMeta, playerId, serverZone);
  if (!accountCheck.valid) {
    res.status(400).json({
      ok: false,
      error: accountCheck.errors.playerId || accountCheck.errors.serverZone || 'ID tujuan tidak valid.',
    });
    return;
  }

  const cfg = getProviderConfig();
  if (!cfg.liveAutoFulfillment) {
    res.status(400).json({
      ok: false,
      configured: false,
      error:
        'API Distributor H2H (DIGIFLAZZ_USERNAME / DIGIFLAZZ_API_KEY atau VIP_RESELLER) belum diisi di Secrets server. Kirim item secara manual ke ID pembeli lalu isi Serial Number (SN) asli saat konfirmasi selesai.',
    });
    return;
  }

  const dispatched = await resolveAndDispatchH2hOrder({
    invoiceCode,
    gameId,
    itemId,
    itemName,
    rawSku,
    playerId: accountCheck.playerId,
    serverZone: accountCheck.serverZone,
    targetAccountKey: accountCheck.targetAccountKey,
  });

  if (!dispatched.ok) {
    res.status(dispatched.statusCode || 400).json(dispatched);
    return;
  }

  res.json(dispatched);
});

app.post('/api/sync-distributor-skus', async (req, res) => {
  const authCheck = await verifyAdminBearerToken(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(401).json({ ok: false, error: authCheck.error });
    return;
  }

  const cfg = getProviderConfig();
  if (!cfg.liveAutoFulfillment) {
    res.status(400).json({
      ok: false,
      error:
        'Distributor H2H belum terhubung. Tambahkan DIGIFLAZZ_USERNAME + DIGIFLAZZ_API_KEY atau VIP_RESELLER_API_ID + VIP_RESELLER_API_KEY di Secrets server terlebih dahulu.',
    });
    return;
  }

  const body = req.body as {
    items?: Array<{ id?: unknown; gameId?: unknown; name?: unknown; providerSku?: unknown }>;
  };

  const targetItems =
    Array.isArray(body?.items) && body.items.length > 0 && body.items.length <= 250
      ? body.items
          .map((item) => ({
            id: typeof item.id === 'string' ? item.id.trim() : '',
            gameId: typeof item.gameId === 'string' ? item.gameId.trim() : '',
            name: typeof item.name === 'string' ? item.name.trim() : '',
            providerSku: typeof item.providerSku === 'string' ? item.providerSku.trim() : '',
          }))
          .filter((item) => item.id && item.gameId && item.name)
      : DEFAULT_ITEMS;

  cachedDistributorServices = null;
  const services = await fetchDistributorServicesCached();
  if (services.length === 0) {
    res.status(502).json({
      ok: false,
      error:
        'Daftar produk distributor kosong atau gagal diambil. Periksa kembali kredensial & IP whitelist Digiflazz / VIP Reseller.',
    });
    return;
  }

  const proposals = matchCatalogItemsToDistributor(targetItems, services);
  res.json({
    ok: true,
    provider: cfg.digiflazzConfigured ? 'digiflazz' : 'vip_reseller',
    totalServicesFetched: services.length,
    matchedCount: proposals.length,
    proposals,
  });
});

app.post('/api/instant-fulfill', async (req, res) => {
  const body = req.body as {
    invoiceCode?: unknown;
    gameId?: unknown;
    itemId?: unknown;
    itemName?: unknown;
    playerId?: unknown;
    serverZone?: unknown;
    providerSku?: unknown;
  };

  const invoiceCode = typeof body?.invoiceCode === 'string' ? body.invoiceCode.trim() : '';
  const gameId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
  const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
  const itemName = typeof body?.itemName === 'string' ? body.itemName.trim() : '';
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim() : '';
  const serverZone = typeof body?.serverZone === 'string' ? body.serverZone.trim() : '';
  const rawSku = typeof body?.providerSku === 'string' ? body.providerSku.trim() : '';

  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(invoiceCode)) {
    res.status(400).json({ ok: false, error: 'Kode invoice tidak valid.' });
    return;
  }

  const gameMeta = DEFAULT_GAMES.find((g) => g.id === gameId) ?? {
    id: gameId,
    name: gameId,
    zoneRequired: Boolean(serverZone),
    zoneLabel: 'Zone / Server',
  };
  const accountCheck = validateGameAccountId(gameMeta, playerId, serverZone);
  if (!accountCheck.valid) {
    res.status(400).json({
      ok: false,
      error: accountCheck.errors.playerId || accountCheck.errors.serverZone || 'ID tujuan tidak valid.',
    });
    return;
  }

  const cfg = getProviderConfig();
  if (!cfg.liveAutoFulfillment) {
    res.json({
      ok: true,
      dispatched: false,
      orderStatus: 'paid',
      reason: 'h2h_not_configured',
      message:
        'Konfirmasi pembayaran diterima. Hubungkan Digiflazz / VIP Reseller di Secrets agar pesanan diproses otomatis < 1 menit.',
    });
    return;
  }

  const webhookVerified = verifiedPaidWebhookInvoices.has(invoiceCode);
  if (!webhookVerified && !cfg.autoDispatchOnConfirm) {
    res.json({
      ok: true,
      dispatched: false,
      orderStatus: 'paid',
      reason: 'awaiting_admin_or_webhook',
      message:
        'Konfirmasi bayar masuk. Sistem/Admin akan meneruskan otomatis ke server game (< 1 menit saat /admin aktif atau webhook pembayaran terhubung).',
    });
    return;
  }

  const dispatched = await resolveAndDispatchH2hOrder({
    invoiceCode,
    gameId,
    itemId,
    itemName,
    rawSku,
    playerId: accountCheck.playerId,
    serverZone: accountCheck.serverZone,
    targetAccountKey: accountCheck.targetAccountKey,
  });

  if (!dispatched.ok) {
    res.json({
      ok: true,
      dispatched: false,
      orderStatus: 'paid',
      reason: dispatched.missingSku ? 'sku_unmapped' : 'h2h_deferred',
      resolvedSku: dispatched.resolvedSku || '',
      message:
        dispatched.error ||
        'Pengiriman otomatis H2H tertunda, diteruskan ke antrean admin.',
    });
    return;
  }

  res.json({
    ...dispatched,
    dispatched: true,
  });
});

app.post('/api/check-h2h-status', async (req, res) => {
  const body = req.body as { invoiceCode?: unknown; providerSku?: unknown };
  const invoiceCode = typeof body?.invoiceCode === 'string' ? body.invoiceCode.trim() : '';
  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(invoiceCode)) {
    res.status(400).json({ ok: false, error: 'Kode invoice tidak valid.' });
    return;
  }

  const tracked = recentH2hDispatches.get(invoiceCode);
  if (!tracked) {
    res.json({ ok: true, found: false });
    return;
  }

  if (tracked.orderStatus === 'success' || tracked.orderStatus === 'failed') {
    res.json({
      ok: true,
      found: true,
      provider: tracked.provider,
      orderStatus: tracked.orderStatus,
      sn: tracked.sn,
      message: tracked.message,
    });
    return;
  }

  const cfg = getProviderConfig();
  if (tracked.provider === 'digiflazz' && cfg.digiflazzConfigured) {
    try {
      const sign = md5Hex(`${cfg.digiflazzUser}${cfg.digiflazzKey}${invoiceCode}`);
      const dfRes = await fetch('https://api.digiflazz.com/v1/transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cfg.digiflazzUser,
          buyer_sku_code: tracked.providerSku,
          customer_no: tracked.targetAccountKey,
          ref_id: invoiceCode,
          sign,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (dfRes.ok) {
        const dfJson = (await dfRes.json()) as {
          data?: { status?: string; sn?: string; message?: string };
        };
        const st = String(dfJson.data?.status || '').toLowerCase();
        const nextStatus: 'processing' | 'success' | 'failed' =
          st === 'sukses' ? 'success' : st === 'gagal' ? 'failed' : 'processing';
        tracked.orderStatus = nextStatus;
        tracked.sn = dfJson.data?.sn || tracked.sn;
        tracked.message = dfJson.data?.message || tracked.message;
        tracked.updatedAt = Date.now();
      }
    } catch {
      // Return last known status on transient network failure
    }
  } else if (tracked.provider === 'vip_reseller' && cfg.vipResellerConfigured && tracked.trxId) {
    try {
      const sign = md5Hex(`${cfg.vipId}${cfg.vipKey}`);
      const formParams = new URLSearchParams({
        key: cfg.vipKey,
        sign,
        type: 'status',
        trxid: tracked.trxId,
      });
      const vipRes = await fetch('https://vip-reseller.co.id/api/game-feature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formParams.toString(),
        signal: AbortSignal.timeout(10000),
      });
      if (vipRes.ok) {
        const vipJson = (await vipRes.json()) as {
          result?: boolean;
          data?: Array<{ status?: string; note?: string }>;
          message?: string;
        };
        const item = Array.isArray(vipJson.data) ? vipJson.data[0] : undefined;
        const st = String(item?.status || '').toLowerCase();
        if (st) {
          tracked.orderStatus =
            st === 'success' ? 'success' : st === 'error' || st === 'failed' ? 'failed' : 'processing';
          tracked.sn = item?.note || tracked.sn;
          tracked.message = vipJson.message || tracked.message;
          tracked.updatedAt = Date.now();
        }
      }
    } catch {
      // Ignore transient VIP Reseller polling error
    }
  }

  res.json({
    ok: true,
    found: true,
    provider: tracked.provider,
    resolvedSku: tracked.providerSku,
    orderStatus: tracked.orderStatus,
    sn: tracked.sn,
    message: tracked.message,
    updatedAt: tracked.updatedAt,
  });
});

app.post('/api/digiflazz-webhook', (req, res) => {
  const cfg = getProviderConfig();
  if (!cfg.digiflazzWebhookSecret) {
    res.status(503).json({ ok: false, error: 'DIGIFLAZZ_WEBHOOK_SECRET belum dikonfigurasi.' });
    return;
  }

  const rawSig = String(req.headers['x-hub-signature'] || '');
  const rawPayload =
    (req as express.Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body || {});
  const expectedSig = `sha1=${crypto
    .createHmac('sha1', cfg.digiflazzWebhookSecret)
    .update(rawPayload)
    .digest('hex')}`;

  if (!rawSig || !safeTimingEqual(rawSig, expectedSig)) {
    res.status(401).json({ ok: false, error: 'Signature webhook tidak valid.' });
    return;
  }

  const data = (req.body as { data?: { ref_id?: string; status?: string; sn?: string; message?: string; buyer_sku_code?: string; customer_no?: string } })?.data;
  const invoiceCode = typeof data?.ref_id === 'string' ? data.ref_id.trim() : '';
  if (invoiceCode && /^[a-zA-Z0-9_\-]{6,40}$/.test(invoiceCode)) {
    const st = String(data?.status || '').toLowerCase();
    const mapped: 'processing' | 'success' | 'failed' =
      st === 'sukses' ? 'success' : st === 'gagal' ? 'failed' : 'processing';
    const existing = recentH2hDispatches.get(invoiceCode);
    rememberH2hDispatch({
      invoiceCode,
      provider: 'digiflazz',
      providerSku: existing?.providerSku || String(data?.buyer_sku_code || ''),
      targetAccountKey: existing?.targetAccountKey || String(data?.customer_no || ''),
      trxId: invoiceCode,
      orderStatus: mapped,
      sn: String(data?.sn || existing?.sn || ''),
      message: String(data?.message || existing?.message || ''),
      updatedAt: Date.now(),
    });
  }

  res.json({ ok: true });
});

app.post('/api/payment-webhook', async (req, res) => {
  const cfg = getProviderConfig();
  if (!cfg.paymentWebhookSecret) {
    res.status(503).json({ ok: false, error: 'PAYMENT_WEBHOOK_SECRET belum dikonfigurasi.' });
    return;
  }

  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerSecret = String(req.headers['x-webhook-secret'] || bearerToken);
  if (!headerSecret || !safeTimingEqual(headerSecret, cfg.paymentWebhookSecret)) {
    res.status(401).json({ ok: false, error: 'Token webhook pembayaran tidak valid.' });
    return;
  }

  const body = req.body as {
    invoiceCode?: unknown;
    amount?: unknown;
    gameId?: unknown;
    itemId?: unknown;
    itemName?: unknown;
    playerId?: unknown;
    serverZone?: unknown;
    providerSku?: unknown;
  };

  const invoiceCode = typeof body?.invoiceCode === 'string' ? body.invoiceCode.trim() : '';
  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(invoiceCode)) {
    res.status(400).json({ ok: false, error: 'Kode invoice tidak valid.' });
    return;
  }

  rememberPaidWebhookInvoice(
    invoiceCode,
    typeof body?.amount === 'number' ? body.amount : undefined
  );

  // Optional direct dispatch if order payload is passed alongside webhook notification
  const gameId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim() : '';
  const serverZone = typeof body?.serverZone === 'string' ? body.serverZone.trim() : '';
  const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
  const itemName = typeof body?.itemName === 'string' ? body.itemName.trim() : '';
  const rawSku = typeof body?.providerSku === 'string' ? body.providerSku.trim() : '';

  if (cfg.liveAutoFulfillment && gameId && playerId) {
    const gameMeta = DEFAULT_GAMES.find((g) => g.id === gameId) ?? {
      id: gameId,
      name: gameId,
      zoneRequired: Boolean(serverZone),
      zoneLabel: 'Zone / Server',
    };
    const accountCheck = validateGameAccountId(gameMeta, playerId, serverZone);
    if (accountCheck.valid) {
      const dispatched = await resolveAndDispatchH2hOrder({
        invoiceCode,
        gameId,
        itemId,
        itemName,
        rawSku,
        playerId: accountCheck.playerId,
        serverZone: accountCheck.serverZone,
        targetAccountKey: accountCheck.targetAccountKey,
      });
      res.json({ ok: true, verified: true, dispatched });
      return;
    }
  }

  res.json({ ok: true, verified: true, invoiceCode });
});

app.post('/api/verify-promo-code', (req, res) => {
  const body = req.body as { promoCode?: unknown };
  const rawPromoCode = typeof body?.promoCode === 'string' ? body.promoCode : '';
  const check = verifyPromoCodeSecret(rawPromoCode);
  res.json({
    valid: check.valid,
    promoTag: check.valid ? FREE_PROMO_TAG : '',
    discountPercent: check.valid ? 100 : 0,
    message: check.message,
  });
});

app.post('/api/promo-fulfill', async (req, res) => {
  const body = req.body as {
    promoCode?: unknown;
    invoiceCode?: unknown;
    gameId?: unknown;
    itemId?: unknown;
    itemName?: unknown;
    playerId?: unknown;
    serverZone?: unknown;
    providerSku?: unknown;
  };

  const rawPromoCode = typeof body?.promoCode === 'string' ? body.promoCode.trim() : '';
  const promoCheck = verifyPromoCodeSecret(rawPromoCode);
  if (!promoCheck.valid) {
    res.status(400).json({ ok: false, validPromo: false, error: promoCheck.message });
    return;
  }

  const invoiceCode = typeof body?.invoiceCode === 'string' ? body.invoiceCode.trim() : '';
  const gameId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
  const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
  const itemName = typeof body?.itemName === 'string' ? body.itemName.trim() : '';
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim() : '';
  const serverZone = typeof body?.serverZone === 'string' ? body.serverZone.trim() : '';
  const rawSku = typeof body?.providerSku === 'string' ? body.providerSku.trim() : '';

  if (!/^[a-zA-Z0-9_\-]{6,40}$/.test(invoiceCode)) {
    res.status(400).json({ ok: false, error: 'Kode invoice tidak valid.' });
    return;
  }

  const gameMeta = DEFAULT_GAMES.find((g) => g.id === gameId) ?? {
    id: gameId,
    name: gameId,
    zoneRequired: Boolean(serverZone),
    zoneLabel: 'Zone / Server',
  };
  const accountCheck = validateGameAccountId(gameMeta, playerId, serverZone);
  if (!accountCheck.valid) {
    res.status(400).json({
      ok: false,
      error: accountCheck.errors.playerId || accountCheck.errors.serverZone || 'ID tujuan tidak valid.',
    });
    return;
  }

  const cfg = getProviderConfig();
  if (cfg.liveAutoFulfillment) {
    const dispatched = await resolveAndDispatchH2hOrder({
      invoiceCode,
      gameId,
      itemId,
      itemName,
      rawSku,
      playerId: accountCheck.playerId,
      serverZone: accountCheck.serverZone,
      targetAccountKey: accountCheck.targetAccountKey,
    });
    if (dispatched.ok) {
      res.json({
        ...dispatched,
        validPromo: true,
        fulfilled: true,
        promoTag: FREE_PROMO_TAG,
      });
      return;
    }

    if (!dispatched.missingSku) {
      res.json({
        ok: true,
        validPromo: true,
        fulfilled: false,
        resolvedSku: dispatched.resolvedSku || '',
        promoTag: FREE_PROMO_TAG,
        orderStatus: 'paid',
        sn: '',
        provider: 'manual_admin',
        targetAccountKey: accountCheck.targetAccountKey,
        message: `Kode promo gratis terverifikasi (Rp 0 · Tanpa Bayar). Pengiriman otomatis H2H${
          dispatched.resolvedSku ? ` (SKU: ${dispatched.resolvedSku})` : ''
        } tertunda: ${
          dispatched.error || 'menunggu saldo / izin distributor aktif'
        }. Pesanan diteruskan ke antrean kirim admin.`,
      });
      return;
    }
  }

  res.json({
    ok: true,
    validPromo: true,
    fulfilled: false,
    promoTag: FREE_PROMO_TAG,
    orderStatus: 'paid',
    sn: '',
    provider: 'manual_admin',
    targetAccountKey: accountCheck.targetAccountKey,
    message: !cfg.liveAutoFulfillment
      ? 'Kode promo gratis terverifikasi (Rp 0 · Tanpa Bayar). Agar item langsung masuk otomatis ke akun game tanpa menunggu admin, tambahkan kunci API distributor H2H (Digiflazz / VIP Reseller) di Secrets server.'
      : 'Kode promo gratis terverifikasi (Rp 0 · Tanpa Bayar). Item ini belum memiliki Kode SKU Provider yang cocok di distributor sehingga diteruskan ke antrean kirim admin.',
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  // Clean rewrite for /admin -> /admin.html
  app.use((req, _res, next) => {
    if (req.path === '/admin' || req.path === '/admin/') {
      req.url = '/admin.html';
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/admin', (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('/admin.html', (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Alfa TopUp Store server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
