import { calculateOrderTotals } from './pricing.ts';
import type { PaymentMethodCode } from '../types/store';

// Public non-secret tag stored on Firestore order documents for verified free promo orders.
// Actual promo secret verification runs strictly on the server (/api/verify-promo-code & /api/promo-fulfill).
export const FREE_PROMO_TAG = 'PROMO-GRATIS-100';

export interface PromoValidationResult {
  valid: boolean;
  promoTag: string;
  discountPercent: number;
  message: string;
}

export interface PromoOrderTotals {
  itemPrice: number;
  adminFee: number;
  discountAmount: number;
  totalAmount: number;
  isFreePromo: boolean;
  promoCode: string;
}

export function calculatePromoOrderTotals(
  itemPrice: number,
  method: PaymentMethodCode,
  isPromoApplied: boolean | string = false
): PromoOrderTotals {
  const base = calculateOrderTotals(itemPrice, method);
  const active =
    isPromoApplied === true ||
    (typeof isPromoApplied === 'string' && isPromoApplied.trim() === FREE_PROMO_TAG);

  if (active) {
    const discountAmount = base.itemPrice + base.adminFee;
    return {
      itemPrice: base.itemPrice,
      adminFee: base.adminFee,
      discountAmount,
      totalAmount: 0,
      isFreePromo: true,
      promoCode: FREE_PROMO_TAG,
    };
  }

  return {
    itemPrice: base.itemPrice,
    adminFee: base.adminFee,
    discountAmount: 0,
    totalAmount: base.totalAmount,
    isFreePromo: false,
    promoCode: '',
  };
}

export interface DistributorServiceItem {
  sku: string;
  name: string;
  brand: string;
  price?: number;
}

const GAME_BRAND_KEYWORDS: Record<string, string[]> = {
  mlbb: ['mobile legends', 'mobile legend', 'mlbb'],
  'free-fire': ['free fire', 'ff ', 'freefire'],
  'pubg-mobile': ['pubg mobile', 'pubgm', 'pubg'],
  valorant: ['valorant'],
  'genshin-impact': ['genshin impact', 'genshin'],
  'magic-chess-go-go': ['magic chess', 'mcgg'],
  'delta-force': ['delta force'],
  'arknights-endfield': ['arknights', 'endfield'],
  'fc-mobile': ['fc mobile', 'fifa mobile', 'ea sports fc'],
  'honkai-star-rail': ['honkai star rail', 'honkai: star rail', 'hsr'],
  'zenless-zone-zero': ['zenless zone zero', 'zenless', 'zzz'],
  'wuthering-waves': ['wuthering waves', 'wuwa'],
  'blood-strike': ['blood strike'],
  'arena-breakout': ['arena breakout'],
  efootball: ['efootball', 'e-football', 'pes'],
  'honor-of-kings': ['honor of kings', 'hok'],
  'lol-wild-rift': ['wild rift', 'league of legends'],
  'cod-mobile': ['call of duty', 'cod mobile', 'codm'],
  roblox: ['roblox'],
  'steam-wallet': ['steam'],
};

const SPECIAL_KEYWORD_MATCHERS: Array<{ test: RegExp; matchAny: RegExp }> = [
  { test: /weekly\s*(diamond|chess)?\s*pass|wdp/i, matchAny: /weekly|wdp/i },
  { test: /welkin/i, matchAny: /welkin/i },
  { test: /express\s*supply/i, matchAny: /express/i },
  { test: /inter-?knot/i, matchAny: /inter-?knot/i },
  { test: /lunite\s*subscription/i, matchAny: /subscription|monthly/i },
  { test: /membership\s*mingguan/i, matchAny: /mingguan|weekly/i },
  { test: /star\s*pass/i, matchAny: /star\s*pass/i },
  { test: /battle\s*pass/i, matchAny: /battle\s*pass/i },
  { test: /protocol\s*supply|monthly\s*pass/i, matchAny: /supply|monthly/i },
];

