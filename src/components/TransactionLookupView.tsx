import { useEffect, useState } from 'react';
import { ArrowRight, Receipt, Search } from 'lucide-react';
import type { OrderRecord } from '../types/store';
import { getOrderByInvoice, getRecentLocalOrders } from '../services/storeService';
import { getOrderStatusMeta } from '../utils/orders';
import { formatRupiah } from '../utils/pricing';

interface TransactionLookupViewProps {
  onSelectOrder: (order: OrderRecord) => void;
  onBackToStore: () => void;
}

export function TransactionLookupView({
  onSelectOrder,
  onBackToStore,
}: TransactionLookupViewProps) {
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [isLoadingRecent, setIsLoadingRecent] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoadingRecent(true);
    getRecentLocalOrders()
      .then((list) => {
        if (active) setRecentOrders(list);
      })
      .finally(() => {
        if (active) setIsLoadingRecent(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    const trimmed = invoiceQuery.trim();
    if (!trimmed) {
      setSearchError('Masukkan kode invoice terlebih dahulu (contoh: ALFA-20261213-1234ABC).');
      return;
    }

    setIsSearching(true);
    try {
      const found = await getOrderByInvoice(trimmed);
      if (!found) {
        setSearchError(`Transaksi dengan kode "${trimmed}" tidak ditemukan.`);
        return;
      }
      onSelectOrder(found);
    } catch {
      setSearchError('Gagal mencari transaksi. Periksa kembali kode invoice Anda.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 lg:py-14 alfa-fade-up">
      <div className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 mb-8 shadow-xs">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] alfa-brand-rail" />
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Cek Status &amp; Riwayat Transaksi
        </h1>
        <p className="text-sm text-slate-600 mt-1.5 mb-6">
          Lacak pengiriman item atau lanjutkan pembayaran menggunakan kode invoice Anda tanpa perlu login.
        </p>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <label htmlFor="lookup-invoice-input" className="sr-only">
              Kode Invoice
            </label>
            <Search className="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="lookup-invoice-input"
              type="text"
              value={invoiceQuery}
              onChange={(e) => setInvoiceQuery(e.target.value)}
              placeholder="Masukkan Kode Invoice (misal: ALFA-20261213-4821XYZ)"
              className="w-full pl-10 pr-4 py-3 text-sm border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 font-mono-tabular"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-6 py-3 text-sm font-semibold text-slate-950 bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 rounded-xl hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-8px_rgba(14,165,233,0.45)] disabled:opacity-50 transition-all duration-200 cursor-pointer whitespace-nowrap"
          >
            {isSearching ? 'Mencari...' : 'Lacak Transaksi'}
          </button>
        </form>

        {searchError && (
          <p role="alert" className="text-xs text-rose-600 mt-3">
            {searchError}
          </p>
        )}
      </div>

      {/* Recent Browser Transactions */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Riwayat Transaksi Terakhir di Perangkat Ini
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik salah satu transaksi untuk membuka invoice dan bukti pengiriman.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToStore}
            className="text-xs font-semibold text-sky-700 hover:text-sky-800 cursor-pointer whitespace-nowrap"
          >
            Buat Pesanan Baru
          </button>
        </div>

        {isLoadingRecent ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-16 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : recentOrders.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
            <Receipt className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-900">
              Belum ada transaksi tersimpan di browser ini
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Lakukan pemesanan top-up atau masukkan kode invoice Anda di kolom pencarian atas.
            </p>
            <button
              type="button"
              onClick={onBackToStore}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Lihat Katalog Game
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Invoice</th>
                  <th className="py-2.5 pr-4 font-medium">Game &amp; Nominal</th>
                  <th className="py-2.5 pr-4 font-medium">ID Tujuan</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentOrders.map((ord) => {
                  const meta = getOrderStatusMeta(ord.status);
                  return (
                    <tr key={ord.invoiceCode} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono-tabular text-xs font-semibold text-slate-900">
                        <button
                          type="button"
                          onClick={() => onSelectOrder(ord)}
                          className="inline-flex items-center gap-1 text-sky-700 hover:underline cursor-pointer"
                        >
                          {ord.invoiceCode}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">{ord.gameName}</p>
                        <p className="text-xs text-slate-500">{ord.itemName}</p>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular text-xs text-slate-700">
                        {ord.serverZone ? `${ord.playerId} (${ord.serverZone})` : ord.playerId}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-medium ${meta.toneClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular font-semibold text-slate-900">
                        {ord.totalAmount === 0 && ord.promoCode ? (
                          <span className="text-emerald-700">Rp 0 (GRATIS)</span>
                        ) : (
                          formatRupiah(ord.totalAmount)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
