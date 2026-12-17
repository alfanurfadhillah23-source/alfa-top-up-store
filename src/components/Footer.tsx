import type { StoreSettings } from '../types/store';
import { STORE_LOGO_URL, type AppRoute } from './Navbar';

interface FooterProps {
  settings: StoreSettings;
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ settings, onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#0B1120] text-slate-300 border-t border-slate-800 mt-16">
      <div aria-hidden="true" className="h-[2.5px] w-full alfa-brand-rail" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-xl overflow-hidden bg-[#0E1320] border border-sky-400/35 shadow-[0_0_16px_-4px_rgba(56,189,248,0.35)] shrink-0 block">
            <img
              src={STORE_LOGO_URL}
              alt={`Logo ${settings.storeName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-[50%_24%] scale-[1.55] translate-y-[4%]"
            />
          </span>
          <div>
            <p className="font-display text-base font-bold text-white">
              {settings.storeName}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Top-up game resmi · <span className="text-sky-300">DANA</span> &amp;{' '}
              <span className="text-amber-300">GoPay</span> Gratis Admin
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className="hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            Katalog Game
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lookup')}
            className="hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            Cek Transaksi
          </button>
          <span className="text-slate-400 whitespace-nowrap">
            Verifikasi ID Resmi · Tanpa Login
          </span>
        </div>
      </div>
    </footer>
  );
}
