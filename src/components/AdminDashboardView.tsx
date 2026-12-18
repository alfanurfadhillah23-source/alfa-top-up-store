import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Download,
  Eye,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Tags,
  ReceiptText,
  X,
  Zap,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  ADMIN_EMAIL,
  checkH2hStatusOnServer,
  deleteCatalogItem,
  dispatchOfficialFulfillment,
  type DistributorTestResult,
  fetchProviderStatus,
  getOrderPrivateWhatsapp,
  listAllOrdersForAdmin,
  type ProviderStatusInfo,
  saveBatchCatalogSkus,
  saveCatalogGame,
  saveCatalogItem,
  saveStoreSettings,
  subscribeAdminOrders,
  syncDistributorSkusForAdmin,
  testDistributorConnectionForAdmin,
  updateOrderStatusByAdmin,
} from '../services/storeService';
import type {
  CatalogGame,
  CatalogItem,
  ItemCategory,
  OrderRecord,
  OrderStatus,
  PaymentMethodCode,
  StoreSettings,
} from '../types/store';
import { getOrderStatusMeta, summarizeOrders } from '../utils/orders';
import {
  calculateProfitMargin,
  formatRupiah,
  PAYMENT_METHODS,
  validateAdminPriceUpdate,
  validateCustomRateUpdate,
} from '../utils/pricing';
import { validateOfficialQrisString } from '../utils/qris';

interface AdminDashboardViewProps {
  games: CatalogGame[];
  items: CatalogItem[];
  settings: StoreSettings;
  onCatalogUpdated: () => Promise<void>;
  onSettingsUpdated: (next: StoreSettings) => void;
  onBackToStore: () => void;
}

type AdminTab = 'overview' | 'pricing' | 'transactions' | 'settings';

