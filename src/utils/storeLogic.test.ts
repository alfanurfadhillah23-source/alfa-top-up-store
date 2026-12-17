import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRupiah,
  calculatePaymentFee,
  calculateOrderTotals,
  calculateProfitMargin,
  validateAdminPriceUpdate,
  calculateCustomNominalQuote,
  buildCustomCatalogItem,
  validateCustomRateUpdate,
} from './pricing';
import {
  buildQrisPayload,
  computeCrc16Ccitt,
  convertStaticQrisToDynamic,
  validateOfficialQrisString,
} from './qris';
import {
  generateInvoiceCode,
  maskWhatsapp,
  validateCheckoutForm,
  getNextAutoStatus,
  summarizeOrders,
} from './orders';
import { DEFAULT_GAMES, DEFAULT_ITEMS } from '../data/defaultCatalog';
import type { OrderRecord } from '../types/store';

test('pricing helpers format IDR and compute fees accurately', () => {
  assert.equal(formatRupiah(22500), 'Rp 22.500');
  assert.equal(calculatePaymentFee(22500, 'DANA'), 0);
  assert.equal(calculatePaymentFee(22500, 'GOPAY'), 0);

  const totals = calculateOrderTotals(22500, 'DANA');
  assert.equal(totals.totalAmount, 22500);

  const margin = calculateProfitMargin(22500, 19500);
  assert.equal(margin.profit, 3000);
  assert.equal(margin.marginPercent, 13.3);

  assert.equal(validateAdminPriceUpdate(50, 1000).valid, false);
  assert.equal(validateAdminPriceUpdate(21000, 19500).valid, true);
});

test('custom nominal calculator accepts any positive integer quantity without upper cap', () => {
  const freeFire = DEFAULT_GAMES.find((g) => g.id === 'free-fire')!;
  const singleQuote = calculateCustomNominalQuote(freeFire, 1);
  assert.equal(singleQuote.valid, true);
  assert.equal(singleQuote.sellingPrice, 145);

  const quote = calculateCustomNominalQuote(freeFire, 250);
  assert.equal(quote.valid, true);
  assert.equal(quote.unitName, 'Diamonds');
  assert.equal(quote.sellingPrice, 250 * 145);
  assert.equal(quote.costPrice, 250 * 125);

  const hugeQuote = calculateCustomNominalQuote(freeFire, 1_000_000);
  assert.equal(hugeQuote.valid, true);
  assert.equal(hugeQuote.sellingPrice, 145_000_000);

  const built = buildCustomCatalogItem(freeFire, 250);
  assert.ok(built);
  assert.equal(built.id, 'custom-free-fire-250');
  assert.equal(built.sellingPrice, 36250);
  assert.match(built.name, /250 Diamonds/);

  const invalidZero = calculateCustomNominalQuote(freeFire, 0);
  assert.equal(invalidZero.valid, false);
  assert.ok(invalidZero.error);

  const roblox = DEFAULT_GAMES.find((g) => g.id === 'roblox')!;
  const rbxQuote = calculateCustomNominalQuote(roblox, 500);
  assert.equal(rbxQuote.valid, true);
  assert.equal(rbxQuote.unitName, 'Robux');
  assert.equal(rbxQuote.sellingPrice, 500 * 185);

  assert.equal(validateCustomRateUpdate(150, 120).valid, true);
  assert.equal(validateCustomRateUpdate(0, 100).valid, false);
});

