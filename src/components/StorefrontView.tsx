import { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { HERO_BANNER_IMAGE } from '../data/defaultCatalog';
import type { CatalogGame, CatalogItem, GameCategory, StoreSettings } from '../types/store';
import type { ProviderStatusInfo } from '../services/storeService';
import { formatRupiah, PAYMENT_METHODS } from '../utils/pricing';
import { GameArtwork } from './GameArtwork';
import { STORE_LOGO_URL } from './Navbar';

interface StorefrontViewProps {
  games: CatalogGame[];
  items: CatalogItem[];
  settings: StoreSettings;
  providerStatus?: ProviderStatusInfo | null;
  isLoading: boolean;
  onSelectGame: (game: CatalogGame) => void;
  onOpenLookup: () => void;
}

const CATEGORIES: Array<'Semua' | 'Populer' | GameCategory> = [
  'Semua',
  'Populer',
  'MOBA',
  'Battle Royale',
  'FPS',
  'RPG',
  'Sports',
  'Voucher',
];

export function StorefrontView({
  games,
  items,
  settings,
  providerStatus,
  isLoading,
  onSelectGame,
  onOpenLookup,
}: StorefrontViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | 'Populer' | GameCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  const activeGames = useMemo(() => {
    return games.filter((g) => g.isActive);
  }, [games]);

  const popularSpotlightGames = useMemo(() => {
    return activeGames.filter((g) => g.isPopular).slice(0, 4);
  }, [activeGames]);

  const isDefaultCatalogView =
    selectedCategory === 'Semua' && !searchQuery.trim() && popularSpotlightGames.length > 0;

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeGames.filter((g) => {
      const matchCat =
        selectedCategory === 'Semua'
          ? true
          : selectedCategory === 'Populer'
            ? g.isPopular
            : g.category === selectedCategory;
      const matchSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.publisher.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [activeGames, selectedCategory, searchQuery]);

  const catalogGridGames = useMemo(() => {
    if (!isDefaultCatalogView) return filteredGames;
    const spotlightIds = new Set(popularSpotlightGames.map((g) => g.id));
    return filteredGames.filter((g) => !spotlightIds.has(g.id));
  }, [isDefaultCatalogView, filteredGames, popularSpotlightGames]);

  const minPriceByGame = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (!item.isActive) continue;
      const current = map.get(item.gameId);
      if (current === undefined || item.sellingPrice < current) {
        map.set(item.gameId, item.sellingPrice);
      }
    }
    return map;
  }, [items]);

  const scrollToCatalog = () => {
    document.getElementById('katalog-game')?.scrollIntoView({ behavior: 'smooth' });
  };

  const marqueeEntries = useMemo(() => {
    const featuredNames = activeGames.slice(0, 8).map((g) => g.name);
    return [
      ...featuredNames,
      'Pembayaran via DANA & GoPay',
      'Gratis Biaya Admin Rp 0',
      'Ketik Nominal Bebas Tanpa Batas',
      'Verifikasi ID Akun Resmi',
    ];
  }, [activeGames]);

  return (
    <main>
      {/* Hero Split Showcase with Brand Logo Crest & Geometric Energy Artwork */}
      <section className="relative overflow-hidden bg-[#0B1120] text-white border-b border-slate-800/90">
        {/* Animated Cyan & Amber Energy Auras echoing the split ALFA logo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-20 w-[440px] h-[440px] rounded-full bg-sky-500/20 blur-3xl alfa-aura-sky"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 right-0 w-[460px] h-[460px] rounded-full bg-amber-500/16 blur-3xl alfa-aura-amber"
        />

        {/* Bespoke Architectural Hexagon & Split-Lightning Vector Artwork Backdrop */}
        <svg
          viewBox="0 0 1440 560"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="lightning-split" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#f8fafc" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          {/* Subtle architectural hex lines echoing the Alfa TopUp crest */}
          <polygon
            points="1080,40 1290,160 1290,400 1080,520 870,400 870,160"
            fill="none"
            stroke="url(#lightning-split)"
            strokeWidth="1.4"
          />
          <polygon
            points="1080,82 1254,182 1254,378 1080,478 906,378 906,182"
            fill="none"
            stroke="#334155"
            strokeOpacity="0.6"
            strokeWidth="1"
          />
          <path
            d="M1145 18 L1030 274 L1102 274 L1002 542"
            fill="none"
            stroke="url(#lightning-split)"
            strokeWidth="2.2"
            className="alfa-bolt-pulse"
          />
        </svg>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center alfa-fade-up">
              <p className="text-xs font-semibold tracking-wide mb-3">
                <span className="text-sky-400">{settings.storeName}</span>
                <span className="text-slate-500 mx-2">·</span>
                <span className="text-amber-300">Terverifikasi &amp; Aman</span>
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-white text-balance leading-[1.12] mb-4">
                Top-Up Game Instan dengan{' '}
                <span className="bg-gradient-to-r from-sky-300 via-white to-amber-300 bg-clip-text text-transparent">
                  Verifikasi ID Resmi
                </span>
              </h1>
              <p className="text-slate-300 text-base leading-relaxed max-w-xl mb-8">
                Pilih dari {activeGames.length} game populer, cek ID akun asli secara langsung, bayar via{' '}
                <span className="text-sky-300 font-medium">DANA</span> atau{' '}
                <span className="text-amber-300 font-medium">GoPay</span> tanpa biaya admin, dan langsung diproses masuk dalam hitungan detik (&lt; 1 menit).
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={scrollToCatalog}
                  className="group inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-950 bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 rounded-xl hover:-translate-y-0.5 hover:shadow-[0_10px_28px_-6px_rgba(56,189,248,0.5)] active:scale-[0.98] transition-all duration-200 cursor-pointer whitespace-nowrap"
                >
                  Pilih Game Sekarang
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>
                <button
                  type="button"
                  onClick={onOpenLookup}
                  className="inline-flex items-center px-4 py-3 text-sm font-medium text-slate-200 hover:text-amber-300 underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cek Riwayat Transaksi
                </button>
              </div>
            </div>

            {/* Brand Crest & Showcase Dual Artwork Panel */}
            <div className="lg:col-span-6 alfa-fade-up" style={{ animationDelay: '90ms' }}>
              <div className="relative h-full min-h-[300px] rounded-2xl overflow-hidden border border-sky-400/25 shadow-[0_20px_50px_-20px_rgba(14,165,233,0.35)] bg-[#0E1629] grid grid-cols-1 sm:grid-cols-12">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/10 to-transparent z-20 alfa-sheen"
                />
                {/* Primary Store Emblem Showcase (matches 1:1 logo proportions cleanly) */}
                <div className="sm:col-span-7 relative flex items-center justify-center p-4 bg-[#0D1322] border-b sm:border-b-0 sm:border-r border-slate-800/90 overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-8 top-6 w-32 h-32 rounded-full bg-sky-500/20 blur-2xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-8 bottom-6 w-32 h-32 rounded-full bg-amber-500/20 blur-2xl"
                  />
                  <svg
                    viewBox="0 0 320 320"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <path
                      d="M16 42 V16 H42 M16 278 V304 H42"
                      fill="none"
                      stroke="#38bdf8"
                      strokeOpacity="0.65"
                      strokeWidth="1.8"
                    />
                    <path
                      d="M278 16 H304 V42 M278 304 H304 V278"
                      fill="none"
                      stroke="#f59e0b"
                      strokeOpacity="0.65"
                      strokeWidth="1.8"
                    />
                    <line
                      x1="28"
                      y1="292"
                      x2="292"
                      y2="28"
                      stroke="url(#lightning-split)"
                      strokeWidth="1.2"
                      className="alfa-bolt-pulse"
                    />
                  </svg>
                  <img
                    src={STORE_LOGO_URL}
                    alt={`Logo resmi ${settings.storeName}`}
                    referrerPolicy="no-referrer"
                    style={{
                      WebkitMaskImage:
                        'radial-gradient(ellipse 90% 90% at center, black 62%, transparent 100%)',
                      maskImage:
                        'radial-gradient(ellipse 90% 90% at center, black 62%, transparent 100%)',
                    }}
                    className="relative z-10 w-full max-w-[270px] aspect-square object-contain alfa-logo-float"
                  />
                </div>

                {/* Adjacent Game Showcase Art Panel */}
                <div className="sm:col-span-5 relative min-h-[210px] sm:min-h-full bg-slate-950 flex flex-col justify-end">
                  <img
                    src={HERO_BANNER_IMAGE}
                    alt="Koleksi voucher dan item top-up game digital Alfa TopUp Store"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#0B1120] via-[#0B1120]/55 to-[#0B1120]/20"
                  />
                  <div className="relative z-10 p-4 space-y-2.5">
                    <div className="border-b border-white/15 pb-2">
                      <p className="text-xs text-sky-300 font-medium">Katalog 2026</p>
                      <p className="font-display text-lg font-bold text-white tabular-nums">
                        {activeGames.length} Game Aktif
                      </p>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      DANA &amp; GoPay{' '}
                      <span className="text-amber-300 font-semibold">
                        Gratis Admin
                      </span>
                      <br />
                      Angka Bebas &amp; Paket Hemat
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column Service Strip below hero split */}
          <div className="mt-10 pt-8 border-t border-slate-800/90 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-sky-300/90">Verifikasi Tujuan</p>
              <p className="font-display text-lg font-semibold text-white mt-1">
                Cek ID &amp; Server Asli
              </p>
            </div>
            <div>
              <p className="text-xs text-amber-300/90">Akses Pembeli</p>
              <p className="font-display text-lg font-semibold text-white mt-1">
                Langsung Tanpa Login
              </p>
            </div>
            <div>
              <p className="text-xs text-sky-300/90">Pembayaran Resmi</p>
              <p className="font-display text-lg font-semibold text-white mt-1">
                DANA &amp; GoPay · Rp 0 Admin
              </p>
            </div>
            <div>
              <p className="text-xs text-amber-300/90">Kecepatan Pengiriman</p>
              <p className="font-display text-lg font-semibold text-amber-300 mt-1">
                {providerStatus?.liveAutoFulfillment
                  ? 'Langsung Masuk 5–60 Detik'
                  : 'Siap Proses Instan + Bukti SN'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Moving Brand Ticker Strip echoing logo blue & gold accents */}
      <div
        aria-label="Sorotan katalog dan layanan toko"
        className="alfa-marquee-wrap overflow-hidden bg-[#0E1629] border-b border-slate-800 py-3 select-none"
      >
        <div className="alfa-marquee-track text-xs font-medium tracking-wide text-slate-200">
          {[0, 1].map((dupIdx) => (
            <div key={dupIdx} className="flex items-center shrink-0">
              {marqueeEntries.map((label, idx) => (
                <span key={`${dupIdx}-${idx}`} className="inline-flex items-center whitespace-nowrap">
                  <span
                    className={
                      idx % 2 === 0 ? 'text-sky-300 font-semibold' : 'text-amber-300 font-semibold'
                    }
                  >
                    {label}
                  </span>
                  <span aria-hidden="true" className="mx-5 text-slate-500">
                    ·
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Catalog Grid Section */}
      <section id="katalog-game" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <div
              aria-hidden="true"
              className="w-16 h-1 rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-400 mb-3"
            />
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Katalog Game Top-Up Lengkap 2026
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Semua game populer dan rilis 2026 siap top-up — bisa pilih paket hemat atau ketik angka jumlah sesuai keinginan.
            </p>
          </div>

          <div className="w-full md:w-72 relative">
            <label htmlFor="cari-game" className="sr-only">
              Cari game
            </label>
            <Search className="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="cari-game"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari game atau publisher..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-shadow"
            />
          </div>
        </div>

        {/* Category Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Filter kategori game"
          className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-8"
        >
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0B1120] text-white shadow-[0_4px_14px_-4px_rgba(14,165,233,0.45)] ring-1 ring-sky-400/50'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-sky-300'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-200" />
                <div className="p-4 space-y-2">
                  <div className="h-3 w-24 bg-slate-200 rounded" />
                  <div className="h-5 w-40 bg-slate-200 rounded" />
                  <div className="h-4 w-28 bg-slate-200 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <p className="text-base font-semibold text-slate-900">
              Game tidak ditemukan
            </p>
            <p className="text-sm text-slate-600 mt-1 mb-4">
              Coba kata kunci lain atau pilih kategori Semua.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Semua');
                setSearchQuery('');
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1120] rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Reset Pencarian
            </button>
          </div>
        ) : (
          <div className="space-y-10">
            {selectedCategory === 'Semua' && !searchQuery.trim() && popularSpotlightGames.length > 0 && (
              <div>
                <div className="flex items-baseline justify-between gap-4 mb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Top-Up Paling Laris &amp; Instan
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Mobile Legends, Free Fire, PUBG Mobile, dan Valorant · Proses otomatis hitungan detik
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  {popularSpotlightGames.map((game) => {
                    const lowestPrice = minPriceByGame.get(game.id);
                    return (
                      <button
                        key={`spotlight-${game.id}`}
                        type="button"
                        onClick={() => onSelectGame(game)}
                        className="group relative text-left bg-[#0B1120] border border-slate-800 rounded-2xl overflow-hidden hover:border-sky-400 hover:-translate-y-1.5 hover:shadow-[0_14px_32px_-12px_rgba(14,165,233,0.4)] active:translate-y-0 transition-all duration-200 flex flex-col cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        <GameArtwork game={game} className="w-full aspect-[4/3]" />
                        <div className="p-4 flex-1 flex flex-col justify-between w-full">
                          <div>
                            <p className="text-xs text-sky-300/90 mb-1">
                              {game.publisher} · {game.category}
                            </p>
                            <h4 className="font-display text-base font-semibold text-white group-hover:text-sky-300 transition-colors leading-snug">
                              {game.name}
                            </h4>
                          </div>
                          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between w-full">
                            <span className="text-xs text-slate-400">Mulai dari</span>
                            <span className="font-mono-tabular text-sm font-semibold text-amber-300">
                              {lowestPrice !== undefined ? formatRupiah(lowestPrice) : 'Cek Harga'}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              {isDefaultCatalogView && (
                <div className="border-t border-slate-200 pt-8 mb-5 flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Game Lainnya di Katalog ({catalogGridGames.length})
                  </h3>
                  <span className="text-xs text-slate-500">Klik game untuk top-up langsung</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {catalogGridGames.map((game, idx) => {
                  const lowestPrice = minPriceByGame.get(game.id);
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => onSelectGame(game)}
                      style={{ animationDelay: `${Math.min(idx, 11) * 35}ms` }}
                      className="group relative text-left bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-sky-400 hover:-translate-y-1.5 hover:shadow-[0_14px_32px_-12px_rgba(14,165,233,0.28)] active:translate-y-0 transition-all duration-200 flex flex-col cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 alfa-fade-up"
                    >
                      <GameArtwork game={game} className="w-full aspect-[4/3]" />
                      <div className="p-4 flex-1 flex flex-col justify-between w-full">
                        <div>
                          <p className="text-xs text-slate-500 mb-1">
                            {game.publisher} · {game.category}
                          </p>
                          <h3 className="font-display text-base font-semibold text-slate-900 group-hover:text-sky-700 transition-colors leading-snug">
                            {game.name}
                          </h3>
                        </div>
                        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between w-full">
                          <span className="text-xs text-slate-500">Mulai dari</span>
                          <span className="font-mono-tabular text-sm font-semibold text-slate-900 group-hover:text-sky-700 transition-colors">
                            {lowestPrice !== undefined ? formatRupiah(lowestPrice) : 'Cek Harga'}
                          </span>
                        </div>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-[3px] w-full bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-400 origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Supported Payment Methods & How It Works */}
      <section id="metode-pembayaran" className="bg-white border-y border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-6">
              <div
                aria-hidden="true"
                className="w-12 h-1 rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 mb-3"
              />
              <h2 className="font-display text-2xl font-bold text-slate-900 mb-2">
                Pembayaran Resmi via DANA &amp; GoPay
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Seluruh pembayaran diterima melalui kanal resmi DANA atau GoPay toko ({settings.danaAccountName}) dengan biaya admin Rp 0.
              </p>
              <div className="grid grid-cols-1 gap-3">
                {PAYMENT_METHODS.filter((m) => settings.enabledMethods.includes(m.code)).map(
                  (method) => {
                    const isGopay = method.code === 'GOPAY';
                    return (
                      <div
                        key={method.code}
                        className={`rounded-xl p-4 border transition-all duration-200 hover:-translate-y-0.5 ${
                          isGopay
                            ? 'border-amber-200/90 bg-gradient-to-r from-amber-50/75 to-white hover:border-amber-300'
                            : 'border-sky-200/90 bg-gradient-to-r from-sky-50/80 to-white hover:border-sky-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">{method.label}</p>
                          <span
                            className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                              isGopay ? 'text-amber-700' : 'text-sky-700'
                            }`}
                          >
                            {method.flatFee === 0 ? 'Gratis Admin' : `+${formatRupiah(method.flatFee)}`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{method.subtitle}</p>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            <div id="cara-topup" className="lg:col-span-6">
              <div
                aria-hidden="true"
                className="w-12 h-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 mb-3"
              />
              <h2 className="font-display text-2xl font-bold text-slate-900 mb-2">
                Alur Top-Up Resmi &amp; Terverifikasi
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Empat langkah transparan untuk memastikan top-up masuk tepat ke ID game asli Anda tanpa login pembeli.
              </p>
              <ol className="space-y-3.5">
                {[
                  {
                    step: '01. Pilih Game & Cek ID Akun Asli',
                    detail: 'Pilih game pada katalog, isi User ID / Server sesuai format resmi game, lalu klik Cek & Verifikasi ID.',
                  },
                  {
                    step: '02. Pilih Paket atau Angka Bebas',
                    detail: 'Pilih paket tersedia atau ketik jumlah Diamond, UC, Points, Tokens, CP, atau Robux sesuai keinginan Anda — harga otomatis terhitung.',
                  },
                  {
                    step: '03. Selesaikan Pembayaran DANA / GoPay',
                    detail: 'Bayar tepat sesuai total tagihan pada halaman invoice melalui DANA atau GoPay, lalu klik tombol konfirmasi pembayaran.',
                  },
                  {
                    step: '04. Masuk Langsung < 1 Menit (+ Bukti SN)',
                    detail: 'Begitu pembayaran terkonfirmasi, seluruh 20 game langsung diproses otomatis ke server game tujuan dalam 5–60 detik dan Serial Number (SN) tampil di struk.',
                  },
                ].map((row, idx) => (
                  <li
                    key={row.step}
                    className={`border rounded-xl p-4 bg-white transition-all duration-200 hover:-translate-y-0.5 ${
                      idx % 2 === 0
                        ? 'border-slate-200 hover:border-sky-300'
                        : 'border-slate-200 hover:border-amber-300'
                    }`}
                  >
                    <p
                      className={`text-sm font-semibold ${
                        idx % 2 === 0 ? 'text-sky-900' : 'text-amber-900'
                      }`}
                    >
                      {row.step}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{row.detail}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
