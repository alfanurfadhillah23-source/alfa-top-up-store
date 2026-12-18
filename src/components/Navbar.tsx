import { useState } from 'react';
import { Menu, X } from 'lucide-react';

export type AppRoute = 'store' | 'checkout' | 'invoice' | 'lookup';

export const STORE_LOGO_URL = '/assets/aistudio/image_830e6227.png';

interface NavbarProps {
  storeName: string;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onScrollToSection: (sectionId: string) => void;
}

export function Navbar({
  storeName,
  activeRoute,
  onNavigate,
  onScrollToSection,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLinkClick = (action: () => void) => {
    setMobileOpen(false);
    action();
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800/90 text-white">
      <div aria-hidden="true" className="h-[2.5px] w-full alfa-brand-rail" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Logo + Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('store')}
          className="group inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <span className="w-9 h-9 rounded-lg overflow-hidden bg-[#0E1320] border border-sky-400/40 shadow-[0_0_16px_-4px_rgba(56,189,248,0.45)] group-hover:border-amber-400/60 group-hover:scale-[1.04] transition-all duration-200 shrink-0 block">
            <img
              src={STORE_LOGO_URL}
              alt={`Logo ${storeName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-[50%_24%] scale-[1.55] translate-y-[4%]"
            />
          </span>
          <span className="group-hover:text-sky-300 transition-colors">{storeName}</span>
        </button>

        {/* Zone 2: 4 concise single-line nav links (Buyer-only) */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
        >
          <button
            type="button"
            onClick={() => {
              onNavigate('store');
              setTimeout(() => onScrollToSection('katalog-game'), 50);
            }}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRoute === 'store' || activeRoute === 'checkout'
                ? 'text-white underline underline-offset-8 decoration-sky-400 decoration-2'
                : 'hover:text-white'
            }`}
          >
            Katalog Game
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('store');
              setTimeout(() => onScrollToSection('metode-pembayaran'), 50);
            }}
            className="whitespace-nowrap shrink-0 hover:text-amber-300 transition-colors cursor-pointer"
          >
            Metode Bayar
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('store');
              setTimeout(() => onScrollToSection('cara-topup'), 50);
            }}
            className="whitespace-nowrap shrink-0 hover:text-sky-300 transition-colors cursor-pointer"
          >
            Cara Top-Up
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lookup')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRoute === 'lookup' || activeRoute === 'invoice'
                ? 'text-white underline underline-offset-8 decoration-amber-400 decoration-2'
                : 'hover:text-white'
            }`}
          >
            Riwayat Saya
          </button>
        </nav>

        {/* Zone 3: Single primary buyer action button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('lookup')}
            className={`hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-lg transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer ${
              activeRoute === 'lookup' || activeRoute === 'invoice'
                ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.5)]'
                : 'bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950 hover:from-sky-300 hover:to-amber-300 shadow-[0_6px_18px_-4px_rgba(56,189,248,0.45)]'
            }`}
          >
            Cek Transaksi
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
            aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-800 bg-[#0B1120] px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() =>
              handleLinkClick(() => {
                onNavigate('store');
                setTimeout(() => onScrollToSection('katalog-game'), 50);
              })
            }
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Katalog Game
          </button>
          <button
            type="button"
            onClick={() =>
              handleLinkClick(() => {
                onNavigate('store');
                setTimeout(() => onScrollToSection('metode-pembayaran'), 50);
              })
            }
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Metode Bayar
          </button>
          <button
            type="button"
            onClick={() =>
              handleLinkClick(() => {
                onNavigate('store');
                setTimeout(() => onScrollToSection('cara-topup'), 50);
              })
            }
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Cara Top-Up
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick(() => onNavigate('lookup'))}
            className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400"
          >
            Cek Transaksi
          </button>
        </div>
      )}
    </header>
  );
}