test('QRIS payload generator embeds exact amount, merchant, and valid CRC16 checksum', () => {
  const payload = buildQrisPayload({
    merchantName: 'ALFA TOPUP STORE',
    merchantCity: 'JAKARTA',
    merchantAccount: '0895385979529',
    nmid: 'ID10200385979529',
    amount: 22500,
    invoiceCode: 'ALFA-20261213-1234',
  });

  assert.ok(payload.includes('540522500'), 'Amount tag 54 must encode 22500');
  assert.ok(payload.includes('ALFA TOPUP STORE'), 'Merchant name must be included');
  const bodyWithoutCrc = payload.slice(0, -4);
  const embeddedCrc = payload.slice(-4);
  assert.equal(embeddedCrc, computeCrc16Ccitt(bodyWithoutCrc));

  // Verify real static-to-dynamic merchant QRIS conversion preserves authentic merchant tag
  const sampleStaticBody =
    '00020101021126520014ID.CO.QRIS.WWW01189360091500001234560208123456785204581653033605802ID5916ALFA TOPUP STORE6007JAKARTA6304';
  const sampleStaticQris = `${sampleStaticBody}${computeCrc16Ccitt(sampleStaticBody)}`;
  assert.equal(validateOfficialQrisString(sampleStaticQris).valid, true);
  assert.equal(validateOfficialQrisString('invalid-qris').valid, false);
  assert.equal(convertStaticQrisToDynamic('', 50000), '');

  const dynamicQris = convertStaticQrisToDynamic(sampleStaticQris, 50000);
  assert.equal(validateOfficialQrisString(dynamicQris).valid, true);
  assert.ok(dynamicQris.includes('010212'), 'Dynamic QRIS must set point-of-initiation tag 01=12');
  assert.ok(dynamicQris.includes('540550000'), 'Dynamic QRIS must lock exact amount 50000');
  assert.ok(dynamicQris.includes('936009150000123456'), 'Dynamic QRIS must preserve merchant ID');

  // Verify owner's genuine GoPay Merchant QRIS (ALFA NUR FADHILLAH · NMID ID1026664730995)
  const realMerchantQris =
    '00020101021126610014COM.GO-JEK.WWW01189360091439751787530210G9751787530303UMI51440014ID.CO.QRIS.WWW0215ID10266647309950303UMI5204573253033605802ID5918ALFA NUR FADHILLAH6005KUKAR61057557262070703A016304C363';
  assert.equal(validateOfficialQrisString(realMerchantQris).valid, true);
  const realDynamic = convertStaticQrisToDynamic(realMerchantQris, 76000);
  assert.equal(validateOfficialQrisString(realDynamic).valid, true);
  assert.ok(realDynamic.includes('540576000'));
  assert.ok(realDynamic.includes('ID1026664730995'));
  assert.ok(realDynamic.includes('ALFA NUR FADHILLAH'));
});

