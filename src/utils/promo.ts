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
  'free-fire': ['free fire', 'freefire', 'garena free fire'],
  'pubg-mobile': ['pubg mobile', 'pubgm', 'pubg'],
  valorant: ['valorant'],
  'genshin-impact': ['genshin impact', 'genshin'],
  'magic-chess-go-go': ['magic chess', 'mcgg', 'magic chess: go go'],
  'delta-force': ['delta force'],
  'arknights-endfield': ['arknights', 'endfield', 'arknights: endfield'],
  'fc-mobile': ['fc mobile', 'fifa mobile', 'ea sports fc'],
  'honkai-star-rail': ['honkai star rail', 'honkai: star rail', 'hsr'],
  'zenless-zone-zero': ['zenless zone zero', 'zenless', 'zzz'],
  'wuthering-waves': ['wuthering waves', 'wuwa'],
  'blood-strike': ['blood strike', 'bloodstrike'],
  'arena-breakout': ['arena breakout'],
  efootball: ['efootball', 'e-football', 'pes'],
  'honor-of-kings': ['honor of kings', 'hok'],
  'lol-wild-rift': ['wild rift', 'league of legends'],
  'cod-mobile': ['call of duty', 'cod mobile', 'codm'],
  roblox: ['roblox'],
  'steam-wallet': ['steam', 'steam wallet'],
};

