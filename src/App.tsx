import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  ClipboardPaste,
  FileText,
  Link2,
  Menu,
  MessageCircle,
  Moon,
  PackageCheck,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  calcOrderTotal,
  type CatalogProduct,
  type MsgLang,
  type NavView,
  type Order,
  type OrderStatus,
  type ShopSettings,
  type TemplateKey,
  type TemplateStore,
  type UiLang,
} from './types';
import { DEFAULT_TEMPLATES } from './lib/templates';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  createCloudOrder,
  deleteCloudOrder,
  deleteIncomingOrder,
  deleteOrderConfirmation,
  ensureOrderConfirmation,
  ensureStoreHook,
  fetchUserOrders,
  fetchUserShopConfig,
  fetchUserTemplates,
  markCloudOrderMessaged,
  saveUserShopConfig,
  saveUserTemplate,
  subscribeIncomingOrders,
  subscribeOwnerConfirmations,
  syncOrderConfirmationStatus,
  updateCloudOrder,
  updateCloudOrderStatus,
  type CustomerReviewRecord,
} from './lib/firestoreStore';
import { escapeCsvCell, playNewOrderSound } from './lib/regions';
import { getTodayIso, t } from './lib/i18n';
import type { ParsedOrderDraft } from './lib/parser';
import { OrdersDashboard } from './components/OrdersDashboard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const WhatsAppDrawer = lazy(() =>
  import('./components/WhatsAppDrawer').then((m) => ({ default: m.WhatsAppDrawer }))
);
const OrderModal = lazy(() =>
  import('./components/OrderModal').then((m) => ({ default: m.OrderModal }))
);
const SlipModal = lazy(() =>
  import('./components/SlipModal').then((m) => ({ default: m.SlipModal }))
);
const PasteParser = lazy(() =>
  import('./components/PasteParser').then((m) => ({ default: m.PasteParser }))
);
const TemplatesView = lazy(() =>
  import('./components/TemplatesView').then((m) => ({ default: m.TemplatesView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const CustomerConfirmView = lazy(() =>
  import('./components/CustomerConfirmView').then((m) => ({ default: m.CustomerConfirmView }))
);
const PublicOrderForm = lazy(() =>
  import('./components/PublicOrderForm').then((m) => ({ default: m.PublicOrderForm }))
);
const IntegrationsView = lazy(() =>
  import('./components/IntegrationsView').then((m) => ({ default: m.IntegrationsView }))
);
const ProductsView = lazy(() =>
  import('./components/ProductsView').then((m) => ({ default: m.ProductsView }))
);
const AnalyticsView = lazy(() =>
  import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const CustomersView = lazy(() =>
  import('./components/CustomersView').then((m) => ({ default: m.CustomersView }))
);

function ViewFallback() {
  return (
    <div className="py-16 flex items-center justify-center">
      <div className="w-6 h-6 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
    </div>
  );
}

const THEME_KEY = 'wa_order_theme';
const SOUND_KEY = 'wa_order_sound';
const LAST_UID_KEY = 'wa_order_last_uid';
const CACHE_PREFIX = 'wa_order_cache_';

function readCachedWorkspace(uid: string): {
  settings?: ShopSettings;
  orders?: Order[];
  templates?: TemplateStore;
} | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}`);
    return raw ? (JSON.parse(raw) as { settings?: ShopSettings; orders?: Order[]; templates?: TemplateStore }) : null;
  } catch {
    return null;
  }
}

function writeCachedWorkspace(
  uid: string,
  settings: ShopSettings,
  orders: Order[],
  templates: TemplateStore
) {
  try {
    localStorage.setItem(LAST_UID_KEY, uid);
    localStorage.setItem(
      `${CACHE_PREFIX}${uid}`,
      JSON.stringify({ settings, orders, templates })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearCachedWorkspace(uid?: string) {
  try {
    if (uid) localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
    localStorage.removeItem(LAST_UID_KEY);
  } catch {
    // Ignore storage errors
  }
}

function cloneDefaultTemplates(): TemplateStore {
  return {
    confirmation: { ...DEFAULT_TEMPLATES.confirmation },
    reminder: { ...DEFAULT_TEMPLATES.reminder },
    dispatched: { ...DEFAULT_TEMPLATES.dispatched },
    out_for_delivery: { ...DEFAULT_TEMPLATES.out_for_delivery },
    delivered: { ...DEFAULT_TEMPLATES.delivered },
    cancelled: { ...DEFAULT_TEMPLATES.cancelled },
  };
}

export default function App() {
  const [confirmToken] = useState<string | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('confirm');
    return raw && /^[a-zA-Z0-9_-]{20,64}$/.test(raw) ? raw : null;
  });

  const [trackToken] = useState<string | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('track');
    return raw && /^[a-zA-Z0-9_-]{20,64}$/.test(raw) ? raw : null;
  });

  const [orderHookKey] = useState<string | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('order');
    return raw && /^wh_[a-f0-9]{32}$/.test(raw) ? raw : null;
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const soundEnabledRef = useRef(soundEnabled);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const ordersRef = useRef<Order[]>([]);
  const syncedConfirmKeysRef = useRef<Set<string>>(new Set());
  const importedIncomingIdsRef = useRef<Set<string>>(new Set());

  const [cachedUid] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_UID_KEY);
    } catch {
      return null;
    }
  });
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState<NavView>('orders');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const uiLang: UiLang = 'en';

  const [dark, setDark] = useState<boolean>(() => {
    return localStorage.getItem(THEME_KEY) === 'dark';
  });

  const [settings, setSettings] = useState<ShopSettings>(() => {
    const cached = cachedUid ? readCachedWorkspace(cachedUid) : null;
    return cached?.settings || DEFAULT_SETTINGS;
  });
  const [orders, setOrders] = useState<Order[]>(() => {
    const cached = cachedUid ? readCachedWorkspace(cachedUid) : null;
    return Array.isArray(cached?.orders) ? cached.orders : [];
  });
  const [templates, setTemplates] = useState<TemplateStore>(() => {
    const cached = cachedUid ? readCachedWorkspace(cachedUid) : null;
    return cached?.templates || cloneDefaultTemplates();
  });

  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [prefillDraft, setPrefillDraft] = useState<ParsedOrderDraft | null>(null);

  const [waOrder, setWaOrder] = useState<Order | null>(null);
  const [waTemplate, setWaTemplate] = useState<TemplateKey>('confirmation');
  const [slipOrders, setSlipOrders] = useState<Order[]>([]);
  const [reviews, setReviews] = useState<CustomerReviewRecord[]>([]);

  const [toast, setToast] = useState<string | null>(null);
  const [toastOrder, setToastOrder] = useState<Order | null>(null);

  const notify = (msg: string, actionOrder?: Order) => {
    setToast(msg);
    setToastOrder(actionOrder || null);
    setTimeout(() => {
      setToast((prev) => {
        if (prev === msg) {
          setToastOrder(null);
          return null;
        }
        return prev;
      });
    }, actionOrder ? 8000 : 2600);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'parser') {
      setView('parser');
    } else if (params.get('action') === 'new-order') {
      setOrderModalOpen(true);
    }
  }, []);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    try {
      localStorage.setItem(SOUND_KEY, soundEnabled ? 'on' : 'off');
    } catch {
      // Ignore storage errors
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (confirmToken || trackToken || orderHookKey) return;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, [confirmToken, trackToken, orderHookKey]);

  const loadUserData = async (uid: string, showToast = false) => {
    setRefreshing(true);
    try {
      const [cfg, loadedOrders, loadedTemplates] = await Promise.all([
        fetchUserShopConfig(uid),
        fetchUserOrders(uid),
        fetchUserTemplates(uid),
      ]);
      setSettings(cfg);
      setOrders(loadedOrders);
      setTemplates(loadedTemplates);
      writeCachedWorkspace(uid, cfg, loadedOrders, loadedTemplates);
      if (showToast) {
        notify('Orders refreshed.');
      }
    } catch (err) {
      console.error(err);
      if (showToast) {
        notify('Could not refresh data. Please try again.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      clearCachedWorkspace(cachedUid || undefined);
      setOrders([]);
      setSettings(DEFAULT_SETTINGS);
      setTemplates(cloneDefaultTemplates());
      return;
    }

    const cached = readCachedWorkspace(user.uid);
    if (cached) {
      if (cached.settings) setSettings(cached.settings);
      if (Array.isArray(cached.orders)) setOrders(cached.orders);
      if (cached.templates) setTemplates(cached.templates);
    }

    void loadUserData(user.uid, false);
  }, [authReady, user]);

  useEffect(() => {
    if (user) {
      writeCachedWorkspace(user.uid, settings, orders, templates);
    }
  }, [user, settings, orders, templates]);

  // Live auto-confirmation sync & customer review feed
  useEffect(() => {
    if (confirmToken || trackToken || orderHookKey || !authReady || !user) return;
    const unsub = subscribeOwnerConfirmations(
      user.uid,
      (responses) => {
        for (const resp of responses) {
          const current = ordersRef.current.find((o) => o.id === resp.orderId);
          if (!current) continue;
          if (current.status !== 'pending' && current.status !== 'sent') continue;
          const syncKey = `${resp.token}:${resp.status}`;
          if (syncedConfirmKeysRef.current.has(syncKey)) continue;
          syncedConfirmKeysRef.current.add(syncKey);

          const nextHistory = { ...(current.statusHistory || {}), [resp.status]: Date.now() };
          setOrders((prev) =>
            prev.map((o) =>
              o.id === resp.orderId
                ? { ...o, status: resp.status, statusHistory: nextHistory }
                : o
            )
          );
          setWaOrder((prev) =>
            prev && prev.id === resp.orderId
              ? { ...prev, status: resp.status, statusHistory: nextHistory }
              : prev
          );
          void updateCloudOrderStatus(user.uid, resp.orderId, resp.status, nextHistory);
          notify(
            resp.status === 'confirmed'
              ? `Order #${current.orderNumber} confirmed by customer.`
              : `Order #${current.orderNumber} cancelled by customer.`
          );
        }
      },
      (loadedReviews) => setReviews(loadedReviews)
    );
    return unsub;
  }, [confirmToken, trackToken, orderHookKey, authReady, user]);

  // Live incoming website & public order form sync
  useEffect(() => {
    if (confirmToken || trackToken || orderHookKey || !authReady || !user) return;
    const unsub = subscribeIncomingOrders(user.uid, (incomingList) => {
      for (const inc of incomingList) {
        if (importedIncomingIdsRef.current.has(inc.id)) continue;
        importedIncomingIdsRef.current.add(inc.id);

        const sourceTag =
          inc.source === 'shopify'
            ? '[Shopify]'
            : inc.source === 'woocommerce'
            ? '[WooCommerce]'
            : inc.source === 'form'
            ? '[Order Form]'
            : inc.source === 'test'
            ? '[Test Order]'
            : '[Website]';

        const newOrder: Order = {
          id: `ord_${inc.id}`,
          orderNumber: inc.orderNumber || `WEB-${Date.now().toString().slice(-5)}`,
          customerName: inc.customerName,
          phone: inc.phone,
          city: inc.city,
          address: inc.address,
          items: inc.items.length > 0 ? inc.items : [{ id: 'it_1', name: 'Order Item', qty: 1, price: 0 }],
          deliveryFee: inc.deliveryFee,
          discount: inc.discount,
          promoCode: inc.promoCode,
          paymentMethod: inc.paymentMethod,
          paymentStatus: inc.paymentMethod === 'Paid Online' ? 'Paid' : 'Unpaid',
          status: 'pending',
          statusHistory: { pending: inc.createdAt || Date.now() },
          courier: '',
          trackingNumber: '',
          notes: inc.notes ? `${sourceTag} ${inc.notes}` : sourceTag,
          date: getTodayIso(),
          createdAt: inc.createdAt || Date.now(),
        };

        setOrders((prev) =>
          prev.some((o) => o.id === newOrder.id) ? prev : [newOrder, ...prev]
        );
        void createCloudOrder(user.uid, newOrder).then(() => deleteIncomingOrder(inc.id));
        if (soundEnabledRef.current) {
          playNewOrderSound();
        }
        notify(`New ${sourceTag.slice(1, -1)} order #${newOrder.orderNumber} received.`, newOrder);
      }
    });
    return unsub;
  }, [confirmToken, trackToken, orderHookKey, authReady, user]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed')) {
        setAuthError(t(uiLang, 'Could not sign in with Google. Please try again.', 'Google login nahi ho saka. Dobara koshish karain.'));
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSaveOrder = async (order: Order, isNew: boolean, openWhatsApp: boolean) => {
    if (!user) return;
    setOrderModalOpen(false);
    setEditingOrder(null);
    setPrefillDraft(null);

    if (isNew) {
      setOrders((prev) => [order, ...prev]);
      const nextSettings = { ...settings, nextOrderSeq: settings.nextOrderSeq + 1 };
      setSettings(nextSettings);
      await createCloudOrder(user.uid, order);
      await saveUserShopConfig(user.uid, nextSettings);
      notify(t(uiLang, `Order #${order.orderNumber} saved.`, `Order #${order.orderNumber} mehfooz ho gaya.`));
    } else {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
      await Promise.all([
        updateCloudOrder(user.uid, order),
        syncOrderConfirmationStatus(
          order.confirmToken,
          order.status,
          order.courier,
          order.trackingNumber,
          order.statusHistory
        ),
      ]);
      notify(t(uiLang, `Order #${order.orderNumber} updated.`, `Order #${order.orderNumber} update ho gaya.`));
    }

    if (openWhatsApp) {
      setWaOrder(order);
      setWaTemplate('confirmation');
    } else {
      setView('orders');
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!user) return;
    const target = orders.find((o) => o.id === orderId);
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    await Promise.all([
      deleteCloudOrder(user.uid, orderId),
      deleteOrderConfirmation(target?.confirmToken),
    ]);
    notify(t(uiLang, 'Order deleted.', 'Order delete ho gaya.'));
  };

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    if (!user) return;
    const target = orders.find((o) => o.id === orderId);
    const nextHistory = { ...(target?.statusHistory || {}), [status]: Date.now() };
    if (!nextHistory.pending && target?.createdAt) {
      nextHistory.pending = target.createdAt;
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status, statusHistory: nextHistory } : o))
    );
    setWaOrder((prev) =>
      prev && prev.id === orderId ? { ...prev, status, statusHistory: nextHistory } : prev
    );
    await Promise.all([
      updateCloudOrderStatus(user.uid, orderId, status, nextHistory),
      syncOrderConfirmationStatus(
        target?.confirmToken,
        status,
        target?.courier,
        target?.trackingNumber,
        nextHistory
      ),
    ]);
  };

  const handleBulkStatusChange = async (orderIds: string[], status: OrderStatus) => {
    if (!user || orderIds.length === 0) return;
    const now = Date.now();
    const idSet = new Set(orderIds);
    const targets = orders.filter((o) => idSet.has(o.id));
    setOrders((prev) =>
      prev.map((o) =>
        idSet.has(o.id)
          ? {
              ...o,
              status,
              statusHistory: { ...(o.statusHistory || {}), [status]: now },
            }
          : o
      )
    );
    await Promise.all(
      targets.flatMap((target) => {
        const nextHistory = { ...(target.statusHistory || {}), [status]: now };
        if (!nextHistory.pending && target.createdAt) nextHistory.pending = target.createdAt;
        return [
          updateCloudOrderStatus(user.uid, target.id, status, nextHistory),
          syncOrderConfirmationStatus(
            target.confirmToken,
            status,
            target.courier,
            target.trackingNumber,
            nextHistory
          ),
        ];
      })
    );
    notify(`${targets.length} order${targets.length === 1 ? '' : 's'} marked ${status}.`);
  };

  const handleCopyTrackingLink = async (order: Order) => {
    if (!user) return;
    try {
      const { token, trackUrl, created } = await ensureOrderConfirmation(user.uid, order, settings);
      if (created) handleConfirmTokenReady(order.id, token);
      await navigator.clipboard.writeText(trackUrl);
      notify(`Tracking link copied for #${order.orderNumber}.`);
    } catch {
      notify('Could not copy tracking link.');
    }
  };

  const handleConfirmTokenReady = (orderId: string, token: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, confirmToken: token } : o))
    );
    setWaOrder((prev) =>
      prev && prev.id === orderId ? { ...prev, confirmToken: token } : prev
    );
  };

  const handleMarkMessaged = async (orderId: string) => {
    if (!user) return;
    const now = Date.now();
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, lastMessagedAt: now } : o)));
    await markCloudOrderMessaged(user.uid, orderId, now);
  };

  const handleSaveTemplate = async (key: TemplateKey, values: Record<MsgLang, string>) => {
    if (!user) return;
    setTemplates((prev) => ({ ...prev, [key]: values }));
    await saveUserTemplate(user.uid, key, values);
    notify(t(uiLang, 'Template saved.', 'Template save ho gaya.'));
  };

  const handleSaveSettings = async (next: ShopSettings) => {
    if (!user) return;
    const merged: ShopSettings = {
      ...next,
      products: next.products ?? settings.products ?? [],
      webhookKey: next.webhookKey || settings.webhookKey,
    };
    setSettings(merged);
    await saveUserShopConfig(user.uid, merged);
    if (merged.webhookKey) {
      await ensureStoreHook(user.uid, merged).catch(() => {});
    }
    notify(t(uiLang, 'Settings saved.', 'Settings save ho gayin.'));
  };

  const handleSaveProducts = async (products: CatalogProduct[]) => {
    if (!user) return;
    const merged: ShopSettings = { ...settings, products };
    setSettings(merged);
    await saveUserShopConfig(user.uid, merged);
    if (merged.webhookKey) {
      await ensureStoreHook(user.uid, merged).catch(() => {});
    }
  };

  const handleLoadSamples = async () => {
    if (!user) return;
    const today = getTodayIso();
    const baseSeq = settings.nextOrderSeq;
    const isLowUnit =
      settings.currency === 'USD' ||
      settings.currency === 'GBP' ||
      settings.currency === 'EUR';
    const scale = isLowUnit ? 1 : settings.currency === 'AED' || settings.currency === 'SAR' ? 4 : settings.currency === 'INR' ? 85 : 280;

    const samplesByRegion: Record<
      string,
      { names: [string, string, string]; phones: [string, string, string]; cities: [string, string, string]; addresses: [string, string, string]; couriers: [string, string] }
    > = {
      PKR: {
        names: ['Ayesha Khan', 'Usman Siddiqui', 'Hina Malik'],
        phones: ['0300-4521890', '0321-7782341', '0333-9012456'],
        cities: ['Lahore', 'Karachi', 'Islamabad'],
        addresses: ['House 14, Street 6, Gulberg III', 'Flat 3B, Block 5, Clifton', 'House 22, Street 11, Sector F-10/2'],
        couriers: ['TCS', 'PostEx'],
      },
      INR: {
        names: ['Priya Sharma', 'Rohan Verma', 'Ananya Patel'],
        phones: ['98765 43210', '98201 55432', '99102 77890'],
        cities: ['Mumbai', 'Bengaluru', 'Delhi'],
        addresses: ['Flat 402, Sea View Residency, Bandra', 'No. 18, 4th Cross, Indiranagar', 'B-12, Green Park Extension'],
        couriers: ['Delhivery', 'Blue Dart'],
      },
      AED: {
        names: ['Fatima Al-Mansoor', 'Omar Hassan', 'Lina Khoury'],
        phones: ['050 123 4567', '055 987 6543', '052 441 8890'],
        cities: ['Dubai', 'Abu Dhabi', 'Sharjah'],
        addresses: ['Building 4, Marina Walk', 'Villa 12, Al Mushrif', 'Flat 7B, Al Majaz 2'],
        couriers: ['Aramex', 'DHL'],
      },
      SAR: {
        names: ['Abdullah Al-Harbi', 'Noura Al-Qahtani', 'Khalid Mansour'],
        phones: ['055 123 4567', '050 765 4321', '054 221 9087'],
        cities: ['Riyadh', 'Jeddah', 'Dammam'],
        addresses: ['District Al Olaya, Street 14', 'Al Rawdah, Building 22', 'Al Faisaliyah, Villa 9'],
        couriers: ['SMSA', 'Aramex'],
      },
      GBP: {
        names: ['Amelia Patel', 'Oliver Grant', 'Sophie Clarke'],
        phones: ['07700 900123', '07700 900456', '07700 900789'],
        cities: ['London', 'Manchester', 'Birmingham'],
        addresses: ['221 Baker Street, Flat 2', '14 Deansgate Road, M3 4BG', '8 Colmore Row, B3 2BJ'],
        couriers: ['Royal Mail', 'DPD'],
      },
      EUR: {
        names: ['Sofia Martinez', 'Lukas Weber', 'Emma Laurent'],
        phones: ['+34 612 345 678', '+49 151 23456789', '+33 6 12 34 56 78'],
        cities: ['Madrid', 'Berlin', 'Paris'],
        addresses: ['Calle Mayor 18, 28013', 'Friedrichstr. 42, 10117', '15 Rue de Rivoli, 75004'],
        couriers: ['DHL', 'DPD'],
      },
      USD: {
        names: ['Jordan Smith', 'Maya Rodriguez', 'Liam Chen'],
        phones: ['+1 555 234 5678', '+1 555 876 5432', '+1 555 345 6789'],
        cities: ['New York', 'Austin', 'Los Angeles'],
        addresses: ['245 Mercer St, Apt 4B', '1100 Congress Ave, Ste 300', '842 Sunset Blvd, Unit 12'],
        couriers: ['UPS', 'FedEx'],
      },
    };
    const r = samplesByRegion[settings.currency] || samplesByRegion.USD;

    const samples: Order[] = [
      {
        id: `ord_sample_${Date.now()}_1`,
        orderNumber: `${settings.orderPrefix}${baseSeq}`,
        customerName: r.names[0],
        phone: r.phones[0],
        city: r.cities[0],
        address: r.addresses[0],
        items: [{ id: 'it_s1', name: 'Classic Cotton Hoodie (M)', qty: 1, price: Math.round(45 * scale) }],
        deliveryFee: settings.defaultDeliveryFee,
        discount: 0,
        paymentMethod: 'COD',
        paymentStatus: 'Unpaid',
        status: 'pending',
        courier: '',
        trackingNumber: '',
        notes: 'Call before delivery',
        date: today,
        createdAt: Date.now() - 3600000,
      },
      {
        id: `ord_sample_${Date.now()}_2`,
        orderNumber: `${settings.orderPrefix}${baseSeq + 1}`,
        customerName: r.names[1],
        phone: r.phones[1],
        city: r.cities[1],
        address: r.addresses[1],
        items: [{ id: 'it_s2', name: 'Leather Crossbody Bag', qty: 2, price: Math.round(35 * scale) }],
        deliveryFee: settings.defaultDeliveryFee,
        discount: Math.round(5 * scale),
        paymentMethod: 'COD',
        paymentStatus: 'Unpaid',
        status: 'confirmed',
        courier: r.couriers[0],
        trackingNumber: 'TRK-77412980',
        notes: '',
        date: today,
        createdAt: Date.now() - 7200000,
      },
      {
        id: `ord_sample_${Date.now()}_3`,
        orderNumber: `${settings.orderPrefix}${baseSeq + 2}`,
        customerName: r.names[2],
        phone: r.phones[2],
        city: r.cities[2],
        address: r.addresses[2],
        items: [{ id: 'it_s3', name: 'Everyday Canvas Tote', qty: 1, price: Math.round(29 * scale) }],
        deliveryFee: 0,
        discount: 0,
        paymentMethod: 'Paid Online',
        paymentStatus: 'Paid',
        status: 'dispatched',
        courier: r.couriers[1],
        trackingNumber: 'PKG-8840213',
        notes: 'Gift wrap requested',
        date: today,
        createdAt: Date.now() - 10800000,
      },
    ];
    setOrders(samples);
    const nextSettings = { ...settings, nextOrderSeq: baseSeq + 3 };
    setSettings(nextSettings);
    await Promise.all([
      ...samples.map((s) => createCloudOrder(user.uid, s)),
      saveUserShopConfig(user.uid, nextSettings),
    ]);
    notify(t(uiLang, '3 sample orders added.', '3 sample orders add ho gaye.'));
  };

  const handleExportCsv = () => {
    if (orders.length === 0) {
      notify(t(uiLang, 'No orders to export yet.', 'Export karne ke liye koi order nahi.'));
      return;
    }
    const headers = [
      'Order #',
      'Date',
      'Customer',
      'Phone',
      'City',
      'Address',
      'Items',
      `Total (${settings.currency})`,
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Courier',
      'Tracking #',
    ];
    const rows = orders.map((o) => [
      escapeCsvCell(o.orderNumber),
      escapeCsvCell(o.date),
      escapeCsvCell(o.customerName),
      escapeCsvCell(o.phone),
      escapeCsvCell(o.city),
      escapeCsvCell(o.address),
      escapeCsvCell(o.items.map((i) => `${i.qty}x ${i.name}`).join('; ')),
      escapeCsvCell(calcOrderTotal(o)),
      escapeCsvCell(o.paymentMethod),
      escapeCsvCell(o.paymentStatus),
      escapeCsvCell(o.status),
      escapeCsvCell(o.courier),
      escapeCsvCell(o.trackingNumber),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whatsapp-orders-${getTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(t(uiLang, 'CSV downloaded.', 'CSV download ho gayi.'));
  };

  const handleExportBackup = () => {
    const payload = JSON.stringify({ settings, orders, templates }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whatsapp-order-backup-${getTodayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(t(uiLang, 'Backup downloaded.', 'Backup download ho gaya.'));
  };

  if (confirmToken) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B0F14]" />}>
        <CustomerConfirmView token={confirmToken} mode="confirm" />
      </Suspense>
    );
  }

  if (trackToken) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B0F14]" />}>
        <CustomerConfirmView token={trackToken} mode="track" />
      </Suspense>
    );
  }

  if (orderHookKey) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B0F14]" />}>
        <PublicOrderForm hookKey={orderHookKey} />
      </Suspense>
    );
  }

  // Sign-In Screen (only shown when signed out and not expecting a returning cached session)
  if (!user && !( !authReady && cachedUid )) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B0F14] flex flex-col">
        <header className="px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820]">
          <span className="font-display font-semibold text-base text-slate-900 dark:text-slate-100 whitespace-nowrap">
            WhatsApp Order Confirmation
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-12 sm:py-16 space-y-16">
          {/* Hero */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-10 items-center">
            <div className="md:col-span-7 space-y-5">
              <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
                <MessageCircle className="w-5 h-5" />
              </div>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance leading-tight">
                Confirm COD &amp; online orders on WhatsApp in one tap.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Built for online sellers worldwide. Paste customer DMs or connect your store, send multilingual WhatsApp confirmations with live tracking links, collect customer reviews, and print 4×6 thermal shipping labels — free.
              </p>

              <div className="pt-2 space-y-3">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span>{signingIn ? 'Signing in...' : 'Continue with Google — Free'}</span>
                </button>
                {authError && (
                  <p className="text-xs text-red-700 dark:text-red-400">{authError}</p>
                )}
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your orders and customer numbers remain strictly private to your account.
                </p>
              </div>
            </div>

            <div className="md:col-span-5 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Sample WhatsApp Confirmation
              </p>
              <div className="p-4 rounded-xl bg-[#ECFDF5] dark:bg-[#0D1E18] border border-emerald-200 dark:border-emerald-900/60 text-xs leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                {`Hello Jordan Smith,
Thank you for ordering from *My Online Store*!

*Order Summary (#ORD-1001)*
• 1× Classic Cotton Hoodie (M) — $49

Subtotal: $49
Delivery: $5
*Total (COD): $54*

*Shipping Address:*
245 Mercer St, Apt 4B, New York

Please reply *YES* to confirm your order and address so we can dispatch your parcel right away. Thank you!`}
              </div>
            </div>
          </section>

          {/* Global Support Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-4 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5">
              <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                30+
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Countries &amp; dial codes supported
              </p>
            </div>
            <div className="p-5">
              <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                7
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Currencies (USD, EUR, GBP, AED, SAR, INR, PKR)
              </p>
            </div>
            <div className="p-5">
              <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                6
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Message languages (EN, AR, HI, ES, UR)
              </p>
            </div>
            <div className="p-5">
              <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">
                30+
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Global courier tracking links
              </p>
            </div>
          </section>

          {/* How It Works */}
          <section className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                How it works
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Start confirming orders and cutting fake COD returns in under 2 minutes.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  step: '01',
                  title: 'Add, paste, or receive orders',
                  body: 'Create orders manually, paste raw Instagram/WhatsApp DMs, share your mini-store link, or connect Shopify & WooCommerce webhooks.',
                },
                {
                  step: '02',
                  title: 'Send 1-tap WhatsApp confirmations',
                  body: 'Share localized confirmation messages in English, Arabic, Hindi, Spanish, or Urdu with an automatic live status tracking link.',
                },
                {
                  step: '03',
                  title: 'Pack, print 4×6 labels & track',
                  body: 'Update statuses in bulk, save crisp PNG or printable 4×6 thermal shipping labels, and collect verified post-delivery star reviews.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
                >
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {item.step}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* FAQ (SEO-Friendly) */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Frequently asked questions
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  q: 'Which countries and currencies work?',
                  a: 'Sellers worldwide can use USD, EUR, GBP, AED, SAR, INR, or PKR with 30+ country dial codes and automatic region detection.',
                },
                {
                  q: 'Can I print 4×6 thermal shipping labels?',
                  a: 'Yes. Print single or batch 4×6 thermal labels directly, save them as high-resolution PNG images, or send order slips straight to WhatsApp.',
                },
                {
                  q: 'Do customers see live order tracking?',
                  a: 'Every order includes a private tracking link that updates in real time as you move from Confirmed to Packed, Dispatched, and Delivered.',
                },
                {
                  q: 'Is my customer data private?',
                  a: 'Yes. Your orders, phone numbers, and analytics are strictly isolated to your authenticated Google account.',
                },
              ].map((faq) => (
                <div
                  key={faq.q}
                  className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5"
                >
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {faq.q}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {faq.a}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </main>

        <footer className="px-6 py-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
          <span>WhatsApp Order Confirmation</span>
          <span aria-hidden="true">·</span>
          <a
            href="/templates.html"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
          >
            Free Templates
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="/reduce-cod-returns.html"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
          >
            Reduce Fake COD
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="/shipping-label-guide.html"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
          >
            4×6 Label Guide
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="/privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
          >
            Privacy Policy
          </a>
        </footer>

        <OfflineIndicator />
      </div>
    );
  }

  const navItems: { id: NavView; icon: typeof PackageCheck; en: string; ur: string }[] = [
    { id: 'orders', icon: PackageCheck, en: 'Orders', ur: 'Tamam Orders' },
    { id: 'reports', icon: BarChart3, en: 'Reports', ur: 'Reports' },
    { id: 'customers', icon: Users, en: 'Customers', ur: 'Customers' },
    { id: 'products', icon: ShoppingBag, en: 'Products', ur: 'Products' },
    { id: 'parser', icon: ClipboardPaste, en: 'Paste Order', ur: 'Paste Order' },
    { id: 'templates', icon: FileText, en: 'Templates', ur: 'Templates' },
    { id: 'connect', icon: Link2, en: 'Connect', ur: 'Connect' },
    { id: 'settings', icon: Settings, en: 'Settings', ur: 'Settings' },
  ];

  const activeNavMeta = navItems.find((n) => n.id === view)!;

  return (
    <div className="min-h-screen flex bg-[#F6F8F7] dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[264px] shrink-0 bg-white dark:bg-[#111820] border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col flex-1 min-h-0">
          <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <button
              onClick={() => {
                setView('orders');
                setMobileMenuOpen(false);
              }}
              className="text-left font-display font-semibold text-sm text-slate-900 dark:text-slate-100 leading-tight"
            >
              WhatsApp Order Confirmation
            </button>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="lg:hidden p-1.5 text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t(uiLang, item.en, item.ur)}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Controls */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <PWAInstallButton variant="solid" className="w-full py-2" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 px-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {settings.shopName}
              </div>
              <a
                href="/privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400"
              >
                Privacy Policy
              </a>
            </div>
            <button
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-white/95 dark:bg-[#111820]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">{settings.shopName}</span>
              <span className="hidden sm:inline mx-2">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {t(uiLang, activeNavMeta.en, activeNavMeta.ur)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!user || refreshing}
              onClick={() => user && void loadUserData(user.uid, true)}
              title="Refresh orders"
              aria-label="Refresh orders"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              onClick={() => {
                setEditingOrder(null);
                setPrefillDraft(null);
                setOrderModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(uiLang, 'New Order', 'Naya Order')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6 sm:px-8 sm:py-8">
          {view === 'orders' ? (
            <OrdersDashboard
              uiLang={uiLang}
              orders={orders}
              reviews={reviews}
              settings={settings}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onNewOrder={() => {
                setEditingOrder(null);
                setPrefillDraft(null);
                setOrderModalOpen(true);
              }}
              onOpenParser={() => setView('parser')}
              onOpenSettings={() => setView('settings')}
              onEditOrder={(order) => {
                setEditingOrder(order);
                setPrefillDraft(null);
                setOrderModalOpen(true);
              }}
              onDeleteOrder={handleDeleteOrder}
              onStatusChange={handleStatusChange}
              onBulkStatusChange={(ids, st) => void handleBulkStatusChange(ids, st)}
              onSendWhatsApp={(order, tpl) => {
                setWaOrder(order);
                setWaTemplate(tpl);
              }}
              onPrintSlip={(order) => setSlipOrders([order])}
              onPrintSlipsBulk={(list) => setSlipOrders(list)}
              onCopyTrackingLink={(order) => void handleCopyTrackingLink(order)}
              onLoadSamples={handleLoadSamples}
              onExportCsv={handleExportCsv}
            />
          ) : view === 'reports' ? (
            <Suspense fallback={<ViewFallback />}>
              <AnalyticsView orders={orders} reviews={reviews} settings={settings} />
            </Suspense>
          ) : view === 'customers' ? (
            <Suspense fallback={<ViewFallback />}>
              <CustomersView orders={orders} settings={settings} />
            </Suspense>
          ) : view === 'products' ? (
            <Suspense fallback={<ViewFallback />}>
              <ProductsView
                settings={settings}
                onSaveProducts={handleSaveProducts}
                notify={notify}
              />
            </Suspense>
          ) : view === 'parser' ? (
            <Suspense fallback={<ViewFallback />}>
              <PasteParser
                uiLang={uiLang}
                onUseDraft={(draft) => {
                  setEditingOrder(null);
                  setPrefillDraft(draft);
                  setOrderModalOpen(true);
                }}
              />
            </Suspense>
          ) : view === 'templates' ? (
            <Suspense fallback={<ViewFallback />}>
              <TemplatesView
                uiLang={uiLang}
                templates={templates}
                settings={settings}
                onSaveTemplate={handleSaveTemplate}
              />
            </Suspense>
          ) : view === 'connect' && user ? (
            <Suspense fallback={<ViewFallback />}>
              <IntegrationsView
                uid={user.uid}
                settings={settings}
                onWebhookKeyChange={(newKey) =>
                  setSettings((prev) => ({ ...prev, webhookKey: newKey }))
                }
                notify={notify}
              />
            </Suspense>
          ) : (
            <Suspense fallback={<ViewFallback />}>
              <SettingsView
                uiLang={uiLang}
                settings={settings}
                userEmail={user?.email || null}
                soundEnabled={soundEnabled}
                onToggleSound={() => setSoundEnabled((s) => !s)}
                onSaveSettings={handleSaveSettings}
                onExportCsv={handleExportCsv}
                onExportBackup={handleExportBackup}
                onSignOut={() => {
                  clearCachedWorkspace(user?.uid);
                  void signOutUser();
                }}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      {orderModalOpen && (
        <Suspense fallback={null}>
          <OrderModal
            uiLang={uiLang}
            settings={settings}
            existingOrders={orders}
            editingOrder={editingOrder}
            prefillDraft={prefillDraft}
            onClose={() => {
              setOrderModalOpen(false);
              setEditingOrder(null);
              setPrefillDraft(null);
            }}
            onSave={handleSaveOrder}
          />
        </Suspense>
      )}

      {waOrder && user && (
        <Suspense fallback={null}>
          <WhatsAppDrawer
            uiLang={uiLang}
            uid={user.uid}
            order={waOrder}
            initialTemplate={waTemplate}
            templates={templates}
            settings={settings}
            onClose={() => setWaOrder(null)}
            onStatusChange={handleStatusChange}
            onMarkMessaged={handleMarkMessaged}
            onConfirmTokenReady={handleConfirmTokenReady}
            notify={notify}
          />
        </Suspense>
      )}

      {slipOrders.length > 0 && (
        <Suspense fallback={null}>
          <SlipModal
            uiLang={uiLang}
            orders={slipOrders}
            settings={settings}
            onClose={() => setSlipOrders([])}
          />
        </Suspense>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] flex items-center gap-3 px-4 py-2.5 text-sm font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-lg">
          <span>{toast}</span>
          {toastOrder && (
            <button
              type="button"
              onClick={() => {
                setWaOrder(toastOrder);
                setWaTemplate('confirmation');
                setToast(null);
                setToastOrder(null);
              }}
              className="px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0"
            >
              Send WA
            </button>
          )}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