test('order validation, invoice formatting, status progression, and summary work cleanly', () => {
  const invoice = generateInvoiceCode(new Date('2026-12-13T10:00:00Z'));
  assert.match(invoice, /^ALFA-20261213-[A-Z0-9]+$/);

  assert.equal(maskWhatsapp('0895385979529'), '0895••••9529');

  const invalidForm = validateCheckoutForm({
    playerId: '1',
    serverZone: '',
    zoneRequired: true,
    whatsapp: '123',
    itemId: null,
  });
  assert.equal(invalidForm.valid, false);
  assert.ok(invalidForm.errors.playerId);
  assert.ok(invalidForm.errors.serverZone);
  assert.ok(invalidForm.errors.whatsapp);
  assert.ok(invalidForm.errors.itemId);

  const validForm = validateCheckoutForm({
    playerId: '123456789',
    serverZone: '2024',
    zoneRequired: true,
    whatsapp: '0895385979529',
    itemId: 'mlbb-86',
  });
  assert.equal(validForm.valid, true);

  assert.equal(getNextAutoStatus('pending'), 'paid');
  assert.equal(getNextAutoStatus('paid'), null);
  assert.equal(getNextAutoStatus('processing'), null);
  assert.equal(getNextAutoStatus('success'), null);

  const sampleOrders: OrderRecord[] = [
    {
      invoiceCode: 'ALFA-1',
      gameId: 'mlbb',
      gameName: 'Mobile Legends',
      itemId: 'mlbb-86',
      itemName: '86 Diamonds',
      playerId: '123456',
      serverZone: '2024',
      playerNickname: 'Player1',
      paymentMethod: 'QRIS',
      itemPrice: 22500,
      costPrice: 19500,
      adminFee: 0,
      totalAmount: 22500,
      status: 'success',
      contactMasked: '0895••••9529',
      paymentReference: 'REF-1',
      qrisPayload: '000201',
      deliveryLog: ['Sukses'],
      createdAtMs: 1000,
      updatedAtMs: 2000,
    },
    {
      invoiceCode: 'ALFA-2',
      gameId: 'ff',
      gameName: 'Free Fire',
      itemId: 'ff-140',
      itemName: '140 Diamonds',
      playerId: '987654',
      serverZone: '',
      playerNickname: 'Player2',
      paymentMethod: 'DANA',
      itemPrice: 20000,
      costPrice: 17500,
      adminFee: 0,
      totalAmount: 20000,
      status: 'pending',
      contactMasked: '0812••••1111',
      paymentReference: 'REF-2',
      qrisPayload: '',
      deliveryLog: ['Menunggu pembayaran'],
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
  ];

  const metrics = summarizeOrders(sampleOrders);
  assert.equal(metrics.totalOrders, 2);
  assert.equal(metrics.successOrders, 1);
  assert.equal(metrics.pendingOrders, 1);
  assert.equal(metrics.grossRevenue, 22500);
  assert.equal(metrics.estimatedProfit, 3000);
});

test('all 2026 catalog games support preset packages and valid custom nominal quotes', () => {
  assert.equal(DEFAULT_GAMES.length, 20);
  for (const game of DEFAULT_GAMES) {
    assert.equal(game.isActive, true, `${game.id} should be active`);
    assert.equal(game.customEnabled, true, `${game.id} should support custom amount`);
    const items = DEFAULT_ITEMS.filter((i) => i.gameId === game.id && i.isActive);
    assert.ok(items.length >= 2, `${game.id} must have at least 2 preset packages`);
    const q = calculateCustomNominalQuote(game, 100);
    assert.equal(q.valid, true, `${game.id} custom quote for 100 must be valid`);
    assert.ok(q.sellingPrice >= 100, `${game.id} custom price must satisfy >= Rp 100 rule`);
  }
});

import { getGameAccountRule, validateGameAccountId } from './gameAccounts';
import {
  FREE_PROMO_TAG,
  calculatePromoOrderTotals,
  findMatchingProviderSku,
  matchCatalogItemsToDistributor,
  planDistributorFulfillment,
} from './promo';

test('per-game ID validation enforces authentic game account formats and target keys', () => {
  const mlbb = DEFAULT_GAMES.find((g) => g.id === 'mlbb')!;
  assert.equal(validateGameAccountId(mlbb, 'abc123', '2024').valid, false);
  assert.equal(validateGameAccountId(mlbb, '123456789', 'ab').valid, false);
  const mlbbOk = validateGameAccountId(mlbb, '123456789', '2024');
  assert.equal(mlbbOk.valid, true);
  assert.equal(mlbbOk.targetAccountKey, '1234567892024');

  const val = DEFAULT_GAMES.find((g) => g.id === 'valorant')!;
  assert.equal(validateGameAccountId(val, 'AlfaPro', '').valid, false);
  const valOk = validateGameAccountId(val, 'AlfaPro#ID1', '');
  assert.equal(valOk.valid, true);
  assert.equal(valOk.targetAccountKey, 'AlfaPro#ID1');

  const genshin = DEFAULT_GAMES.find((g) => g.id === 'genshin-impact')!;
  const giRule = getGameAccountRule(genshin);
  assert.equal(giRule.zoneMode, 'select');
  assert.equal(validateGameAccountId(genshin, '809123456', 'MarsServer').valid, false);
  const giOk = validateGameAccountId(genshin, '809123456', 'Asia');
  assert.equal(giOk.valid, true);
  assert.equal(giOk.targetAccountKey, '809123456|os_asia');

  const roblox = DEFAULT_GAMES.find((g) => g.id === 'roblox')!;
  assert.equal(validateGameAccountId(roblox, 'bad name!', '').valid, false);
  assert.equal(validateGameAccountId(roblox, 'Builderman', '').valid, true);
});

test('verified free promo waives 100% across all games, stores non-secret tag, and excludes free orders from profit', () => {
  const freeMlbb = calculatePromoOrderTotals(28000, 'DANA', true);
  assert.equal(freeMlbb.isFreePromo, true);
  assert.equal(freeMlbb.promoCode, FREE_PROMO_TAG);
  assert.equal(freeMlbb.discountAmount, 28000);
  assert.equal(freeMlbb.totalAmount, 0);

  const paidMlbb = calculatePromoOrderTotals(28000, 'DANA', false);
  assert.equal(paidMlbb.isFreePromo, false);
  assert.equal(paidMlbb.promoCode, '');
  assert.equal(paidMlbb.discountAmount, 0);
  assert.equal(paidMlbb.totalAmount, 28000);

  const freeSummary = summarizeOrders([
    {
      invoiceCode: 'ALFA-FREE-1',
      gameId: 'mlbb',
      gameName: 'Mobile Legends: Bang Bang',
      itemId: 'mlbb-wdp',
      itemName: 'Weekly Diamond Pass',
      playerId: '123456789',
      serverZone: '2024',
      playerNickname: 'TestML',
      paymentMethod: 'DANA',
      itemPrice: 28000,
      costPrice: 25000,
      adminFee: 0,
      discountAmount: 28000,
      promoCode: FREE_PROMO_TAG,
      totalAmount: 0,
      status: 'success',
      contactMasked: '0812••••7890',
      paymentReference: FREE_PROMO_TAG,
      qrisPayload: '',
      deliveryLog: ['Gratis'],
      createdAtMs: 1000,
      updatedAtMs: 2000,
    },
  ]);
  assert.equal(freeSummary.successOrders, 1);
  assert.equal(freeSummary.grossRevenue, 0);
  assert.equal(freeSummary.estimatedProfit, 0);
});

test('findMatchingProviderSku accurately resolves MLBB and other game SKUs without false positives', () => {
  const catalog = [
    { sku: 'ML-WDP-1', name: 'Mobile Legends Weekly Diamond Pass', brand: 'MOBILE LEGENDS', price: 24500 },
    { sku: 'ML-86-B', name: 'Mobile Legends 86 Diamonds', brand: 'MOBILE LEGENDS', price: 20000 },
    { sku: 'ML-86-A', name: 'Mobile Legends 86 Diamonds Promo', brand: 'MOBILE LEGENDS', price: 19300 },
    { sku: 'ML-186-X', name: 'Mobile Legends 186 Diamonds', brand: 'MOBILE LEGENDS', price: 42000 },
    { sku: 'FF-70', name: 'Free Fire 70 Diamond', brand: 'FREE FIRE', price: 8500 },
  ];

  assert.equal(
    findMatchingProviderSku(catalog, { gameId: 'mlbb', itemName: 'Weekly Diamond Pass' }),
    'ML-WDP-1'
  );
  assert.equal(
    findMatchingProviderSku(catalog, { gameId: 'mlbb', itemName: '86 Diamonds (78 + 8 Bonus)' }),
    'ML-86-A'
  );
  assert.equal(
    findMatchingProviderSku(catalog, { gameId: 'free-fire', itemName: '70 Diamonds' }),
    'FF-70'
  );
  // Must NOT match 186 when requesting 86, and must return '' for unmapped custom quantities
  assert.equal(
    findMatchingProviderSku(catalog, { gameId: 'free-fire', itemName: '777 Diamonds (Nominal Bebas)' }),
    ''
  );
});

test('matchCatalogItemsToDistributor maps SKUs cleanly across all 20 games and IDR K-notation', () => {
  const fullDistributorSample = [
    { sku: 'ML86', name: 'Mobile Legends 86 Diamonds', brand: 'MOBILE LEGENDS', price: 19200 },
    { sku: 'FF70', name: 'Free Fire 70 Diamond', brand: 'FREE FIRE', price: 8500 },
    { sku: 'PUBG60', name: 'PUBG Mobile 60 UC', brand: 'PUBG MOBILE', price: 13000 },
    { sku: 'VAL475', name: 'Valorant 475 Points', brand: 'VALORANT', price: 49000 },
    { sku: 'GIWELKIN', name: 'Genshin Impact Blessing of the Welkin Moon', brand: 'GENSHIN IMPACT', price: 58500 },
    { sku: 'AE-PASS', name: 'Arknights Protocol Supply Monthly Pass', brand: 'ARKNIGHTS ENDFIELD', price: 58500 },
    { sku: 'DF60', name: 'Delta Force 60 Coins', brand: 'DELTA FORCE', price: 12800 },
    { sku: 'FC100', name: 'FC Mobile 100 Points', brand: 'FC MOBILE', price: 13900 },
    { sku: 'HOK80', name: 'Honor of Kings 80 Tokens', brand: 'HONOR OF KINGS', price: 13400 },
    { sku: 'STM45K', name: 'Steam Wallet IDR 45K', brand: 'STEAM', price: 43900 },
  ];

  const subset = DEFAULT_ITEMS.filter((i) =>
    ['mlbb-86', 'ff-70', 'pubg-60', 'val-475', 'gi-welkin', 'ae-pass', 'df-60', 'fc-100', 'hok-80', 'steam-45'].includes(
      i.id
    )
  );
  const proposals = matchCatalogItemsToDistributor(subset, fullDistributorSample);
  assert.equal(proposals.length, 10);
  assert.equal(proposals.find((p) => p.itemId === 'steam-45')?.matchedSku, 'STM45K');
  assert.equal(proposals.find((p) => p.itemId === 'ae-pass')?.matchedSku, 'AE-PASS');
  assert.equal(proposals.find((p) => p.itemId === 'mlbb-86')?.matchedSku, 'ML86');
});

test('planDistributorFulfillment resolves custom nominals cleanly into bounded exact SKU plans', () => {
  const mlCatalog = [
    { sku: 'ML-WDP', name: 'Mobile Legends Weekly Diamond Pass 220', brand: 'MOBILE LEGENDS', price: 24500 },
    { sku: 'ML-14', name: 'Mobile Legends 14 Diamonds', brand: 'MOBILE LEGENDS', price: 3600 },
    { sku: 'ML-50', name: 'Mobile Legends 50 Diamonds', brand: 'MOBILE LEGENDS', price: 12000 },
    { sku: 'ML-86', name: 'Mobile Legends 86 Diamonds', brand: 'MOBILE LEGENDS', price: 19300 },
  ];

  // 100 Diamonds -> exact 2-step plan 50 + 50 (prefers 2 steps over 86+14 if same 2 steps & cheaper: 24000 vs 22900 -> 86+14!)
  const plan100 = planDistributorFulfillment(mlCatalog, {
    gameId: 'mlbb',
    itemId: 'custom-mlbb-100',
    itemName: '100 Diamonds (Nominal Bebas)',
  });
  assert.equal(plan100.length, 2);
  assert.deepEqual(
    plan100.map((s) => s.sku),
    ['ML-86', 'ML-14']
  );

  // Membership Pass must NOT be chosen for 220 custom currency quantity
  const plan220 = planDistributorFulfillment(mlCatalog, {
    gameId: 'mlbb',
    itemId: 'custom-mlbb-220',
    itemName: '220 Diamonds (Nominal Bebas)',
  });
  assert.equal(plan220.length, 0);

  // Exact single match works too
  const plan86 = planDistributorFulfillment(mlCatalog, {
    gameId: 'mlbb',
    itemId: 'custom-mlbb-86',
    itemName: '86 Diamonds (Nominal Bebas)',
  });
  assert.deepEqual(plan86.map((s) => s.sku), ['ML-86']);
});
