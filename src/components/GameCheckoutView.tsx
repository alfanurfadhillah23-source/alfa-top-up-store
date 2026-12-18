import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
  Loader2,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  X,
} from 'lucide-react';
import type {
  CatalogGame,
  CatalogItem,
  OrderRecord,
  PaymentMethodCode,
  StoreSettings,
} from '../types/store';
import {
  createTopUpOrder,
  type PlayerIdVerificationResult,
  type ProviderStatusInfo,
  verifyPlayerIdOnServer,
  verifyPromoCodeOnServer,
} from '../services/storeService';
import { getGameAccountRule, validateGameAccountId } from '../utils/gameAccounts';
import { validateCheckoutForm } from '../utils/orders';
import {
  buildCustomCatalogItem,
  calculateCustomNominalQuote,
  calculateOrderTotals,
  formatRupiah,
  getPaymentMethodDefinition,
  PAYMENT_METHODS,
} from '../utils/pricing';
import { calculatePromoOrderTotals } from '../utils/promo';
import { GameArtwork } from './GameArtwork';

interface GameCheckoutViewProps {
  game: CatalogGame;
  items: CatalogItem[];
  settings: StoreSettings;
  providerStatus?: ProviderStatusInfo | null;
  onBack: () => void;
  onOrderCreated: (order: OrderRecord) => void;
}

const CUSTOM_QUICK_AMOUNTS_BY_GAME: Record<string, number[]> = {
  valorant: [125, 475, 1000, 2050],
  'pubg-mobile': [60, 325, 660, 1800],
  'steam-wallet': [45, 90, 120, 250],
  'arknights-endfield': [30, 60, 98, 198],
  efootball: [130, 260, 580, 1040],
  roblox: [80, 400, 800, 1700],
  'genshin-impact': [60, 300, 980, 1980],
  'honkai-star-rail': [60, 300, 980, 1980],
  'zenless-zone-zero': [60, 300, 980, 1980],
  'wuthering-waves': [60, 300, 980, 1980],
};