export function AdminDashboardView({
  games,
  items,
  settings,
  onCatalogUpdated,
  onSettingsUpdated,
  onBackToStore,
}: AdminDashboardViewProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState(ADMIN_EMAIL);
  const [passwordInput, setPasswordInput] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  // Price Editor State
  const [selectedGameFilter, setSelectedGameFilter] = useState<string>('all');
  const [itemSearch, setItemSearch] = useState('');
  const [draftPrices, setDraftPrices] = useState<
    Record<
      string,
      {
        costPrice: number;
        sellingPrice: number;
        originalPrice: number;
        isActive: boolean;
        providerSku: string;
      }
    >
  >({});
  const [draftCustomRates, setDraftCustomRates] = useState<
    Record<
      string,
      {
        customEnabled: boolean;
        customUnitName: string;
        customUnitSellingPrice: number;
        customUnitCostPrice: number;
      }
    >
  >({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [savingGameRateId, setSavingGameRateId] = useState<string | null>(null);
  const [isSyncingSkus, setIsSyncingSkus] = useState(false);
  const [priceNotice, setPriceNotice] = useState<string | null>(null);
  const autoAttemptedRef = useRef<Set<string>>(new Set());

  // New Item Form State
  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemGameId, setNewItemGameId] = useState(games[0]?.id ?? 'mlbb');
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState<ItemCategory>('Diamonds');
  const [newItemCost, setNewItemCost] = useState('15000');
  const [newItemSell, setNewItemSell] = useState('18000');
  const [newItemOriginal, setNewItemOriginal] = useState('20000');

  // Transactions Filter & Detail Modal
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<OrderRecord | null>(null);
  const [selectedOrderWa, setSelectedOrderWa] = useState<string | null>(null);
  const [statusUpdateTarget, setStatusUpdateTarget] = useState<OrderStatus>('success');
  const [statusNote, setStatusNote] = useState('');
  const [statusProofSn, setStatusProofSn] = useState('');
  const [isUpdatingOrder, setIsUpdatingOrder] = useState(false);
  const [fulfillNotice, setFulfillNotice] = useState<string | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusInfo | null>(null);
  const [distributorTest, setDistributorTest] = useState<DistributorTestResult | null>(null);
  const [isTestingDistributor, setIsTestingDistributor] = useState(false);

  // Store Settings Form
  const [settingsForm, setSettingsForm] = useState<StoreSettings>(settings);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  useEffect(() => {
    const nextDrafts: Record<
      string,
      {
        costPrice: number;
        sellingPrice: number;
        originalPrice: number;
        isActive: boolean;
        providerSku: string;
      }
    > = {};
    for (const item of items) {
      nextDrafts[item.id] = {
        costPrice: item.costPrice,
        sellingPrice: item.sellingPrice,
        originalPrice: item.originalPrice,
        isActive: item.isActive,
        providerSku: item.providerSku || '',
      };
    }
    setDraftPrices(nextDrafts);
  }, [items]);

  useEffect(() => {
    const nextRates: Record<
      string,
      {
        customEnabled: boolean;
        customUnitName: string;
        customUnitSellingPrice: number;
        customUnitCostPrice: number;
      }
    > = {};
    for (const g of games) {
      nextRates[g.id] = {
        customEnabled: g.customEnabled !== false,
        customUnitName: g.customUnitName || 'Unit',
        customUnitSellingPrice: g.customUnitSellingPrice ?? 200,
        customUnitCostPrice: g.customUnitCostPrice ?? 175,
      };
    }
    setDraftCustomRates(nextRates);
  }, [games]);

  const isAuthorizedAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser && currentUser.email !== ADMIN_EMAIL) {
        setAuthError(
          `Akun ${currentUser.email} bukan admin toko. Silakan masuk menggunakan akun ${ADMIN_EMAIL}.`
        );
      }
    });
    return unsub;
  }, []);

  const loadAdminOrders = async () => {
    if (!isAuthorizedAdmin) return;
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const [list, token] = await Promise.all([
        listAllOrdersForAdmin(),
        user?.getIdToken() ?? Promise.resolve(undefined),
      ]);
      setOrders(list);
      const statusInfo = await fetchProviderStatus(token);
      setProviderStatus(statusInfo);
    } catch {
      setOrdersError('Gagal memuat riwayat transaksi dari Firestore.');
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady || !isAuthorizedAdmin) return;
    let active = true;

    const init = async () => {
      try {
        const token = await user?.getIdToken();
        const statusInfo = await fetchProviderStatus(token);
        if (active) setProviderStatus(statusInfo);
      } catch {
        // Ignore provider status check error
      }
    };
    void init();

    const unsub = subscribeAdminOrders(
      (liveList) => {
        if (active) {
          setOrders(liveList);
          setOrdersLoading(false);
        }
      },
      () => {
        if (active) {
          setOrdersError('Gagal memuat riwayat transaksi real-time dari Firestore.');
        }
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [authReady, isAuthorizedAdmin]);

  // Automatic < 60s H2H dispatcher & completion sync while Admin dashboard is open
  useEffect(() => {
    if (
      !isAuthorizedAdmin ||
      !settings.autoProcessEnabled ||
      !providerStatus?.liveAutoFulfillment ||
      !user
    ) {
      return;
    }

    const paidQueue = orders.filter(
      (o) => o.status === 'paid' && !autoAttemptedRef.current.has(o.invoiceCode)
    );
    if (paidQueue.length > 0) {
      const dispatchQueue = async () => {
        const token = await user.getIdToken();
        for (const ord of paidQueue.slice(0, 3)) {
          autoAttemptedRef.current.add(ord.invoiceCode);
          const existingH2h = await checkH2hStatusOnServer(ord.invoiceCode);
          if (existingH2h.ok && existingH2h.found && existingH2h.orderStatus) {
            await updateOrderStatusByAdmin(ord, existingH2h.orderStatus, existingH2h.message, {
              deliveryProofSn: existingH2h.sn || ord.deliveryProofSn || '',
              fulfillmentProvider: existingH2h.provider || 'h2h_provider',
            });
            continue;
          }
          const matchedItem = items.find((i) => i.id === ord.itemId);
          const res = await dispatchOfficialFulfillment({
            idToken: token,
            order: ord,
            providerSku: matchedItem?.providerSku || '',
          });
          if (res.ok && res.orderStatus) {
            await updateOrderStatusByAdmin(ord, res.orderStatus, res.message, {
              deliveryProofSn: res.sn || '',
              fulfillmentProvider: res.provider || 'h2h_provider',
            });
          }
        }
      };
      void dispatchQueue();
    }

    const processingOrders = orders.filter(
      (o) =>
        o.status === 'processing' &&
        (o.fulfillmentProvider === 'digiflazz' || o.fulfillmentProvider === 'vip_reseller')
    );
    if (processingOrders.length === 0) return;

    const timer = setInterval(() => {
      void (async () => {
        for (const ord of processingOrders.slice(0, 5)) {
          const h2h = await checkH2hStatusOnServer(ord.invoiceCode);
          if (h2h.ok && h2h.found && (h2h.orderStatus === 'success' || h2h.orderStatus === 'failed')) {
            await updateOrderStatusByAdmin(ord, h2h.orderStatus, h2h.message, {
              deliveryProofSn: h2h.sn || ord.deliveryProofSn || '',
              fulfillmentProvider: h2h.provider || ord.fulfillmentProvider,
            });
          }
        }
      })();
    }, 2500);

    return () => {
      clearInterval(timer);
    };
  }, [
    isAuthorizedAdmin,
    settings.autoProcessEnabled,
    providerStatus?.liveAutoFulfillment,
    orders,
    items,
    user,
  ]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setIsLoggingIn(true);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      if (res.user.email !== ADMIN_EMAIL) {
        await signOut(auth);
        setAuthError(
          `Akses ditolak. Akun "${res.user.email}" tidak terdaftar sebagai admin (${ADMIN_EMAIL}).`
        );
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `Login Google gagal: ${err.message}`
          : 'Login Google dibatalkan atau gagal.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleEmailPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (emailInput.trim().toLowerCase() !== ADMIN_EMAIL) {
      setAuthError(`Email admin harus ${ADMIN_EMAIL}.`);
      return;
    }
    if (!passwordInput) {
      setAuthError('Masukkan password admin.');
      return;
    }

    setIsLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, emailInput.trim(), passwordInput);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('operation-not-allowed')) {
        setAuthError(
          'Login Email/Password belum diaktifkan di Firebase Console (Authentication > Sign-in method). Gunakan tombol "Masuk dengan Google" di atas dengan akun alfanurfadhillah23@gmail.com untuk akses langsung.'
        );
      } else if (msg.includes('invalid-credential') || msg.includes('wrong-password') || msg.includes('user-not-found')) {
        setAuthError(
          'Email/password belum terdaftar di Firebase Auth atau salah. Gunakan "Masuk dengan Google" dengan akun alfanurfadhillah23@gmail.com, atau buat user Email/Password di Firebase Console.'
        );
      } else {
        setAuthError(`Gagal login: ${msg}`);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setOrders([]);
  };

  const gameNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of games) map.set(g.id, g.name);
    return map;
  }, [games]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return items.filter((item) => {
      const matchGame =
        selectedGameFilter === 'all' || item.gameId === selectedGameFilter;
      const gName = gameNameMap.get(item.gameId)?.toLowerCase() || '';
      const matchSearch =
        !q || item.name.toLowerCase().includes(q) || gName.includes(q);
      return matchGame && matchSearch;
    });
  }, [items, selectedGameFilter, itemSearch, gameNameMap]);

  const filteredOrders = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return orders.filter((ord) => {
      const matchStatus =
        txStatusFilter === 'all' || ord.status === txStatusFilter;
      const matchSearch =
        !q ||
        ord.invoiceCode.toLowerCase().includes(q) ||
        ord.playerId.toLowerCase().includes(q) ||
        ord.gameName.toLowerCase().includes(q) ||
        ord.itemName.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [orders, txSearch, txStatusFilter]);

  const metrics = useMemo(() => summarizeOrders(orders), [orders]);

  const handleDraftChange = (
    itemId: string,
    field: 'costPrice' | 'sellingPrice' | 'originalPrice' | 'isActive' | 'providerSku',
    value: number | boolean | string
  ) => {
    setDraftPrices((prev) => {
      const current = prev[itemId] ?? {
        costPrice: 0,
        sellingPrice: 1000,
        originalPrice: 0,
        isActive: true,
        providerSku: '',
      };
      return {
        ...prev,
        [itemId]: {
          ...current,
          [field]: value,
        },
      };
    });
  };

  const handleSaveItemPrice = async (item: CatalogItem) => {
    const draft = draftPrices[item.id];
    if (!draft) return;

    const validation = validateAdminPriceUpdate(draft.sellingPrice, draft.costPrice);
    if (!validation.valid) {
      setPriceNotice(validation.error || 'Harga tidak valid.');
      return;
    }

    setSavingItemId(item.id);
    setPriceNotice(null);
    try {
      await saveCatalogItem({
        ...item,
        costPrice: draft.costPrice,
        sellingPrice: draft.sellingPrice,
        originalPrice: draft.originalPrice,
        isActive: draft.isActive,
        providerSku: draft.providerSku.trim(),
      });
      await onCatalogUpdated();
      setPriceNotice(`Harga "${item.name}" berhasil diperbarui menjadi ${formatRupiah(draft.sellingPrice)}.`);
    } catch {
      setPriceNotice(`Gagal menyimpan harga "${item.name}".`);
    } finally {
      setSavingItemId(null);
    }
  };

  const handleAddNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cost = Number(newItemCost);
    const sell = Number(newItemSell);
    const orig = Number(newItemOriginal);

    const validation = validateAdminPriceUpdate(sell, cost);
    if (!validation.valid || newItemName.trim().length < 2) {
      setPriceNotice(validation.error || 'Nama nominal minimal 2 karakter.');
      return;
    }

    const cleanSlug = newItemName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const id = `${newItemGameId}-${cleanSlug || 'item'}-${Date.now().toString(36).slice(-4)}`;

    setSavingItemId('new');
    try {
      await saveCatalogItem({
        id,
        gameId: newItemGameId,
        name: newItemName.trim(),
        category: newItemCategory,
        costPrice: cost,
        sellingPrice: sell,
        originalPrice: orig,
        isActive: true,
        sortOrder: items.filter((i) => i.gameId === newItemGameId).length + 1,
      });
      await onCatalogUpdated();
      setNewItemName('');
      setShowAddItem(false);
      setPriceNotice(`Nominal baru "${newItemName.trim()}" berhasil ditambahkan ke katalog.`);
    } catch {
      setPriceNotice('Gagal menambahkan nominal baru.');
    } finally {
      setSavingItemId(null);
    }
  };

  const handleDeleteItem = async (item: CatalogItem) => {
    setSavingItemId(item.id);
    try {
      await deleteCatalogItem(item.id);
      await onCatalogUpdated();
      setPriceNotice(`Nominal "${item.name}" dihapus dari database.`);
    } catch {
      setPriceNotice(`Gagal menghapus "${item.name}".`);
    } finally {
      setSavingItemId(null);
    }
  };

  const handleSaveCustomGameRate = async (game: CatalogGame) => {
    const draft = draftCustomRates[game.id];
    if (!draft) return;

    const validation = validateCustomRateUpdate(
      draft.customUnitSellingPrice,
      draft.customUnitCostPrice
    );
    if (!validation.valid) {
      setPriceNotice(validation.error || 'Tarif satuan tidak valid.');
      return;
    }

    setSavingGameRateId(game.id);
    setPriceNotice(null);
    try {
      await saveCatalogGame({
        ...game,
        customEnabled: draft.customEnabled,
        customUnitName: draft.customUnitName.trim() || 'Unit',
        customUnitSellingPrice: draft.customUnitSellingPrice,
        customUnitCostPrice: draft.customUnitCostPrice,
      });
      await onCatalogUpdated();
      setPriceNotice(
        `Tarif angka bebas untuk "${game.name}" diperbarui (${formatRupiah(draft.customUnitSellingPrice)} / ${draft.customUnitName}).`
      );
    } catch {
      setPriceNotice(`Gagal menyimpan tarif angka bebas untuk "${game.name}".`);
    } finally {
      setSavingGameRateId(null);
    }
  };

  const handleOpenOrderDetail = async (ord: OrderRecord) => {
    setSelectedOrderDetail(ord);
    setStatusUpdateTarget(ord.status);
    setStatusNote('');
    setStatusProofSn(ord.deliveryProofSn || '');
    setFulfillNotice(null);
    setSelectedOrderWa('Memuat...');
    try {
      const wa = await getOrderPrivateWhatsapp(ord.invoiceCode);
      setSelectedOrderWa(wa || ord.contactMasked);
    } catch {
      setSelectedOrderWa(ord.contactMasked);
    }
  };

  const handleAdminUpdateOrderStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderDetail) return;
    setFulfillNotice(null);
    if (statusUpdateTarget === 'success' && !statusProofSn.trim()) {
      setFulfillNotice(
        'Masukkan Serial Number (SN) / Nomor Referensi Game asli sebelum menandai Sukses Terkirim.'
      );
      return;
    }
    setIsUpdatingOrder(true);
    try {
      const updated = await updateOrderStatusByAdmin(
        selectedOrderDetail,
        statusUpdateTarget,
        statusNote,
        {
          deliveryProofSn: statusProofSn.trim(),
          fulfillmentProvider: selectedOrderDetail.fulfillmentProvider || 'manual_admin',
        }
      );
      setOrders((prev) =>
        prev.map((o) => (o.invoiceCode === updated.invoiceCode ? updated : o))
      );
      setSelectedOrderDetail(updated);
      setStatusNote('');
      setFulfillNotice('Status & bukti resmi transaksi berhasil diperbarui.');
    } finally {
      setIsUpdatingOrder(false);
    }
  };

  const handleSyncAllDistributorSkus = async () => {
    if (!user) return;
    setIsSyncingSkus(true);
    setPriceNotice(null);
    try {
      const token = await user.getIdToken();
      const syncRes = await syncDistributorSkusForAdmin({ idToken: token, items });
      if (!syncRes.ok || !syncRes.proposals) {
        setPriceNotice(
          syncRes.error || 'Gagal mengambil daftar SKU distributor. Pastikan kunci H2H di Secrets aktif.'
        );
        return;
      }
      if (syncRes.proposals.length === 0) {
        setPriceNotice(
          `Terhubung ke ${syncRes.provider} (${syncRes.totalServicesFetched} produk), namun belum ada nama nominal yang cocok otomatis.`
        );
        return;
      }
      const savedCount = await saveBatchCatalogSkus(items, syncRes.proposals);
      await onCatalogUpdated();
      setPriceNotice(
        `Berhasil menghubungkan ${savedCount} produk dari 20 game dengan SKU asli ${syncRes.provider} (${syncRes.totalServicesFetched} layanan tersedia).`
      );
    } catch {
      setPriceNotice('Gagal menyinkronkan SKU distributor ke database.');
    } finally {
      setIsSyncingSkus(false);
    }
  };

  const handleDispatchViaH2hProvider = async () => {
    if (!selectedOrderDetail || !user) return;
    const matchedItem = items.find((i) => i.id === selectedOrderDetail.itemId);
    const sku = matchedItem?.providerSku?.trim() || '';

    setIsUpdatingOrder(true);
    setFulfillNotice(null);
    try {
      const token = await user.getIdToken();
      const result = await dispatchOfficialFulfillment({
        idToken: token,
        order: selectedOrderDetail,
        providerSku: sku,
      });
      if (!result.ok) {
        setFulfillNotice(result.error || 'Pengiriman lewat API distributor gagal.');
        return;
      }

      const nextStatus = result.orderStatus || 'processing';
      const updated = await updateOrderStatusByAdmin(
        selectedOrderDetail,
        nextStatus,
        result.message,
        {
          deliveryProofSn: result.sn || '',
          fulfillmentProvider: result.provider || 'h2h_provider',
        }
      );
      setOrders((prev) =>
        prev.map((o) => (o.invoiceCode === updated.invoiceCode ? updated : o))
      );
      setSelectedOrderDetail(updated);
      setStatusUpdateTarget(updated.status);
      setStatusProofSn(updated.deliveryProofSn || '');
      setFulfillNotice(
        `Berhasil diteruskan melalui ${result.provider}${result.resolvedSku ? ` (SKU: ${result.resolvedSku})` : ''}. ${result.sn ? `SN: ${result.sn}` : 'Menunggu SN masuk (< 1 menit).'}`
      );
    } catch {
      setFulfillNotice('Gagal menghubungi server pengiriman resmi.');
    } finally {
      setIsUpdatingOrder(false);
    }
  };

  const handleRunDistributorTest = async () => {
    if (!user) return;
    setIsTestingDistributor(true);
    try {
      const token = await user.getIdToken();
      const [testRes, statusRes] = await Promise.all([
        testDistributorConnectionForAdmin(token),
        fetchProviderStatus(token),
      ]);
      setDistributorTest(testRes);
      setProviderStatus(statusRes);
    } finally {
      setIsTestingDistributor(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsNotice(null);

    const trimmedStaticQris = (settingsForm.qrisStaticPayload || '').trim();
    if (trimmedStaticQris) {
      const qrisCheck = validateOfficialQrisString(trimmedStaticQris);
      if (!qrisCheck.valid) {
        setSettingsNotice(`String QRIS tidak valid: ${qrisCheck.error}`);
        return;
      }
    }

    setIsSavingSettings(true);
    try {
      const nextSettings: StoreSettings = {
        ...settingsForm,
        qrisStaticPayload: trimmedStaticQris,
      };
      await saveStoreSettings(nextSettings);
      onSettingsUpdated(nextSettings);
      setSettingsNotice(
        trimmedStaticQris
          ? 'Pengaturan DANA, GoPay, dan QRIS Merchant Resmi berhasil disimpan.'
          : 'Pengaturan Transfer Langsung DANA & GoPay berhasil disimpan (tanpa QRIS sintetis).'
      );
    } catch {
      setSettingsNotice('Gagal menyimpan pengaturan toko.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleTogglePaymentMethod = (code: PaymentMethodCode) => {
    setSettingsForm((prev) => {
      const exists = prev.enabledMethods.includes(code);
      if (exists && prev.enabledMethods.length <= 1) {
        return prev;
      }
      const next = exists
        ? prev.enabledMethods.filter((m) => m !== code)
        : [...prev.enabledMethods, code];
      return { ...prev, enabledMethods: next };
    });
  };

  const handleExportCsv = () => {
    const header = ['Invoice', 'Tanggal', 'Game', 'Nominal', 'UserID', 'Metode', 'Total', 'Modal', 'Status'];
    const rows = filteredOrders.map((o) => [
      o.invoiceCode,
      new Date(o.createdAtMs).toISOString(),
      `"${o.gameName.replace(/"/g, '""')}"`,
      `"${o.itemName.replace(/"/g, '""')}"`,
      `"${o.playerId}${o.serverZone ? ` (${o.serverZone})` : ''}"`,
      o.paymentMethod,
      o.totalAmount,
      o.costPrice,
      o.status,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riwayat-transaksi-alfa-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authReady) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-600">
        Memeriksa sesi admin...
      </main>
    );
  }

  // Unauthenticated or non-admin Login Screen
  if (!isAuthorizedAdmin) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 py-12 lg:py-20">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center mb-5">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Login Khusus Admin Toko
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 mb-6">
            Halaman ini dikunci khusus untuk pemilik toko (<span className="font-mono-tabular text-slate-900">{ADMIN_EMAIL}</span>) untuk mengatur harga, melihat omzet, dan memeriksa riwayat transaksi.
          </p>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoggingIn}
            className="w-full py-3 px-4 text-sm font-semibold text-white bg-sky-600 rounded-xl hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer mb-5 whitespace-nowrap"
          >
            {isLoggingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
          </button>

          <div className="relative flex items-center justify-center my-5">
            <div className="border-t border-slate-200 w-full" />
            <span className="bg-white px-3 text-xs text-slate-400 whitespace-nowrap">
              atau login email &amp; password
            </span>
            <div className="border-t border-slate-200 w-full" />
          </div>

          <form onSubmit={handleEmailPasswordLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-email-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email Admin
              </label>
              <input
                id="admin-email-input"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            <div>
              <label htmlFor="admin-password-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password Admin
              </label>
              <input
                id="admin-password-input"
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Masukkan password admin"
                required
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            {authError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Masuk dengan Email &amp; Password
            </button>
          </form>

          <button
            type="button"
            onClick={onBackToStore}
            className="w-full mt-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            Kembali ke Etalase Toko
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Admin Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <div className="px-3 py-3 border-b border-slate-100 mb-2">
            <p className="text-xs text-slate-500">Admin Terverifikasi</p>
            <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
              {user?.email}
            </p>
          </div>

          {[
            { id: 'overview' as AdminTab, label: 'Ringkasan Bisnis', Icon: LayoutDashboard },
            { id: 'pricing' as AdminTab, label: 'Kelola Harga & Produk', Icon: Tags },
            { id: 'transactions' as AdminTab, label: 'Riwayat Transaksi', Icon: ReceiptText },
            { id: 'settings' as AdminTab, label: 'Pengaturan DANA & QRIS', Icon: Settings },
          ].map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Keluar Admin
            </button>
          </div>
        </aside>

        {/* Main Workspace Viewport */}
        <main className="lg:col-span-9 space-y-6">
          {/* Top Breadcrumb + Action */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl px-6 py-4">
            <div>
              <p className="text-xs text-slate-500">
                Dashboard Admin / {activeTab === 'overview' ? 'Ringkasan' : activeTab === 'pricing' ? 'Kelola Harga' : activeTab === 'transactions' ? 'Riwayat Transaksi' : 'Pengaturan Pembayaran'}
              </p>
              <h1 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                {activeTab === 'overview'
                  ? 'Performa Penjualan & Omzet'
                  : activeTab === 'pricing'
                    ? 'Atur Harga Jual & Nominal Game'
                    : activeTab === 'transactions'
                      ? 'Riwayat Semua Transaksi Masuk'
                      : 'Rekening DANA, GoPay & QRIS Otomatis'}
              </h1>
            </div>

            <button
              type="button"
              onClick={loadAdminOrders}
              disabled={ordersLoading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
              Muat Ulang Data
            </button>
          </div>

          {ordersError && (
            <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {ordersError}
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              {/* Instant < 1 Minute H2H Readiness Banner & Live Business Launch Tester */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-sky-600 shrink-0" />
                      <h2 className="font-display text-sm font-bold text-slate-900">
                        Kesiapan Buka Usaha &amp; Pengiriman Instan (&lt; 1 Menit) Semua Game
                      </h2>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {providerStatus?.liveAutoFulfillment
                        ? `Terhubung ke distributor resmi (${providerStatus.digiflazzConfigured ? 'Digiflazz' : 'VIP Reseller'}) — mode otomatis langsung aktif (< 1 menit untuk MLBB, Free Fire & 20 game). ${
                            items.filter((i) => Boolean(i.providerSku?.trim())).length
                          } dari ${items.length} paket sudah memiliki SKU otomatis.`
                        : 'Tambahkan DIGIFLAZZ_USERNAME & DIGIFLAZZ_API_KEY (atau VIP_RESELLER_API_ID & VIP_RESELLER_API_KEY) di Secrets server agar Mobile Legends, Free Fire, dan seluruh 20 game langsung masuk otomatis dalam hitungan detik tanpa tunggu Admin.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleRunDistributorTest()}
                      disabled={isTestingDistributor}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {isTestingDistributor ? 'Mengetes Koneksi...' : 'Tes Koneksi & Kesiapan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('pricing')}
                      className="px-3.5 py-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100 cursor-pointer whitespace-nowrap"
                    >
                      Kelola SKU ({items.filter((i) => Boolean(i.providerSku?.trim())).length}/{items.length})
                    </button>
                  </div>
                </div>

                {distributorTest && (
                  <div
                    className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                      distributorTest.ok
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        : 'bg-amber-50/70 border-amber-200 text-amber-950'
                    }`}
                  >
                    <p className="font-semibold">
                      {distributorTest.message || distributorTest.error}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1 font-mono-tabular">
                      <div className="p-2.5 rounded-lg bg-white/80 border border-slate-200/80">
                        <span className="text-slate-500 block">1. API Distributor</span>
                        <span className="font-semibold text-slate-900">
                          {distributorTest.readiness.apiConnected
                            ? `Terhubung (${distributorTest.provider})`
                            : 'Belum Terhubung'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white/80 border border-slate-200/80">
                        <span className="text-slate-500 block">2. Saldo Deposit</span>
                        <span className="font-semibold text-slate-900">
                          {distributorTest.readiness.balance !== null
                            ? formatRupiah(distributorTest.readiness.balance)
                            : 'Belum Tersedia'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white/80 border border-slate-200/80">
                        <span className="text-slate-500 block">3. MLBB &amp; Free Fire</span>
                        <span className="font-semibold text-slate-900">
                          {distributorTest.readiness.mlbbCount} MLBB · {distributorTest.readiness.ffCount} FF SKU
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white/80 border border-slate-200/80">
                        <span className="text-slate-500 block">4. Kesiapan 20 Game</span>
                        <span className="font-semibold text-slate-900">
                          {distributorTest.readiness.supportedGamesCount ?? 0} /{' '}
                          {distributorTest.readiness.totalCatalogGames ?? games.length} Game ({distributorTest.readiness.totalServices} SKU)
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Total Omzet Sukses</p>
                  <p className="font-mono-tabular text-xl font-bold text-slate-900 mt-1">
                    {formatRupiah(metrics.grossRevenue)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Estimasi Laba Bersih</p>
                  <p className="font-mono-tabular text-xl font-bold text-emerald-700 mt-1">
                    {formatRupiah(metrics.estimatedProfit)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Transaksi Sukses</p>
                  <p className="font-mono-tabular text-xl font-bold text-slate-900 mt-1">
                    {metrics.successOrders} / {metrics.totalOrders}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Menunggu / Diproses</p>
                  <p className="font-mono-tabular text-xl font-bold text-amber-700 mt-1">
                    {metrics.pendingOrders}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Transaksi Terbaru
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('transactions')}
                    className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                  >
                    Lihat Semua Riwayat
                  </button>
                </div>
                {orders.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">
                    Belum ada transaksi masuk. Pesanan pelanggan akan muncul otomatis di sini.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2 pr-4 font-medium">Invoice</th>
                          <th className="py-2 pr-4 font-medium">Produk</th>
                          <th className="py-2 pr-4 font-medium">Metode</th>
                          <th className="py-2 pr-4 font-medium">Status</th>
                          <th className="py-2 text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {orders.slice(0, 5).map((ord) => {
                          const meta = getOrderStatusMeta(ord.status);
                          return (
                            <tr key={ord.invoiceCode} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-4 font-mono-tabular text-xs font-semibold text-slate-900">
                                {ord.invoiceCode}
                              </td>
                              <td className="py-2.5 pr-4">
                                <span className="font-medium text-slate-900">{ord.gameName}</span>
                                <span className="text-xs text-slate-500 block">{ord.itemName}</span>
                              </td>
                              <td className="py-2.5 pr-4 text-xs text-slate-700">
                                {ord.paymentMethod}
                              </td>
                              <td className="py-2.5 pr-4">
                                <span className={`inline-flex px-2 py-0.5 rounded-md border text-xs font-medium ${meta.toneClass}`}>
                                  {meta.label}
                                </span>
                              </td>
                              <td className="py-2.5 text-right font-mono-tabular font-semibold text-slate-900">
                                {ord.totalAmount === 0 && ord.promoCode
                                  ? 'Rp 0 (GRATIS)'
                                  : formatRupiah(ord.totalAmount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 2: PRICING EDITOR */}
          {activeTab === 'pricing' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Filter game"
                    value={selectedGameFilter}
                    onChange={(e) => setSelectedGameFilter(e.target.value)}
                    className="px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  >
                    <option value="all">Semua Game ({items.length})</option>
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="search"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Cari nominal..."
                    aria-label="Cari nominal"
                    className="px-3.5 py-2 text-sm border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncAllDistributorSkus}
                    disabled={isSyncingSkus}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Zap className="w-4 h-4" />
                    {isSyncingSkus ? 'Menghubungkan SKU...' : 'Auto-Hubungkan SKU 20 Game'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAddItem((prev) => !prev)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-xl hover:bg-sky-700 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Nominal Baru
                  </button>
                </div>
              </div>

              {priceNotice && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs font-medium text-sky-900">
                  {priceNotice}
                </div>
              )}

              {showAddItem && (
                <form
                  onSubmit={handleAddNewItem}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
                >
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Game</label>
                    <select
                      value={newItemGameId}
                      onChange={(e) => setNewItemGameId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {games.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Nominal</label>
                    <input
                      type="text"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder="Contoh: 514 Diamonds"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Modal (Rp)</label>
                    <input
                      type="number"
                      value={newItemCost}
                      onChange={(e) => setNewItemCost(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Harga Jual (Rp)</label>
                    <input
                      type="number"
                      value={newItemSell}
                      onChange={(e) => setNewItemSell(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
                    <select
                      value={newItemCategory}
                      onChange={(e) => setNewItemCategory(e.target.value as ItemCategory)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Diamonds">Diamonds</option>
                      <option value="Membership">Membership</option>
                      <option value="Top Up">Top Up</option>
                      <option value="Voucher">Voucher</option>
                      <option value="Battle Pass">Battle Pass</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Harga Coret (Rp)</label>
                    <input
                      type="number"
                      value={newItemOriginal}
                      onChange={(e) => setNewItemOriginal(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div className="sm:col-span-2 flex gap-2">
                    <button
                      type="submit"
                      disabled={savingItemId === 'new'}
                      className="flex-1 py-2 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                    >
                      Simpan Produk
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddItem(false)}
                      className="py-2 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-3 font-medium">Game &amp; Nominal</th>
                      <th className="py-2.5 px-2 font-medium">SKU Provider</th>
                      <th className="py-2.5 px-2 font-medium">Modal (Rp)</th>
                      <th className="py-2.5 px-2 font-medium">Harga Jual (Rp)</th>
                      <th className="py-2.5 px-2 font-medium">Harga Coret</th>
                      <th className="py-2.5 px-2 font-medium">Laba</th>
                      <th className="py-2.5 px-2 font-medium">Aktif</th>
                      <th className="py-2.5 pl-2 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredItems.map((item) => {
                      const draft = draftPrices[item.id] ?? {
                        costPrice: item.costPrice,
                        sellingPrice: item.sellingPrice,
                        originalPrice: item.originalPrice,
                        isActive: item.isActive,
                        providerSku: item.providerSku || '',
                      };
                      const margin = calculateProfitMargin(draft.sellingPrice, draft.costPrice);
                      const isDirty =
                        draft.costPrice !== item.costPrice ||
                        draft.sellingPrice !== item.sellingPrice ||
                        draft.originalPrice !== item.originalPrice ||
                        draft.isActive !== item.isActive ||
                        draft.providerSku !== (item.providerSku || '');

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-slate-900">{item.name}</p>
                            <p className="text-xs text-slate-500">
                              {gameNameMap.get(item.gameId) || item.gameId}
                            </p>
                          </td>
                          <td className="py-3 px-2">
                            <input
                              type="text"
                              aria-label={`SKU provider ${item.name}`}
                              value={draft.providerSku}
                              placeholder="mis. ml86"
                              onChange={(e) =>
                                handleDraftChange(item.id, 'providerSku', e.target.value)
                              }
                              className="w-24 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular"
                            />
                          </td>
                          <td className="py-3 px-2">
                            <input
                              type="number"
                              aria-label={`Harga modal ${item.name}`}
                              value={draft.costPrice}
                              onChange={(e) =>
                                handleDraftChange(item.id, 'costPrice', Number(e.target.value))
                              }
                              className="w-24 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular"
                            />
                          </td>
                          <td className="py-3 px-2">
                            <input
                              type="number"
                              aria-label={`Harga jual ${item.name}`}
                              value={draft.sellingPrice}
                              onChange={(e) =>
                                handleDraftChange(item.id, 'sellingPrice', Number(e.target.value))
                              }
                              className="w-28 px-2.5 py-1.5 text-xs font-semibold border border-sky-300 bg-sky-50/40 rounded-lg font-mono-tabular text-slate-900"
                            />
                          </td>
                          <td className="py-3 px-2">
                            <input
                              type="number"
                              aria-label={`Harga coret ${item.name}`}
                              value={draft.originalPrice}
                              onChange={(e) =>
                                handleDraftChange(item.id, 'originalPrice', Number(e.target.value))
                              }
                              className="w-24 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular"
                            />
                          </td>
                          <td className="py-3 px-2 font-mono-tabular text-xs">
                            <span className={margin.profit >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                              {formatRupiah(margin.profit)}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {margin.marginPercent}%
                            </span>
                          </td>
                          <td className="py-3 px-2">
                            <input
                              type="checkbox"
                              aria-label={`Aktifkan ${item.name}`}
                              checked={draft.isActive}
                              onChange={(e) =>
                                handleDraftChange(item.id, 'isActive', e.target.checked)
                              }
                              className="w-4 h-4 accent-sky-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-3 pl-2 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveItemPrice(item)}
                              disabled={savingItemId === item.id}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                                isDirty
                                  ? 'bg-sky-600 text-white hover:bg-sky-700'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                            >
                              <Save className="w-3.5 h-3.5" />
                              {savingItemId === item.id ? '...' : 'Simpan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item)}
                              disabled={savingItemId === item.id}
                              className="inline-flex items-center px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              aria-label={`Hapus ${item.name}`}
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pt-6 border-t border-slate-200 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Tarif Nominal Angka Bebas per Game
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Atur harga jual dan modal per 1 satuan (Diamond, UC, Robux, Points, dll) saat pembeli mengetik jumlah angka sendiri.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2 pr-3 font-medium">Game &amp; Satuan</th>
                        <th className="py-2 px-2 font-medium">Modal / Unit (Rp)</th>
                        <th className="py-2 px-2 font-medium">Jual / Unit (Rp)</th>
                        <th className="py-2 px-2 font-medium">Aktif</th>
                        <th className="py-2 pl-2 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {games.map((game) => {
                        const rate = draftCustomRates[game.id] ?? {
                          customEnabled: game.customEnabled !== false,
                          customUnitName: game.customUnitName || 'Unit',
                          customUnitSellingPrice: game.customUnitSellingPrice ?? 200,
                          customUnitCostPrice: game.customUnitCostPrice ?? 175,
                        };
                        return (
                          <tr key={game.id} className="hover:bg-slate-50/70">
                            <td className="py-3 pr-3">
                              <p className="font-semibold text-slate-900">{game.name}</p>
                              <p className="text-xs text-slate-500">{rate.customUnitName}</p>
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                aria-label={`Modal per unit ${game.name}`}
                                value={rate.customUnitCostPrice}
                                onChange={(e) =>
                                  setDraftCustomRates((prev) => ({
                                    ...prev,
                                    [game.id]: {
                                      ...rate,
                                      customUnitCostPrice: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-28 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular"
                              />
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                aria-label={`Harga jual per unit ${game.name}`}
                                value={rate.customUnitSellingPrice}
                                onChange={(e) =>
                                  setDraftCustomRates((prev) => ({
                                    ...prev,
                                    [game.id]: {
                                      ...rate,
                                      customUnitSellingPrice: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-28 px-2.5 py-1.5 text-xs font-semibold border border-sky-300 bg-sky-50/40 rounded-lg font-mono-tabular text-slate-900"
                              />
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="checkbox"
                                aria-label={`Aktifkan angka bebas ${game.name}`}
                                checked={rate.customEnabled}
                                onChange={(e) =>
                                  setDraftCustomRates((prev) => ({
                                    ...prev,
                                    [game.id]: {
                                      ...rate,
                                      customEnabled: e.target.checked,
                                    },
                                  }))
                                }
                                className="w-4 h-4 accent-sky-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-3 pl-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleSaveCustomGameRate(game)}
                                disabled={savingGameRateId === game.id}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                {savingGameRateId === game.id ? '...' : 'Simpan Tarif'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: FULL TRANSACTION HISTORY */}
          {activeTab === 'transactions' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Cari Invoice, User ID, Game..."
                    aria-label="Cari transaksi"
                    className="w-64 px-3.5 py-2 text-sm border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />

                  <select
                    aria-label="Filter status transaksi"
                    value={txStatusFilter}
                    onChange={(e) => setTxStatusFilter(e.target.value as 'all' | OrderStatus)}
                    className="px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                  >
                    <option value="all">Semua Status</option>
                    <option value="pending">Menunggu Pembayaran</option>
                    <option value="paid">Pembayaran Diterima</option>
                    <option value="processing">Memproses Top-Up</option>
                    <option value="success">Sukses Terkirim</option>
                    <option value="failed">Gagal</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredOrders.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Ekspor CSV ({filteredOrders.length})
                </button>
              </div>

              {ordersLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : filteredOrders.length === 0 ? (
                <p className="text-sm text-slate-500 py-10 text-center">
                  Tidak ada transaksi yang cocok dengan filter saat ini.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2.5 pr-3 font-medium">Waktu</th>
                        <th className="py-2.5 pr-3 font-medium">Invoice</th>
                        <th className="py-2.5 pr-3 font-medium">Game &amp; Item</th>
                        <th className="py-2.5 pr-3 font-medium">User ID</th>
                        <th className="py-2.5 pr-3 font-medium">Bayar</th>
                        <th className="py-2.5 pr-3 font-medium">Total</th>
                        <th className="py-2.5 pr-3 font-medium">Status</th>
                        <th className="py-2.5 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredOrders.map((ord) => {
                        const meta = getOrderStatusMeta(ord.status);
                        return (
                          <tr key={ord.invoiceCode} className="hover:bg-slate-50">
                            <td className="py-3 pr-3 text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
                              {new Date(ord.createdAtMs).toLocaleString('id-ID', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </td>
                            <td className="py-3 pr-3 font-mono-tabular text-xs font-semibold text-slate-900">
                              {ord.invoiceCode}
                            </td>
                            <td className="py-3 pr-3">
                              <p className="font-medium text-slate-900">{ord.gameName}</p>
                              <p className="text-xs text-slate-500">{ord.itemName}</p>
                            </td>
                            <td className="py-3 pr-3 font-mono-tabular text-xs text-slate-700">
                              {ord.serverZone ? `${ord.playerId} (${ord.serverZone})` : ord.playerId}
                            </td>
                            <td className="py-3 pr-3 text-xs text-slate-700">
                              {ord.promoCode ? 'Promo Gratis' : ord.paymentMethod}
                            </td>
                            <td className="py-3 pr-3 font-mono-tabular font-semibold text-slate-900">
                              {ord.totalAmount === 0 && ord.promoCode
                                ? 'Rp 0 (GRATIS)'
                                : formatRupiah(ord.totalAmount)}
                            </td>
                            <td className="py-3 pr-3">
                              <span className={`inline-flex px-2.5 py-0.5 rounded-lg border text-xs font-medium ${meta.toneClass}`}>
                                {meta.label}
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleOpenOrderDetail(ord)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 rounded-lg hover:bg-sky-100 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Kelola
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PAYMENT & QRIS SETTINGS */}
          {activeTab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
            >
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">
                    Koneksi Pengiriman Resmi ke Server Game (H2H API)
                  </p>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      providerStatus?.liveAutoFulfillment
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {providerStatus?.liveAutoFulfillment
                      ? 'Terhubung ke Distributor H2H'
                      : 'Mode Verifikasi & Kirim Manual Resmi'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Begitu secret{' '}
                  <span className="font-mono-tabular font-semibold">DIGIFLAZZ_USERNAME</span> &amp;{' '}
                  <span className="font-mono-tabular font-semibold">DIGIFLAZZ_API_KEY</span> (atau{' '}
                  <span className="font-mono-tabular font-semibold">VIP_RESELLER_API_ID</span> &amp;{' '}
                  <span className="font-mono-tabular font-semibold">VIP_RESELLER_API_KEY</span>) terisi dan saldo deposit tersedia, semua 20 game (paket hemat &amp; nominal angka bebas) otomatis diteruskan langsung dalam 5–60 detik setelah konfirmasi bayar tanpa perlu tindakan manual Admin.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {providerStatus?.digiflazzBalance !== null &&
                  providerStatus?.digiflazzBalance !== undefined ? (
                    <p className="text-xs font-semibold text-emerald-700 font-mono-tabular">
                      Saldo Deposit Digiflazz: {formatRupiah(providerStatus.digiflazzBalance)}
                    </p>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Cek koneksi API, saldo deposit, dan ketersediaan SKU MLBB/Free Fire:
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRunDistributorTest()}
                    disabled={isTestingDistributor}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {isTestingDistributor ? 'Mengetes Koneksi...' : 'Tes Koneksi & Kesiapan'}
                  </button>
                </div>
                {distributorTest && (
                  <p
                    className={`text-xs font-medium pt-1 ${
                      distributorTest.ok ? 'text-emerald-700' : 'text-amber-800'
                    }`}
                  >
                    {distributorTest.message || distributorTest.error}
                  </p>
                )}
              </div>

              {settingsNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                  {settingsNotice}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Toko
                  </label>
                  <input
                    type="text"
                    value={settingsForm.storeName}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, storeName: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor Rekening DANA (Tujuan Transfer Langsung)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.danaNumber}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, danaNumber: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Atas Nama DANA
                  </label>
                  <input
                    type="text"
                    value={settingsForm.danaAccountName}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, danaAccountName: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor GoPay (Tujuan Transfer Langsung)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.gopayNumber}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, gopayNumber: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Atas Nama GoPay
                  </label>
                  <input
                    type="text"
                    value={settingsForm.gopayAccountName}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, gopayAccountName: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Merchant QRIS
                  </label>
                  <input
                    type="text"
                    value={settingsForm.qrisMerchantName}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, qrisMerchantName: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    NMID QRIS
                  </label>
                  <input
                    type="text"
                    value={settingsForm.qrisNmid}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, qrisNmid: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kota Merchant QRIS
                  </label>
                  <input
                    type="text"
                    value={settingsForm.qrisMerchantCity}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, qrisMerchantCity: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor WhatsApp Internal Pemilik (Disembunyikan dari Toko Publik)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.whatsappSupport}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, whatsappSupport: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-tabular"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    String QRIS Merchant Resmi (Opsional — DANA Bisnis / GoPay Merchant)
                  </label>
                  <textarea
                    rows={3}
                    value={settingsForm.qrisStaticPayload || ''}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, qrisStaticPayload: e.target.value }))
                    }
                    placeholder="Kosongkan jika menggunakan transfer langsung ke nomor 0895385979529 saja. Jika memiliki QRIS Merchant resmi (diawali 000201...), tempel string QRIS-nya di sini."
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl font-mono-tabular"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Sistem hanya menampilkan kode scan QRIS jika Anda memasukkan string QRIS resmi dari DANA Bisnis / GoPay Merchant agar dana benar-benar masuk ke rekening Anda (tidak pernah menampilkan QRIS palsu).
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.autoProcessEnabled}
                    onChange={(e) =>
                      setSettingsForm((p) => ({
                        ...p,
                        autoProcessEnabled: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-sky-600"
                  />
                  <span className="text-sm font-medium text-slate-900">
                    Aktifkan Pengiriman Otomatis Setelah Pembayaran Terverifikasi
                  </span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-700 mb-3">
                  Metode Pembayaran Aktif di Toko
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PAYMENT_METHODS.map((m) => {
                    const checked = settingsForm.enabledMethods.includes(m.code);
                    return (
                      <label
                        key={m.code}
                        className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleTogglePaymentMethod(m.code)}
                          className="w-4 h-4 accent-sky-600"
                        />
                        <span className="text-xs font-medium text-slate-800">{m.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isSavingSettings}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-sky-600 rounded-xl hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSavingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Pembayaran'}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>

      {/* Order Detail Modal for Admin */}
      {selectedOrderDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detail Transaksi ${selectedOrderDetail.invoiceCode}`}
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs text-slate-500">Kelola Transaksi</p>
                <h2 className="font-mono-tabular text-lg font-bold text-slate-900">
                  {selectedOrderDetail.invoiceCode}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderDetail(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup detail transaksi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Game / Nominal</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {selectedOrderDetail.gameName} · {selectedOrderDetail.itemName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">User ID Tujuan Resmi</dt>
                <dd className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                  {selectedOrderDetail.targetAccountKey ||
                    (selectedOrderDetail.serverZone
                      ? `${selectedOrderDetail.playerId} (${selectedOrderDetail.serverZone})`
                      : selectedOrderDetail.playerId)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Nickname / Verifikasi</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {selectedOrderDetail.playerNickname}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">WhatsApp Pembeli</dt>
                <dd className="font-mono-tabular font-semibold text-sky-700 mt-0.5">
                  {selectedOrderWa}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Total / Profit</dt>
                <dd className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                  {formatRupiah(selectedOrderDetail.totalAmount)} (Laba{' '}
                  {formatRupiah(selectedOrderDetail.itemPrice - selectedOrderDetail.costPrice)})
                </dd>
              </div>
            </dl>

            {providerStatus?.liveAutoFulfillment && selectedOrderDetail.status !== 'success' && (
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2">
                <p className="text-xs font-semibold text-sky-900">
                  Kirim Otomatis via API Distributor Resmi
                </p>
                <button
                  type="button"
                  onClick={handleDispatchViaH2hProvider}
                  disabled={isUpdatingOrder}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  {isUpdatingOrder ? 'Mengirim ke Server Game...' : 'Kirim Langsung ke ID via API H2H'}
                </button>
              </div>
            )}

            {fulfillNotice && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {fulfillNotice}
              </div>
            )}

            <form onSubmit={handleAdminUpdateOrderStatus} className="space-y-3 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ubah Status Transaksi
                </label>
                <select
                  value={statusUpdateTarget}
                  onChange={(e) => setStatusUpdateTarget(e.target.value as OrderStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="pending">Menunggu Pembayaran</option>
                  <option value="paid">Pembayaran Diterima</option>
                  <option value="processing">Memproses Top-Up</option>
                  <option value="success">Sukses Terkirim Resmi</option>
                  <option value="failed">Gagal / Dibatalkan</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Serial Number (SN) / Kode Voucher Resmi {statusUpdateTarget === 'success' ? '*' : '(Opsional)'}
                </label>
                <input
                  type="text"
                  value={statusProofSn}
                  onChange={(e) => setStatusProofSn(e.target.value)}
                  placeholder="Contoh: SN-MLBB-882910394 / Kode Voucher"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Pengiriman (Opsional)
                </label>
                <input
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Contoh: Mutasi DANA masuk, top-up resmi dikirim"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={isUpdatingOrder}
                className="w-full py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 cursor-pointer"
              >
                {isUpdatingOrder ? 'Menyimpan...' : 'Perbarui Status Transaksi'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