const SPECIAL_KEYWORD_MATCHERS: Array<{ test: RegExp; matchAny: RegExp }> = [
  { test: /weekly\s*(diamond|chess)?\s*pass|wdp/i, matchAny: /weekly|wdp/i },
  { test: /welkin/i, matchAny: /welkin/i },
  { test: /express\s*supply/i, matchAny: /express/i },
  { test: /inter-?knot/i, matchAny: /inter-?knot/i },
  { test: /lunite\s*subscription/i, matchAny: /subscription|monthly/i },
  { test: /membership\s*mingguan/i, matchAny: /mingguan|weekly/i },
  { test: /membership\s*bulanan/i, matchAny: /bulanan|monthly/i },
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

export interface PlanFulfillmentOptions {
  allowMinimumCover?: boolean;
  maxSteps?: number;
}

function parseServiceDenom(svcName: string): number {
  const norm = svcName.replace(/(\d)\.(\d{3})\b/g, '$1$2');
  const m = norm.match(/\b(\d{1,7})\b/);
  if (!m) return 0;
  let val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return 0;
  // Handle "45K" shorthand for IDR vouchers
  const kMatch = norm.match(new RegExp(`\\b${m[1]}\\s*k\\b`, 'i'));
  if (kMatch && val < 10000) {
    val *= 1000;
  }
  return val;
}

/**
 * Resolves either a single exact SKU match OR (for custom nominal orders)
 * a bounded exact DP decomposition (default <= 8 official SKU dispatches) whose sum equals targetQty,
 * with optional minimum-cover fallback (>= targetQty) so arbitrary custom numbers never get stranded.
 */
export function planDistributorFulfillment(
  services: DistributorServiceItem[],
  params: { gameId: string; itemId?: string; itemName: string },
  options: PlanFulfillmentOptions = {}
): PlannedFulfillmentStep[] {
  const exact = findMatchingDistributorService(services, params);
  if (exact) {
    return [{ sku: exact.sku, name: exact.name, quantity: parseServiceDenom(exact.name) || 1 }];
  }

  const isCustomOrder =
    Boolean(params.itemId?.startsWith('custom-')) ||
    /\(nominal bebas\)/i.test(params.itemName);
  if (!isCustomOrder) return [];

  const cleanNormalized = params.itemName.replace(/(\d)\.(\d{3})\b/g, '$1$2');
  const targetMatch = cleanNormalized.match(/\b(\d{1,7})\b/);
  if (!targetMatch) return [];
  let targetQty = Number(targetMatch[1]);
  if (!Number.isFinite(targetQty) || targetQty <= 0) return [];
  if (/\(\s*x\s*rp\s*1000\s*\)/i.test(cleanNormalized) && targetQty < 1000) {
    targetQty *= 1000;
  }

  const candidates = getGameCandidates(services, params.gameId);
  const denomMap = new Map<number, DistributorServiceItem>();

  for (const svc of candidates) {
    if (MEMBERSHIP_EXCLUSION_REGEX.test(svc.name)) continue;
    const denom = parseServiceDenom(svc.name);
    if (!Number.isFinite(denom) || denom <= 0) continue;

    const existing = denomMap.get(denom);
    if (
      !existing ||
      (svc.price ?? Number.MAX_SAFE_INTEGER) <
        (existing.price ?? Number.MAX_SAFE_INTEGER)
    ) {
      denomMap.set(denom, svc);
    }
  }

  const allDenoms = Array.from(denomMap.keys()).sort((a, b) => b - a);
  if (allDenoms.length === 0) return [];

  const maxSteps = Math.max(1, Math.min(12, options.maxSteps ?? 8));
  const underDenoms = allDenoms.filter((d) => d <= targetQty);

  // Single exact hit
  if (denomMap.has(targetQty)) {
    const s = denomMap.get(targetQty)!;
    return [{ sku: s.sku, name: s.name, quantity: targetQty }];
  }

  // Exact DP over sums <= targetQty when targetQty is reasonably bounded
  if (underDenoms.length > 0 && targetQty <= 25000) {
    interface DpEntry {
      steps: number;
      cost: number;
      prevSum: number;
      denomUsed: number;
    }
    const dp: Array<DpEntry | null> = new Array(targetQty + 1).fill(null);
    dp[0] = { steps: 0, cost: 0, prevSum: -1, denomUsed: 0 };

    for (let sum = 0; sum < targetQty; sum += 1) {
      const cur = dp[sum];
      if (!cur || cur.steps >= maxSteps) continue;
      for (const d of underDenoms) {
        const nextSum = sum + d;
        if (nextSum > targetQty) continue;
        const svc = denomMap.get(d)!;
        const nextSteps = cur.steps + 1;
        const nextCost = cur.cost + (svc.price ?? 0);
        const existing = dp[nextSum];
        if (
          !existing ||
          nextSteps < existing.steps ||
          (nextSteps === existing.steps && nextCost < existing.cost)
        ) {
          dp[nextSum] = {
            steps: nextSteps,
            cost: nextCost,
            prevSum: sum,
            denomUsed: d,
          };
        }
      }
    }

    if (dp[targetQty]) {
      const picked: number[] = [];
      let cursor = targetQty;
      while (cursor > 0 && dp[cursor]) {
        const entry = dp[cursor]!;
        picked.push(entry.denomUsed);
        cursor = entry.prevSum;
      }
      picked.sort((a, b) => b - a);
      return picked.map((d) => {
        const svc = denomMap.get(d)!;
        return { sku: svc.sku, name: svc.name, quantity: d };
      });
    }

    // Minimum-cover fallback: build exact remainder with smallest denomination >= targetQty (never under-deliver!)
    if (options.allowMinimumCover) {
      const overDenoms = allDenoms.filter((d) => d >= targetQty).sort((a, b) => a - b);
      let bestOverSum = overDenoms[0] ?? Number.MAX_SAFE_INTEGER;
      let bestOverSteps: number[] = overDenoms[0] ? [overDenoms[0]] : [];

      const smallest = underDenoms[underDenoms.length - 1];
      for (let base = targetQty - 1; base >= Math.max(0, targetQty - smallest); base -= 1) {
        const entry = dp[base];
        if (!entry || entry.steps >= maxSteps) continue;
        const needed = targetQty - base;
        const coverDenom =
          allDenoms.filter((d) => d >= needed).sort((a, b) => a - b)[0] ?? smallest;
        const candidateSum = base + coverDenom;
        if (candidateSum >= targetQty && candidateSum < bestOverSum) {
          const steps: number[] = [coverDenom];
          let cursor = base;
          while (cursor > 0 && dp[cursor]) {
            steps.push(dp[cursor]!.denomUsed);
            cursor = dp[cursor]!.prevSum;
          }
          if (steps.length <= maxSteps) {
            bestOverSum = candidateSum;
            bestOverSteps = steps.sort((a, b) => b - a);
          }
        }
      }

      if (bestOverSteps.length > 0) {
        return bestOverSteps.map((d) => {
          const svc = denomMap.get(d)!;
          return { sku: svc.sku, name: svc.name, quantity: d };
        });
      }
    }
    return [];
  }

  // Greedy decomposition for huge quantities (> 25000) capped at maxSteps
  if (underDenoms.length > 0) {
    let remaining = targetQty;
    const greedy: number[] = [];
    for (let s = 0; s < maxSteps && remaining > 0; s += 1) {
      const pick = underDenoms.find((d) => d <= remaining);
      if (!pick) break;
      greedy.push(pick);
      remaining -= pick;
    }
    if (remaining === 0 && greedy.length > 0) {
      return greedy.map((d) => {
        const svc = denomMap.get(d)!;
        return { sku: svc.sku, name: svc.name, quantity: d };
      });
    }
    if (options.allowMinimumCover && greedy.length < maxSteps && remaining > 0) {
      const coverDenom =
        allDenoms.filter((d) => d >= remaining).sort((a, b) => a - b)[0] ??
        underDenoms[underDenoms.length - 1];
      const covered = [...greedy, coverDenom].sort((a, b) => b - a);
      return covered.map((d) => {
        const svc = denomMap.get(d)!;
        return { sku: svc.sku, name: svc.name, quantity: d };
      });
    }
  } else if (options.allowMinimumCover) {
    const smallestOver = allDenoms.filter((d) => d >= targetQty).sort((a, b) => a - b)[0];
    if (smallestOver) {
      const svc = denomMap.get(smallestOver)!;
      return [{ sku: svc.sku, name: svc.name, quantity: smallestOver }];
    }
  }

  return [];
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