export function GameCheckoutView({
  game,
  items,
  settings,
  providerStatus,
  onBack,
  onOrderCreated,
}: GameCheckoutViewProps) {
  const gameItems = useMemo(() => {
    return items
      .filter((i) => i.gameId === game.id && i.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [items, game.id]);

  const availableMethods = useMemo(() => {
    return PAYMENT_METHODS.filter((m) => settings.enabledMethods.includes(m.code));
  }, [settings.enabledMethods]);

  const accountRule = useMemo(() => getGameAccountRule(game), [game]);
  const isCustomEnabled = game.customEnabled !== false;
  const customUnitName = (game.customUnitName || 'Unit').trim();
  const customQuickAmounts = CUSTOM_QUICK_AMOUNTS_BY_GAME[game.id] ?? [50, 100, 250, 500, 1000];
  const defaultCustomQty = customQuickAmounts[1] ?? customQuickAmounts[0] ?? 100;

  const [playerId, setPlayerId] = useState('');
  const [serverZone, setServerZone] = useState(
    accountRule.zoneMode === 'select' && accountRule.zoneOptions?.[0]
      ? accountRule.zoneOptions[0]
      : ''
  );
  const [playerNickname, setPlayerNickname] = useState('');
  const [idCheckState, setIdCheckState] = useState<PlayerIdVerificationResult | null>(null);
  const [isCheckingId, setIsCheckingId] = useState(false);
  const [showIdGuide, setShowIdGuide] = useState(false);

  const [whatsapp, setWhatsapp] = useState('');
  const [nominalMode, setNominalMode] = useState<'preset' | 'custom'>(
    gameItems.length > 0 ? 'preset' : 'custom'
  );
  const [presetCategoryFilter, setPresetCategoryFilter] = useState<string>('Semua');
  const [customQtyInput, setCustomQtyInput] = useState(String(defaultCustomQty));
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    gameItems[0]?.id ?? null
  );
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodCode>(
    availableMethods[0]?.code ?? 'DANA'
  );
  const [promoInput, setPromoInput] = useState('');
  const [isPromoVerified, setIsPromoVerified] = useState(false);
  const [isCheckingPromo, setIsCheckingPromo] = useState(false);
  const verifiedPromoSecretRef = useRef('');
  const [promoFeedback, setPromoFeedback] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedCustomQty = useMemo(() => {
    const trimmed = customQtyInput.trim();
    if (!trimmed || !/^\d+$/.test(trimmed)) return NaN;
    return Number(trimmed);
  }, [customQtyInput]);

  const customQuote = useMemo(
    () => calculateCustomNominalQuote(game, parsedCustomQty),
    [game, parsedCustomQty]
  );

  const presetCategories = useMemo(() => {
    const cats = Array.from(new Set(gameItems.map((i) => i.category)));
    return cats.length > 1 ? ['Semua', ...cats] : [];
  }, [gameItems]);

  const visiblePresetItems = useMemo(() => {
    if (presetCategoryFilter === 'Semua' || presetCategories.length === 0) {
      return gameItems;
    }
    return gameItems.filter((i) => i.category === presetCategoryFilter);
  }, [gameItems, presetCategoryFilter, presetCategories.length]);

  const selectedItem = useMemo(() => {
    if (nominalMode === 'custom' && isCustomEnabled) {
      return buildCustomCatalogItem(game, parsedCustomQty);
    }
    return gameItems.find((i) => i.id === selectedItemId) ?? gameItems[0] ?? null;
  }, [nominalMode, isCustomEnabled, game, parsedCustomQty, gameItems, selectedItemId]);

  const totals = useMemo(() => {
    if (!selectedItem) {
      return {
        itemPrice: 0,
        adminFee: 0,
        discountAmount: 0,
        totalAmount: 0,
        isFreePromo: false,
        promoCode: '',
      };
    }
    return calculatePromoOrderTotals(
      selectedItem.sellingPrice,
      selectedMethod,
      isPromoVerified
    );
  }, [selectedItem, selectedMethod, isPromoVerified]);

  const handleApplyPromo = async () => {
    const trimmed = promoInput.trim();
    if (!trimmed) {
      setIsPromoVerified(false);
      verifiedPromoSecretRef.current = '';
      setPromoFeedback({
        valid: false,
        message: 'Masukkan kode promo terlebih dahulu.',
      });
      return;
    }

    setIsCheckingPromo(true);
    try {
      const res = await verifyPromoCodeOnServer(trimmed);
      if (res.valid) {
        verifiedPromoSecretRef.current = trimmed;
        setIsPromoVerified(true);
        setPromoInput('');
        setPromoFeedback({ valid: true, message: res.message });
      } else {
        verifiedPromoSecretRef.current = '';
        setIsPromoVerified(false);
        setPromoFeedback({ valid: false, message: res.message });
      }
    } finally {
      setIsCheckingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    verifiedPromoSecretRef.current = '';
    setIsPromoVerified(false);
    setPromoInput('');
    setPromoFeedback(null);
  };

  const methodDef = getPaymentMethodDefinition(selectedMethod);

  const handlePlayerIdChange = (nextVal: string) => {
    setPlayerId(nextVal);
    setIdCheckState(null);
    if (fieldErrors.playerId) {
      setFieldErrors((prev) => ({ ...prev, playerId: '' }));
    }
  };

  const handleServerZoneChange = (nextZone: string) => {
    setServerZone(nextZone);
    setIdCheckState(null);
    if (fieldErrors.serverZone) {
      setFieldErrors((prev) => ({ ...prev, serverZone: '' }));
    }
  };

  const handleVerifyPlayerId = async (
    overridePlayerId?: string,
    overrideServerZone?: string
  ): Promise<PlayerIdVerificationResult | null> => {
    const pid = overridePlayerId ?? playerId;
    const sz = overrideServerZone ?? serverZone;
    setSubmitError(null);
    setIsCheckingId(true);
    try {
      const result = await verifyPlayerIdOnServer({
        gameId: game.id,
        playerId: pid,
        serverZone: sz,
      });
      setIdCheckState(result);
      if (result.verified) {
        setFieldErrors((prev) => ({ ...prev, playerId: '', serverZone: '' }));
        if (result.nicknameConfirmedByServer && result.nickname) {
          setPlayerNickname(result.nickname);
        }
      }
      return result;
    } catch {
      const fallbackErr: PlayerIdVerificationResult = {
        verified: false,
        error: 'Gagal menghubungi server verifikasi ID game. Coba ulangi beberapa detik lagi.',
      };
      setIdCheckState(fallbackErr);
      return fallbackErr;
    } finally {
      setIsCheckingId(false);
    }
  };

  const handleAutoCheckOnBlur = (
    overridePlayerId?: string,
    overrideServerZone?: string
  ) => {
    const pid = overridePlayerId ?? playerId;
    const sz = overrideServerZone ?? serverZone;
    const check = validateGameAccountId(game, pid, sz);
    if (
      check.valid &&
      !isCheckingId &&
      (!idCheckState?.verified || idCheckState.targetAccountKey !== check.targetAccountKey)
    ) {
      void handleVerifyPlayerId(check.playerId, check.serverZone);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const check = validateCheckoutForm({
      game,
      playerId,
      serverZone,
      zoneRequired: game.zoneRequired,
      whatsapp,
      itemId: selectedItem?.id ?? null,
      customError:
        nominalMode === 'custom' && isCustomEnabled && !customQuote.valid
          ? customQuote.error
          : undefined,
    });

    setFieldErrors(check.errors);
    if (!check.valid || !selectedItem) {
      return;
    }

    setIsSubmitting(true);
    try {
      let verification = idCheckState;
      if (!verification || !verification.verified) {
        verification = await verifyPlayerIdOnServer({
          gameId: game.id,
          playerId,
          serverZone,
        });
        setIdCheckState(verification);
        if (!verification.verified) {
          setSubmitError(
            verification.error || 'ID akun game gagal diverifikasi. Periksa kembali ID Anda.'
          );
          setIsSubmitting(false);
          return;
        }
        if (verification.nicknameConfirmedByServer && verification.nickname) {
          setPlayerNickname(verification.nickname);
        }
      }

      const resolvedNick =
        (verification?.nicknameConfirmedByServer && verification.nickname
          ? verification.nickname
          : playerNickname.trim()) || `ID Terverifikasi (${playerId.trim().slice(-4)})`;

      const order = await createTopUpOrder({
        game,
        item: selectedItem,
        playerId: verification?.playerId || playerId,
        serverZone: verification?.serverZone ?? serverZone,
        playerNickname: resolvedNick,
        targetAccountKey: verification?.targetAccountKey || check.targetAccountKey,
        idVerificationSource: verification?.verificationSource || 'format_checked',
        whatsapp,
        paymentMethod: selectedMethod,
        promoCode: isPromoVerified ? verifiedPromoSecretRef.current : undefined,
        settings,
      });
      verifiedPromoSecretRef.current = '';
      onOrderCreated(order);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message.trim() : '';
      setSubmitError(
        rawMsg && !rawMsg.includes('Firebase') && !rawMsg.startsWith('{')
          ? rawMsg
          : 'Gagal membuat pesanan. Pastikan koneksi internet aktif dan coba lagi.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-24 lg:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-sky-700 mb-6 cursor-pointer transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Kembali ke Katalog Game
      </button>

      {/* Game Header Summary */}
      <div className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 mb-8 flex flex-col sm:flex-row items-start sm:items-center gap-5 shadow-xs alfa-fade-up">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] alfa-brand-rail" />
        <div className="w-28 sm:w-36 rounded-xl overflow-hidden shrink-0 border border-slate-200">
          <GameArtwork game={game} className="w-full aspect-[4/3]" />
        </div>
        <div>
          <p className="text-xs text-slate-500">
            {game.publisher} · {game.category} ·{' '}
            {providerStatus?.liveAutoFulfillment
              ? 'Masuk Otomatis 5–60 Detik'
              : 'Pengiriman Resmi Terverifikasi'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {game.name}
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
            {game.instructions}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Form Steps */}
          <div className="lg:col-span-7 space-y-6">
            {/* Step 1: Account Details & Per-Game ID Verification */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    1. Masukkan &amp; Cek ID Akun {game.name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {accountRule.supportsLiveLookupNote}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIdGuide((prev) => !prev)}
                  aria-expanded={showIdGuide}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Cara Lihat ID?
                </button>
              </div>

              {showIdGuide && (
                <div className="mb-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1 leading-relaxed">
                  <p className="font-semibold text-slate-900">
                    Panduan Mengisi ID {game.name}:
                  </p>
                  <p>{game.instructions}</p>
                  <p className="font-mono-tabular text-slate-600 pt-0.5">
                    Format: {game.idPlaceholder}
                    {accountRule.zoneMode !== 'none' && game.zonePlaceholder
                      ? ` · ${accountRule.zoneLabel || 'Zone'}: ${game.zonePlaceholder}`
                      : ''}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={accountRule.zoneMode !== 'none' ? '' : 'sm:col-span-2'}>
                  <label
                    htmlFor="player-id-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {accountRule.idLabel} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="player-id-input"
                    type="text"
                    value={playerId}
                    onChange={(e) => handlePlayerIdChange(e.target.value)}
                    onBlur={() => handleAutoCheckOnBlur()}
                    placeholder={game.idPlaceholder || 'Masukkan User ID'}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 font-mono-tabular"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">{accountRule.idRuleHint}</p>
                  {fieldErrors.playerId && (
                    <p className="text-xs text-rose-600 mt-1">{fieldErrors.playerId}</p>
                  )}
                </div>

                {accountRule.zoneMode !== 'none' && (
                  <div>
                    <label
                      htmlFor="server-zone-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {accountRule.zoneLabel || game.zoneLabel || 'Zone ID'}{' '}
                      <span className="text-rose-600">*</span>
                    </label>

                    {accountRule.zoneMode === 'select' && accountRule.zoneOptions ? (
                      <select
                        id="server-zone-input"
                        value={serverZone}
                        onChange={(e) => {
                          const next = e.target.value;
                          handleServerZoneChange(next);
                          handleAutoCheckOnBlur(playerId, next);
                        }}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                      >
                        {accountRule.zoneOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id="server-zone-input"
                        type="text"
                        inputMode="numeric"
                        value={serverZone}
                        onChange={(e) => handleServerZoneChange(e.target.value)}
                        onBlur={() => handleAutoCheckOnBlur()}
                        placeholder={game.zonePlaceholder || 'Zone / Server'}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 font-mono-tabular"
                      />
                    )}
                    {accountRule.zoneRuleHint && (
                      <p className="text-[11px] text-slate-500 mt-1">{accountRule.zoneRuleHint}</p>
                    )}
                    {fieldErrors.serverZone && (
                      <p className="text-xs text-rose-600 mt-1">{fieldErrors.serverZone}</p>
                    )}
                  </div>
                )}

                <div className="sm:col-span-2 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                  <div className="flex-1">
                    <label
                      htmlFor="nickname-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Nickname Dalam Game (Opsional / Otomatis bila tersedia)
                    </label>
                    <input
                      id="nickname-input"
                      type="text"
                      value={playerNickname}
                      onChange={(e) => setPlayerNickname(e.target.value)}
                      readOnly={Boolean(idCheckState?.verified && idCheckState.nicknameConfirmedByServer)}
                      placeholder="Contoh: AlfaGamer"
                      className={`w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 ${
                        idCheckState?.verified && idCheckState.nicknameConfirmedByServer
                          ? 'bg-emerald-50/70 border-emerald-300 font-semibold'
                          : ''
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleVerifyPlayerId()}
                    disabled={isCheckingId || !playerId.trim()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isCheckingId ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <SearchCheck className="w-4 h-4" />
                    )}
                    {isCheckingId ? 'Mengecek ID...' : 'Cek & Verifikasi ID'}
                  </button>
                </div>

                {idCheckState && (
                  <div className="sm:col-span-2">
                    {idCheckState.verified ? (
                      <div
                        role="status"
                        className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                          idCheckState.nicknameConfirmedByServer
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-sky-50 border-sky-200 text-sky-900'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            idCheckState.nicknameConfirmedByServer
                              ? 'text-emerald-600'
                              : 'text-sky-600'
                          }`}
                        />
                        <div>
                          <p className="font-semibold">{idCheckState.message}</p>
                          {idCheckState.targetAccountKey && (
                            <p className="font-mono-tabular mt-0.5 text-[11px] opacity-85">
                              Target Pengiriman: {idCheckState.targetAccountKey}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div
                        role="alert"
                        className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-start gap-2.5"
                      >
                        <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{idCheckState.error}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Step 2: Nominal Selection (Preset + Custom Input) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    2. Pilih Nominal Top-Up
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih paket tersedia atau ketik jumlah {customUnitName} sesuai keinginan Anda.
                  </p>
                </div>

                {isCustomEnabled && (
                  <div
                    role="tablist"
                    aria-label="Mode pilih nominal"
                    className="inline-flex items-center p-1 bg-slate-100 rounded-xl"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={nominalMode === 'preset'}
                      onClick={() => setNominalMode('preset')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        nominalMode === 'preset'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Paket Hemat ({gameItems.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={nominalMode === 'custom'}
                      onClick={() => setNominalMode('custom')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        nominalMode === 'custom'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Pilih Angka Bebas
                    </button>
                  </div>
                )}
              </div>

              {nominalMode === 'preset' ? (
                <>
                  {presetCategories.length > 1 && (
                    <div
                      role="tablist"
                      aria-label="Filter kategori nominal"
                      className="flex flex-wrap items-center gap-1.5 pb-2 mb-3"
                    >
                      {presetCategories.map((cat) => {
                        const active = presetCategoryFilter === cat;
                        const count =
                          cat === 'Semua'
                            ? gameItems.length
                            : gameItems.filter((i) => i.category === cat).length;
                        return (
                          <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setPresetCategoryFilter(cat)}
                            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[#0B1120] border-[#0B1120] text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-sky-300 hover:text-slate-900'
                            }`}
                          >
                            {cat} ({count})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {gameItems.length === 0 ? (
                    <p className="text-sm text-slate-600 py-4">
                      Belum ada paket nominal aktif. Silakan gunakan tab Pilih Angka Bebas.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {visiblePresetItems.map((item) => {
                        const isSelected = selectedItem?.id === item.id;
                        const hasDiscount = item.originalPrice > item.sellingPrice;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedItemId(item.id)}
                            aria-pressed={isSelected}
                            className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                              isSelected
                                ? 'border-sky-600 bg-sky-50/70 ring-1 ring-sky-600'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div>
                              <p className="text-xs text-slate-500">{item.category}</p>
                              <p className="text-sm font-semibold text-slate-900 mt-0.5">
                                {item.name}
                              </p>
                              <div className="mt-2 flex items-baseline gap-2">
                                <span className="font-mono-tabular text-sm font-bold text-slate-900">
                                  {formatRupiah(item.sellingPrice)}
                                </span>
                                {hasDiscount && (
                                  <span className="font-mono-tabular text-xs text-slate-400 line-through">
                                    {formatRupiah(item.originalPrice)}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isSelected && (
                              <CheckCircle2 className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {isCustomEnabled && (
                    <button
                      type="button"
                      onClick={() => setNominalMode('custom')}
                      className="mt-3 w-full text-left p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:border-sky-500 hover:bg-sky-50/40 transition-colors cursor-pointer flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Ingin Jumlah {customUnitName} Lainnya?
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Ketik angka {customUnitName} berapa pun tanpa batas — harga otomatis menyesuaikan.
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-white border border-sky-200 rounded-lg whitespace-nowrap shrink-0">
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Input Angka
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="custom-qty-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Masukkan Jumlah {customUnitName} yang Diinginkan <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="custom-qty-input"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        value={customQtyInput}
                        onChange={(e) => setCustomQtyInput(e.target.value)}
                        placeholder={`Contoh: ${defaultCustomQty}`}
                        className="w-full pl-4 pr-36 py-3 text-base font-bold border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 font-mono-tabular"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 pointer-events-none">
                        {customUnitName}
                      </span>
                    </div>
                  </div>

                  {customQuickAmounts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500 mr-1">Pilihan cepat:</span>
                      {customQuickAmounts.map((qty) => {
                        const active = parsedCustomQty === qty;
                        return (
                          <button
                            key={qty}
                            type="button"
                            onClick={() => setCustomQtyInput(String(qty))}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer font-mono-tabular whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-sky-400'
                            }`}
                          >
                            {qty.toLocaleString('id-ID')} {customUnitName}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-600">
                        Tarif per 1 {customUnitName}:{' '}
                        <span className="font-mono-tabular font-semibold text-slate-900">
                          {formatRupiah(customQuote.unitSellingPrice)}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Bebas ketik angka berapa pun — sistem menggabungkan paket SKU resmi agar langsung masuk ke ID {game.name}.
                      </p>
                    </div>
                    <div className="sm:text-right shrink-0 whitespace-nowrap">
                      <p className="text-xs text-slate-500">Total Harga Item</p>
                      <p className="font-mono-tabular text-lg font-bold text-sky-700">
                        {customQuote.valid ? formatRupiah(customQuote.sellingPrice) : '-'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {(fieldErrors.itemId || (nominalMode === 'custom' && !customQuote.valid && customQuote.error)) && (
                <p className="text-xs text-rose-600 mt-2">
                  {fieldErrors.itemId || customQuote.error}
                </p>
              )}
            </section>

            {/* Step 3: Payment Method & Free Promo Code */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  3. Kode Promo Gratis &amp; Metode Pembayaran
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Berlaku untuk semua game. Jika memiliki kode promo gratis, langsung masukkan di bawah tanpa perlu bayar.
                </p>
              </div>

              {/* Promo Voucher Input */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <label
                  htmlFor="promo-code-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <Ticket className="w-4 h-4 text-sky-600" />
                  Kode Promo / Voucher Gratis (Semua Game)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="promo-code-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Kode promo rahasia"
                    value={totals.isFreePromo ? '••••••••••••••••' : promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      if (promoFeedback && !promoFeedback.valid) {
                        setPromoFeedback(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleApplyPromo();
                      }
                    }}
                    disabled={totals.isFreePromo || isCheckingPromo}
                    placeholder="Masukkan kode promo rahasia (tersembunyi)"
                    className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 font-mono-tabular disabled:bg-emerald-50/60 disabled:border-emerald-300 disabled:text-emerald-900"
                  />
                  {totals.isFreePromo ? (
                    <button
                      type="button"
                      onClick={handleRemovePromo}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      Hapus Kode
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleApplyPromo()}
                      disabled={isCheckingPromo}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer shrink-0"
                    >
                      {isCheckingPromo ? 'Memeriksa...' : 'Pakai Kode'}
                    </button>
                  )}
                </div>

                {promoFeedback && (
                  <p
                    role={promoFeedback.valid ? 'status' : 'alert'}
                    className={`text-xs font-medium leading-relaxed ${
                      promoFeedback.valid ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {promoFeedback.message}
                  </p>
                )}
              </div>

              {totals.isFreePromo ? (
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/80 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 leading-relaxed">
                    <p className="font-semibold">
                      Gratis 100% · Tidak Perlu Transfer atau Scan QR
                    </p>
                    <p className="text-emerald-800 mt-0.5">
                      Kode promo tersembunyi telah terverifikasi, otomatis menanggung seluruh tagihan item ini menjadi <strong>Rp 0</strong> dan langsung memproses pesanan tanpa menunggu pembayaran.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {availableMethods.map((method) => {
                    const isSelected = selectedMethod === method.code;
                    const calc = selectedItem
                      ? calculateOrderTotals(selectedItem.sellingPrice, method.code)
                      : { totalAmount: 0, adminFee: method.flatFee };
                    return (
                      <button
                        key={method.code}
                        type="button"
                        onClick={() => setSelectedMethod(method.code)}
                        aria-pressed={isSelected}
                        className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-4 ${
                          isSelected
                            ? 'border-sky-600 bg-sky-50/70 ring-1 ring-sky-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {method.label}
                            </span>
                            <span className="text-xs text-slate-500">· {method.instantLabel}</span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">{method.subtitle}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-tabular text-sm font-bold text-slate-900">
                            {selectedItem ? formatRupiah(calc.totalAmount) : '-'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {method.flatFee === 0
                              ? 'Biaya admin Rp 0'
                              : `Admin ${formatRupiah(method.flatFee)}`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Step 4: WhatsApp Contact */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-1">
                4. Nomor WhatsApp Penerima Bukti
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Tanpa login. Nomor WhatsApp hanya digunakan untuk verifikasi resi jika ada kendala.
              </p>
              <label
                htmlFor="whatsapp-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Nomor WhatsApp Aktif <span className="text-rose-600">*</span>
              </label>
              <input
                id="whatsapp-input"
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 font-mono-tabular"
              />
              {fieldErrors.whatsapp && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.whatsapp}</p>
              )}
            </section>
          </div>

          {/* Right Contiguous Purchase Summary Module */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24">
            <div className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs">
              <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] alfa-brand-rail" />
              <div className="border-b border-slate-100 pb-4">
                <p className="text-xs text-sky-700 font-medium">Ringkasan Pesanan</p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {game.name}
                </h2>
              </div>

              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Item Dipilih</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {selectedItem ? selectedItem.name : '-'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">ID Tujuan</dt>
                  <dd className="font-mono-tabular font-medium text-slate-900 text-right">
                    {playerId.trim()
                      ? game.zoneRequired && serverZone.trim()
                        ? `${playerId.trim()} (${serverZone.trim()})`
                        : playerId.trim()
                      : 'Belum diisi'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Metode Pembayaran</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {totals.isFreePromo
                      ? 'Gratis · Kode Promo Rahasia'
                      : methodDef.label}
                  </dd>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Harga Item</dt>
                  <dd className="font-mono-tabular text-slate-900">
                    {formatRupiah(totals.itemPrice)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Biaya Admin</dt>
                  <dd className="font-mono-tabular text-slate-900">
                    {totals.adminFee === 0 ? 'Gratis (Rp 0)' : formatRupiah(totals.adminFee)}
                  </dd>
                </div>
                {totals.isFreePromo && (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-emerald-700 font-medium">
                      Diskon Kode Promo
                    </dt>
                    <dd className="font-mono-tabular font-semibold text-emerald-700">
                      -{formatRupiah(totals.discountAmount)}
                    </dd>
                  </div>
                )}
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-4">
                  <dt className="text-base font-bold text-slate-900">Total Pembayaran</dt>
                  <dd
                    className={`font-mono-tabular text-xl font-bold ${
                      totals.isFreePromo ? 'text-emerald-700' : 'text-sky-700'
                    }`}
                  >
                    {totals.isFreePromo ? 'Rp 0 (GRATIS)' : formatRupiah(totals.totalAmount)}
                  </dd>
                </div>
              </dl>

              {submitError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700"
                >
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !selectedItem}
                className={`w-full py-3.5 px-5 text-sm font-semibold rounded-xl hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 cursor-pointer ${
                  totals.isFreePromo
                    ? 'text-white bg-emerald-600 hover:bg-emerald-700 hover:shadow-[0_10px_24px_-8px_rgba(5,150,105,0.45)]'
                    : 'text-slate-950 bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 hover:shadow-[0_10px_24px_-8px_rgba(14,165,233,0.45)]'
                }`}
              >
                {isSubmitting
                  ? totals.isFreePromo
                    ? 'Memproses Top-Up Gratis...'
                    : 'Membuat Tagihan...'
                  : totals.isFreePromo
                    ? 'Top-Up Gratis Sekarang (Tanpa Bayar)'
                    : 'Buat Pesanan & Bayar Sekarang'}
              </button>

              <div className="flex items-start gap-2.5 text-xs text-slate-500 pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  {providerStatus?.liveAutoFulfillment
                    ? 'Setelah konfirmasi bayar, pesanan langsung diteruskan otomatis ke ID game dalam 5–60 detik dan SN tampil di menu Cek Transaksi.'
                    : 'Tagihan otomatis aktif selama 24 jam. Pesanan otomatis diteruskan ke ID game segera setelah H2H API aktif atau melalui panel Admin.'}
                </span>
              </div>
            </div>
          </aside>
        </div>

        {/* Mobile Sticky Buy Bar (under 15% mobile sticky cap combined with header) */}
        <div
          data-testid="mobile-sticky-buybar"
          className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-2 flex items-center justify-between gap-3 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.2)]"
        >
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 truncate">
              {selectedItem ? selectedItem.name : 'Pilih Nominal'}
            </p>
            <p
              className={`font-mono-tabular text-sm font-bold ${
                totals.isFreePromo ? 'text-emerald-700' : 'text-slate-900'
              }`}
            >
              {totals.isFreePromo ? 'Rp 0 (GRATIS)' : formatRupiah(totals.totalAmount)}
            </p>
          </div>
          <button
            type="submit"
            disabled={isSubmitting || !selectedItem}
            className={`px-4 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
              totals.isFreePromo
                ? 'text-white bg-emerald-600 hover:bg-emerald-700'
                : 'text-slate-950 bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300'
            }`}
          >
            {isSubmitting
              ? 'Memproses...'
              : totals.isFreePromo
                ? 'Top-Up Gratis'
                : 'Bayar Sekarang'}
          </button>
        </div>
      </form>
    </main>
  );
}
