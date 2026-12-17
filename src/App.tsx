import { useCallback, useEffect, useState } from 'react';
import { AdminPortalApp } from './components/AdminPortalApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { GameCheckoutView } from './components/GameCheckoutView';
import { InvoiceView } from './components/InvoiceView';
import { Navbar, type AppRoute } from './components/Navbar';
import { StorefrontView } from './components/StorefrontView';
import { TransactionLookupView } from './components/TransactionLookupView';
import {
  DEFAULT_GAMES,
  DEFAULT_ITEMS,
  DEFAULT_STORE_SETTINGS,
} from './data/defaultCatalog';
import { testFirestoreConnection } from './firebase';
import {
  fetchCatalog,
  fetchProviderStatus,
  fetchStoreSettings,
  type ProviderStatusInfo,
} from './services/storeService';
import type {
  CatalogGame,
  CatalogItem,
  OrderRecord,
  StoreSettings,
} from './types/store';

function isAdminPath(): boolean {
  const path = window.location.pathname.toLowerCase();
  return path === '/admin' || path === '/admin/' || path === '/admin.html';
}

export default function App() {
  if (isAdminPath()) {
    return <AdminPortalApp />;
  }

  return <PublicStorefrontApp />;
}

function PublicStorefrontApp() {
  const [route, setRoute] = useState<AppRoute>('store');
  const [games, setGames] = useState<CatalogGame[]>(DEFAULT_GAMES);
  const [items, setItems] = useState<CatalogItem[]>(DEFAULT_ITEMS);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusInfo | null>(null);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);

  const [selectedGame, setSelectedGame] = useState<CatalogGame | null>(null);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);

  const loadStoreData = useCallback(async () => {
    setIsLoadingCatalog(true);
    try {
      const [catalogRes, settingsRes, providerRes] = await Promise.all([
        fetchCatalog(),
        fetchStoreSettings(),
        fetchProviderStatus(),
      ]);
      setGames(catalogRes.games);
      setItems(catalogRes.items);
      setSettings(settingsRes);
      setProviderStatus(providerRes);
    } catch {
      // Fallback defaults stay active if offline
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    loadStoreData();
  }, [loadStoreData]);

  const handleSelectGame = (game: CatalogGame) => {
    setSelectedGame(game);
    setRoute('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOrderCreated = (order: OrderRecord) => {
    setActiveOrder(order);
    setRoute('invoice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectLookupOrder = (order: OrderRecord) => {
    setActiveOrder(order);
    setRoute('invoice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleScrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <Navbar
          storeName={settings.storeName}
          activeRoute={route}
          onNavigate={handleNavigate}
          onScrollToSection={handleScrollToSection}
        />

        <div className="flex-1">
          {route === 'store' && (
            <StorefrontView
              games={games}
              items={items}
              settings={settings}
              providerStatus={providerStatus}
              isLoading={isLoadingCatalog}
              onSelectGame={handleSelectGame}
              onOpenLookup={() => handleNavigate('lookup')}
            />
          )}

          {route === 'checkout' && selectedGame && (
            <GameCheckoutView
              game={selectedGame}
              items={items}
              settings={settings}
              providerStatus={providerStatus}
              onBack={() => handleNavigate('store')}
              onOrderCreated={handleOrderCreated}
            />
          )}

          {route === 'invoice' && activeOrder && (
            <InvoiceView
              order={activeOrder}
              items={items}
              settings={settings}
              providerStatus={providerStatus}
              onOrderUpdated={(updated) => setActiveOrder(updated)}
              onBackToStore={() => handleNavigate('store')}
            />
          )}

          {route === 'lookup' && (
            <TransactionLookupView
              onSelectOrder={handleSelectLookupOrder}
              onBackToStore={() => handleNavigate('store')}
            />
          )}
        </div>

        <Footer settings={settings} onNavigate={handleNavigate} />
      </div>
    </ErrorBoundary>
  );
}
