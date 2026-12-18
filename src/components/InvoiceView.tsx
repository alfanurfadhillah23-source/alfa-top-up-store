import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import type { CatalogItem, OrderRecord, StoreSettings } from '../types/store';
import {
  checkH2hStatusOnServer,
  confirmBuyerPayment,
  getOrderByInvoice,
  type ProviderStatusInfo,
  subscribeOrderByInvoice,
} from '../services/storeService';
import { getOrderStatusMeta } from '../utils/orders';
import { DEFAULT_STORE_SETTINGS } from '../data/defaultCatalog';
import { formatRupiah, getPaymentMethodDefinition } from '../utils/pricing';
import { convertStaticQrisToDynamic } from '../utils/qris';
import { STORE_LOGO_URL } from './Navbar';
import { QrisCard } from './QrisCard';

interface InvoiceViewProps {
  order: OrderRecord;
  items?: CatalogItem[];
  settings: StoreSettings;
  providerStatus?: ProviderStatusInfo | null;
  onOrderUpdated: (updated: OrderRecord) => void;
  onBackToStore: () => void;
}

export function InvoiceView({
  order,
  items = [],
  settings,
  providerStatus,
  onOrderUpdated,
  onBackToStore,
}: InvoiceViewProps) {
  const [currentOrder, setCurrentOrder] = useState<OrderRecord>(order);
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pollElapsedSec, setPollElapsedSec] = useState(0);
  const onOrderUpdatedRef = useRef(onOrderUpdated);
  onOrderUpdatedRef.current = onOrderUpdated;

  useEffect(() => {
    setCurrentOrder(order);
    setPollElapsedSec(0);
  }, [order.invoiceCode]);

  useEffect(() => {
    onOrderUpdatedRef.current(currentOrder);
  }, [currentOrder]);

  // Real-time single-document Firestore listener for instant status sync (< 1s when Admin or H2H updates)
  useEffect(() => {
    const unsubscribe = subscribeOrderByInvoice(currentOrder.invoiceCode, (liveOrder) => {
      setCurrentOrder((prev) => {
        const isH2hPrev =
          prev.fulfillmentProvider === 'digiflazz' || prev.fulfillmentProvider === 'vip_reseller';
        if (
          isH2hPrev &&
          (prev.status === 'success' || prev.status === 'processing' || prev.status === 'failed') &&
          (liveOrder.status === 'paid' ||
            (liveOrder.status === 'processing' && prev.status !== 'processing'))
        ) {
          return prev;
        }
        return liveOrder;
      });
    });
    return () => {
      unsubscribe();
    };
  }, [currentOrder.invoiceCode]);

  // Automatic 2-second live H2H status check while waiting up to 60s for Digiflazz / VIP Reseller completion
  const isLiveH2hPending =
    currentOrder.status === 'processing' &&
    (currentOrder.fulfillmentProvider === 'digiflazz' ||
      currentOrder.fulfillmentProvider === 'vip_reseller');
  const shouldPollH2h =
    isLiveH2hPending ||
    (currentOrder.status === 'paid' && Boolean(providerStatus?.liveAutoFulfillment));

  useEffect(() => {
    if (currentOrder.status !== 'paid' && currentOrder.status !== 'processing') return;
    let cancelled = false;
    let ticks = 0;

    const runCheck = async (incrementSec: boolean) => {
      if (cancelled) return;
      if (incrementSec) {
        ticks += 1;
        setPollElapsedSec((prev) => Math.min(60, prev + 2));
      }
      const h2h = await checkH2hStatusOnServer(currentOrder.invoiceCode);
      if (cancelled || !h2h.ok || !h2h.found || !h2h.orderStatus) return;

      setCurrentOrder((prev) => {
        const changed =
          h2h.orderStatus !== prev.status ||
          Boolean(h2h.sn && h2h.sn !== prev.deliveryProofSn);
        if (!changed) return prev;
        const nextLog =
          h2h.message && !prev.deliveryLog.includes(h2h.message)
            ? [...prev.deliveryLog, h2h.message].slice(-10)
            : prev.deliveryLog;
        return {
          ...prev,
          status: h2h.orderStatus!,
          deliveryProofSn: h2h.sn || prev.deliveryProofSn,
          fulfillmentProvider: h2h.provider || prev.fulfillmentProvider,
          deliveryLog: nextLog,
          updatedAtMs: Date.now(),
        };
      });
    };

    void runCheck(false);
    if (!shouldPollH2h) {
      return () => {
        cancelled = true;
      };
    }

    const timer = setInterval(() => {
      if (ticks >= 30) {
        clearInterval(timer);
        return;
      }
      void runCheck(true);
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [shouldPollH2h, currentOrder.invoiceCode, currentOrder.status]);

  const statusMeta = getOrderStatusMeta(currentOrder.status);
  const methodDef = getPaymentMethodDefinition(currentOrder.paymentMethod);

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRefresh = async () => {
    setErrorMsg(null);
    try {
      const fresh = await getOrderByInvoice(currentOrder.invoiceCode);
      if (fresh) {
        setCurrentOrder(fresh);
      }
    } catch {
      setErrorMsg('Gagal memperbarui status dari server.');
    }
  };

  const handleConfirmPaymentSubmitted = async () => {
    if (isConfirmingPayment || currentOrder.status !== 'pending') return;
    setErrorMsg(null);
    setIsConfirmingPayment(true);

    try {
      const matchedItem = items.find((i) => i.id === currentOrder.itemId);
      const next = await confirmBuyerPayment(
        currentOrder,
        matchedItem?.providerSku || ''
      );
      setCurrentOrder(next);
    } catch {
      setErrorMsg('Gagal mengirim konfirmasi pembayaran. Coba ulangi.');
    } finally {
      setIsConfirmingPayment(false);
    }
  };

  const [activeQrTab, setActiveQrTab] = useState<'dana_qr' | 'qris_dynamic'>(
    currentOrder.paymentMethod === 'DANA' ? 'dana_qr' : 'qris_dynamic'
  );

  useEffect(() => {
    setActiveQrTab(
      currentOrder.paymentMethod === 'DANA' ? 'dana_qr' : 'qris_dynamic'
    );
  }, [currentOrder.invoiceCode, currentOrder.paymentMethod]);

  const staticQrisBase =
    settings.qrisStaticPayload || DEFAULT_STORE_SETTINGS.qrisStaticPayload || '';
  const effectiveQrisPayload =
    currentOrder.qrisPayload ||
    (staticQrisBase
      ? convertStaticQrisToDynamic(staticQrisBase, currentOrder.totalAmount)
      : '');

  const stepIndex =
    currentOrder.status === 'pending'
      ? 1
      : currentOrder.status === 'paid'
        ? 2
        : currentOrder.status === 'processing'
          ? 3
          : currentOrder.status === 'success'
            ? 4
            : 0;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 lg:py-12 alfa-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-sky-700 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Toko
        </button>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-sky-300 hover:bg-slate-50 cursor-pointer transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Muat Ulang Status
        </button>
      </div>

      {/* Invoice Banner */}
      <div className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl p-6 mb-6 shadow-xs">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] alfa-brand-rail" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-3.5">
            <span className="w-12 h-12 rounded-xl overflow-hidden bg-[#0E1320] border border-sky-400/35 shrink-0 block">
              <img
                src={STORE_LOGO_URL}
                alt={`Logo ${settings.storeName}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-[50%_24%] scale-[1.55] translate-y-[4%]"
              />
            </span>
            <div>
              <p className="text-xs text-slate-500">
                {settings.storeName} · Kode Invoice Transaksi
              </p>
              <div className="flex items-center gap-2 mt-1">
                <h1 className="font-mono-tabular text-xl sm:text-2xl font-bold text-slate-900">
                  {currentOrder.invoiceCode}
                </h1>
                <button
                  type="button"
                  onClick={() => handleCopy('invoice', currentOrder.invoiceCode)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  aria-label="Salin kode invoice"
                >
                  {copiedField === 'invoice' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold ${statusMeta.toneClass}`}
          >
            {currentOrder.status === 'success' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : currentOrder.status === 'failed' ? (
              <XCircle className="w-4 h-4" />
            ) : currentOrder.status === 'processing' || currentOrder.status === 'paid' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Clock className="w-4 h-4" />
            )}
            <span>
              {currentOrder.promoCode && currentOrder.status === 'paid'
                ? 'Gratis · Kode Promo Aktif'
                : statusMeta.label}
            </span>
          </div>
        </div>

        <p className="text-sm text-slate-600 mt-4">
          {currentOrder.promoCode && currentOrder.status === 'paid'
            ? 'Kode promo gratis terverifikasi (Rp 0 · Tanpa Bayar). Pesanan langsung diteruskan untuk proses pengiriman ke ID game Anda tanpa menunggu pembayaran.'
            : statusMeta.description}
        </p>

        {/* 4-Step Real Order Progress Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
          {[
            { num: 1, title: 'Tagihan Dibuat' },
            { num: 2, title: currentOrder.promoCode ? 'Kode Gratis Aktif' : 'Konfirmasi Bayar' },
            { num: 3, title: 'Proses Resmi ke ID' },
            { num: 4, title: 'Masuk Akun + SN' },
          ].map((s) => {
            const reached = stepIndex >= s.num;
            return (
              <div
                key={s.num}
                className={`p-3 rounded-xl border text-xs ${
                  reached
                    ? 'border-sky-200 bg-sky-50/70 text-sky-900 font-semibold'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <span className="font-mono-tabular mr-1.5">0{s.num}.</span>
                {s.title}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Payment & Delivery Box (Left) */}
        <div className="lg:col-span-6 space-y-5">
          {currentOrder.status === 'pending' && (
            <div className="space-y-4">
              {currentOrder.paymentMethod === 'DANA' && effectiveQrisPayload && (
                <div
                  role="tablist"
                  aria-label="Pilih tipe QR pembayaran DANA"
                  className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-xl border border-slate-200"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeQrTab === 'dana_qr'}
                    onClick={() => setActiveQrTab('dana_qr')}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      activeQrTab === 'dana_qr'
                        ? 'bg-white text-sky-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    QR DANA (ALFA NUR)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeQrTab === 'qris_dynamic'}
                    onClick={() => setActiveQrTab('qris_dynamic')}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      activeQrTab === 'qris_dynamic'
                        ? 'bg-white text-amber-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    QRIS Otomatis Nominal
                  </button>
                </div>
              )}

              <QrisCard
                payload={effectiveQrisPayload}
                merchantName={
                  settings.qrisMerchantName ||
                  DEFAULT_STORE_SETTINGS.qrisMerchantName
                }
                nmid={settings.qrisNmid || DEFAULT_STORE_SETTINGS.qrisNmid}
                amount={currentOrder.totalAmount}
                invoiceCode={currentOrder.invoiceCode}
                mode={
                  currentOrder.paymentMethod === 'DANA' && activeQrTab === 'dana_qr'
                    ? 'dana'
                    : 'qris'
                }
              />

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                {errorMsg && (
                  <p role="alert" className="text-xs text-rose-600">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleConfirmPaymentSubmitted}
                  disabled={isConfirmingPayment}
                  className="w-full py-3.5 px-4 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isConfirmingPayment
                    ? 'Mengirim Konfirmasi...'
                    : 'Saya Sudah Bayar via QR · Konfirmasi Pembayaran'}
                </button>
                <p className="text-[11px] text-center text-slate-500">
                  Simpan kode invoice{' '}
                  <span className="font-mono-tabular font-semibold text-slate-700">
                    {currentOrder.invoiceCode}
                  </span>{' '}
                  untuk memantau pengiriman di menu Cek Transaksi.
                </p>
              </div>
            </div>
          )}

          {currentOrder.status !== 'pending' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              {currentOrder.promoCode && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                  <Ticket className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Pesanan Gratis via <strong>Kode Promo Rahasia</strong> · Total bayar{' '}
                    <strong>Rp 0</strong> (tanpa transfer/QR).
                  </span>
                </div>
              )}

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Status Pengiriman Resmi
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {currentOrder.status === 'success'
                      ? 'Item telah resmi dikirim ke ID game Anda. Simpan Serial Number (SN) sebagai bukti sah.'
                      : currentOrder.status === 'processing'
                        ? isLiveH2hPending
                          ? `Sedang diteruskan ke server game tujuan (estimasi 5–60 detik${pollElapsedSec > 0 ? ` · ${pollElapsedSec}/60 dtk` : ''}). Status & SN diperbarui otomatis setiap 2 detik tanpa refresh.`
                          : 'Sedang diproses ke server game tujuan. Halaman ini otomatis sinkron saat selesai.'
                        : currentOrder.promoCode
                          ? 'Kode promo gratis terverifikasi & langsung masuk proses kirim. Jika koneksi H2H (Digiflazz / VIP Reseller) belum terhubung di Secrets, admin akan mengirim resmi dari /admin.'
                          : providerStatus?.liveAutoFulfillment
                            ? 'Konfirmasi pembayaran masuk & sedang meneruskan ke API H2H resmi (< 1 menit).'
                            : 'Konfirmasi bayar masuk. Pesanan siap diproses otomatis (< 1 menit setelah API Digiflazz / VIP Reseller aktif di Secrets) atau langsung lewat /admin.'}
                  </p>
                  {isLiveH2hPending && (
                    <div className="mt-3 space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-400 transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(12, Math.round((pollElapsedSec / 60) * 100)))}%` }}
                        />
                      </div>
                      <p className="text-[11px] font-mono-tabular text-sky-700">
                        Sinkronisasi otomatis H2H aktif ({pollElapsedSec} dtk / 60 dtk)
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {currentOrder.deliveryProofSn && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-emerald-800">
                      Serial Number (SN) / Kode Voucher Resmi
                    </p>
                    <p className="font-mono-tabular text-sm font-bold text-emerald-950 mt-0.5 break-all">
                      {currentOrder.deliveryProofSn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('sn', currentOrder.deliveryProofSn || '')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer shrink-0"
                  >
                    {copiedField === 'sn' ? 'Tersalin' : 'Salin SN'}
                  </button>
                </div>
              )}

              <ul className="space-y-2.5">
                {currentOrder.deliveryLog.map((entry, idx) => (
                  <li
                    key={`${idx}-${entry.slice(0, 12)}`}
                    className="text-xs sm:text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3"
                  >
                    {entry}
                  </li>
                ))}
              </ul>
              {currentOrder.paymentReference && (
                <p className="text-xs text-slate-500 pt-1 font-mono-tabular">
                  Referensi Pembayaran: {currentOrder.paymentReference}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Receipt Detail (Right) */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-900 pb-4 border-b border-slate-100">
            Detail Struk Pembelian
          </h2>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Game</dt>
              <dd className="font-semibold text-slate-900 text-right">{currentOrder.gameName}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Produk / Nominal</dt>
              <dd className="font-semibold text-slate-900 text-right">{currentOrder.itemName}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">ID Tujuan Resmi</dt>
              <dd className="font-mono-tabular font-medium text-slate-900 text-right">
                {currentOrder.serverZone
                  ? `${currentOrder.playerId} (${currentOrder.serverZone})`
                  : currentOrder.playerId}
              </dd>
            </div>
            {currentOrder.targetAccountKey && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500">Target Server Game</dt>
                <dd className="font-mono-tabular text-xs font-semibold text-slate-700 text-right">
                  {currentOrder.targetAccountKey}
                </dd>
              </div>
            )}
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Nickname / Verifikasi</dt>
              <dd className="text-slate-900 text-right">
                {currentOrder.playerNickname}
                {currentOrder.idVerificationSource === 'roblox_official_api' ||
                currentOrder.idVerificationSource === 'vip_reseller_api'
                  ? ' · Terverifikasi Server Game'
                  : ''}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Kontak WhatsApp</dt>
              <dd className="font-mono-tabular text-slate-900 text-right">
                {currentOrder.contactMasked}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Metode Bayar</dt>
              <dd className="font-medium text-slate-900 text-right">
                {currentOrder.promoCode
                  ? 'Gratis · Kode Promo Rahasia'
                  : methodDef.label}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Harga Produk</dt>
              <dd className="font-mono-tabular text-slate-900">
                {formatRupiah(currentOrder.itemPrice)}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500">Biaya Admin</dt>
              <dd className="font-mono-tabular text-slate-900">
                {formatRupiah(currentOrder.adminFee)}
              </dd>
            </div>
            {Boolean(currentOrder.discountAmount && currentOrder.discountAmount > 0) && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-emerald-700 font-medium">
                  Diskon Kode Promo
                </dt>
                <dd className="font-mono-tabular font-semibold text-emerald-700">
                  -{formatRupiah(currentOrder.discountAmount || 0)}
                </dd>
              </div>
            )}
            <div className="pt-4 flex items-center justify-between gap-4">
              <dt className="font-bold text-slate-900">Total Dibayar</dt>
              <dd
                className={`font-mono-tabular text-lg font-bold ${
                  currentOrder.totalAmount === 0 && currentOrder.promoCode
                    ? 'text-emerald-700'
                    : 'text-sky-700'
                }`}
              >
                {currentOrder.totalAmount === 0 && currentOrder.promoCode
                  ? 'Rp 0 (GRATIS)'
                  : formatRupiah(currentOrder.totalAmount)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </main>
  );
}