const MEMBERSHIP_EXCLUSION_REGEX =
  /pass|wdp|welkin|express|inter-?knot|subscription|monthly|mingguan|bulanan|starlight|twilight|membership/i;

function getGameCandidates(
  services: DistributorServiceItem[],
  gameId: string
): DistributorServiceItem[] {
  const brandKeys = GAME_BRAND_KEYWORDS[gameId] || [gameId.replace(/-/g, ' ')];
  return services
    .filter((svc) => {
      const haystack = `${svc.brand} ${svc.name}`.toLowerCase();
      return brandKeys.some((kw) => haystack.includes(kw));
    })
    .sort(
      (a, b) => (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER)
    );
}

export function findMatchingDistributorService(
  services: DistributorServiceItem[],
  params: { gameId: string; itemId?: string; itemName: string }
): DistributorServiceItem | null {
  const sortedByPrice = getGameCandidates(services, params.gameId);
  if (sortedByPrice.length === 0) return null;

  const lowerName = params.itemName.toLowerCase();

  for (const matcher of SPECIAL_KEYWORD_MATCHERS) {
    if (matcher.test.test(lowerName)) {
      const hit = sortedByPrice.find((svc) => matcher.matchAny.test(svc.name));
      if (hit) return hit;
    }
  }

  // Exclude membership/pass SKUs when matching plain numeric currency amounts
  const isMembershipRequest = MEMBERSHIP_EXCLUSION_REGEX.test(params.itemName);
  const pool = isMembershipRequest
    ? sortedByPrice
    : sortedByPrice.filter((svc) => !MEMBERSHIP_EXCLUSION_REGEX.test(svc.name));

  // Extract main numeric token (handles "Steam Wallet IDR 45.000" -> 45000 or 45, or "86 Diamonds" -> 86)
  const cleanNormalized = params.itemName.replace(/(\d)\.(\d{3})\b/g, '$1$2');
  const numMatch = cleanNormalized.match(/\b(\d{1,7})\b/);
  if (!numMatch) return null;

  const qtyToken = numMatch[1];
  const exactRegex = new RegExp(`(?:^|\\D)${qtyToken}(?:\\D|$)`);
  const matches = pool.filter((svc) =>
    exactRegex.test(svc.name.replace(/(\d)\.(\d{3})\b/g, '$1$2'))
  );
  if (matches.length > 0) return matches[0];

  // For IDR amounts like 45000 where distributor writes "45K" or "45.000"
  if (qtyToken.endsWith('000') && qtyToken.length >= 4) {
    const shortK = qtyToken.slice(0, -3);
    const shortRegex = new RegExp(`(?:^|\\D)${shortK}\\s*k(?:\\D|$)`, 'i');
    const kMatches = pool.filter((svc) => shortRegex.test(svc.name));
    if (kMatches.length > 0) return kMatches[0];
  }

  return null;
}

export function findMatchingProviderSku(
  services: DistributorServiceItem[],
  params: { gameId: string; itemId?: string; itemName: string }
): string {
  return findMatchingDistributorService(services, params)?.sku ?? '';
}

export interface PlannedFulfillmentStep {
  sku: string;
  name: string;
  quantity: number;
}

/**
 * Resolves either a single exact SKU match OR (for custom nominal orders)
 * a bounded exact decomposition (<= 3 official SKU dispatches) whose sum equals the requested quantity.
 */
