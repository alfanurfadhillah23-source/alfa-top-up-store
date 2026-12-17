import { useCallback, useEffect, useState } from 'react';
import { AdminDashboardView } from './AdminDashboardView';
import { ErrorBoundary } from './ErrorBoundary';
import { STORE_LOGO_URL } from './Navbar';
import {
  DEFAULT_GAMES,
  DEFAULT_ITEMS,
  DEFAULT_STORE_SETTINGS,
} from '../data/defaultCatalog';
import { testFirestoreConnection } from '../firebase';
import { fetchCatalog, fetchStoreSettings } from '../services/storeService';
import type { CatalogGame, CatalogItem, StoreSettings } from '../types/store';

export function AdminPortalApp() {
  const [games, setGames] = useState<CatalogGame[]>(DEFAULT_GAMES);
  const [items, setItems] = useState<CatalogItem[]>(DEFAULT_ITEMS);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);

  const loadStoreData = useCallback(async () => {
    try {
      const [catalogRes, settingsRes] = await Promise.all([
        fetchCatalog(),
        fetchStoreSettings(),
      ]);
      setGames(catalogRes.games);
      setItems(catalogRes.items);
      setSettings(settingsRes);
    } catch {
      // Keep defaults on error
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    loadStoreData();
  }, [loadStoreData]);

  const handleBackToStore = () => {
    window.location.href = '/';
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-40 bg-[#0B1120] text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <span className="w-9 h-9 rounded-lg overflow-hidden bg-[#0E1320] border border-slate-700/80 shrink-0 block">
                <img
                  src={STORE_LOGO_URL}
                  alt={`Logo ${settings.storeName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-[50%_24%] scale-[1.55] translate-y-[4%]"
                />
              </span>
              <span className="font-display text-lg font-bold tracking-tight">
                {settings.storeName} · Admin Console
              </span>
            </div>
            <a
              href="/"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              Lihat Etalase Toko
            </a>
          </div>
        </header>

        <div className="flex-1">
          <AdminDashboardView
            games={games}
            items={items}
            settings={settings}
            onCatalogUpdated={loadStoreData}
            onSettingsUpdated={(next) => setSettings(next)}
            onBackToStore={handleBackToStore}
          />
        </div>
      </div>
    </ErrorBoundary>
  );
}