export function planDistributorFulfillment(
  services: DistributorServiceItem[],
  params: { gameId: string; itemId?: string; itemName: string }
): PlannedFulfillmentStep[] {
  const exact = findMatchingDistributorService(services, params);
  if (exact) {
    return [{ sku: exact.sku, name: exact.name, quantity: 1 }];
  }

  const isCustomOrder =
    Boolean(params.itemId?.startsWith('custom-')) ||
    /\(nominal bebas\)/i.test(params.itemName);
  if (!isCustomOrder) return [];

  const cleanNormalized = params.itemName.replace(/(\d)\.(\d{3})\b/g, '$1$2');
  const targetMatch = cleanNormalized.match(/\b(\d{1,7})\b/);
  if (!targetMatch) return [];
  const targetQty = Number(targetMatch[1]);
  if (!Number.isFinite(targetQty) || targetQty <= 0) return [];

  const candidates = getGameCandidates(services, params.gameId);
  const denomMap = new Map<number, DistributorServiceItem>();

  for (const svc of candidates) {
    if (MEMBERSHIP_EXCLUSION_REGEX.test(svc.name)) continue;
    const svcNorm = svc.name.replace(/(\d)\.(\d{3})\b/g, '$1$2');
    const svcNum = svcNorm.match(/\b(\d{1,7})\b/);
    if (!svcNum) continue;
    const denom = Number(svcNum[1]);
    if (!Number.isFinite(denom) || denom <= 0 || denom > targetQty) continue;

    const existing = denomMap.get(denom);
    if (
      !existing ||
      (svc.price ?? Number.MAX_SAFE_INTEGER) <
        (existing.price ?? Number.MAX_SAFE_INTEGER)
    ) {
      denomMap.set(denom, svc);
    }
  }

  const denoms = Array.from(denomMap.keys()).sort((a, b) => b - a);
  if (denoms.length === 0) return [];

  // Exact <= 3-SKU bounded search prioritizing minimum steps then minimum total distributor price
  let bestCombo: DistributorServiceItem[] | null = null;
  let bestCost = Number.MAX_SAFE_INTEGER;

  for (let i = 0; i < denoms.length; i += 1) {
    const d1 = denoms[i];
    const s1 = denomMap.get(d1)!;
    if (d1 === targetQty) {
      return [{ sku: s1.sku, name: s1.name, quantity: d1 }];
    }
    for (let j = i; j < denoms.length; j += 1) {
      const d2 = denoms[j];
      const s2 = denomMap.get(d2)!;
      const sum2 = d1 + d2;
      if (sum2 === targetQty) {
        const cost2 = (s1.price ?? 0) + (s2.price ?? 0);
        if (!bestCombo || bestCombo.length > 2 || cost2 < bestCost) {
          bestCombo = [s1, s2];
          bestCost = cost2;
        }
      }
      if (sum2 < targetQty && (!bestCombo || bestCombo.length > 2)) {
        for (let k = j; k < denoms.length; k += 1) {
          const d3 = denoms[k];
          if (sum2 + d3 === targetQty) {
            const s3 = denomMap.get(d3)!;
            const cost3 = (s1.price ?? 0) + (s2.price ?? 0) + (s3.price ?? 0);
            if (!bestCombo || cost3 < bestCost) {
              bestCombo = [s1, s2, s3];
              bestCost = cost3;
            }
          }
        }
      }
    }
  }

  if (!bestCombo) return [];

  return bestCombo.map((svc) => {
    const svcNorm = svc.name.replace(/(\d)\.(\d{3})\b/g, '$1$2');
    const qty = Number(svcNorm.match(/\b(\d{1,7})\b/)?.[1] ?? 1);
    return { sku: svc.sku, name: svc.name, quantity: qty };
  });
}

export interface SkuSyncProposal {
  itemId: string;
  gameId: string;
  itemName: string;
  matchedSku: string;
  distributorName: string;
  distributorCost?: number;
}

export function matchCatalogItemsToDistributor(
  catalogItems: Array<{ id: string; gameId: string; name: string; providerSku?: string }>,
  services: DistributorServiceItem[]
): SkuSyncProposal[] {
  const proposals: SkuSyncProposal[] = [];
  for (const item of catalogItems) {
    const hit = findMatchingDistributorService(services, {
      gameId: item.gameId,
      itemId: item.id,
      itemName: item.name,
    });
    if (hit) {
      proposals.push({
        itemId: item.id,
        gameId: item.gameId,
        itemName: item.name,
        matchedSku: hit.sku,
        distributorName: hit.name,
        distributorCost: hit.price,
      });
    }
  }
  return proposals;
}

