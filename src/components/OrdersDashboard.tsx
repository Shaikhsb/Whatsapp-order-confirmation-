import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  Clock,
  Crown,
  Download,
  ExternalLink,
  Link2,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  ORDER_STATUS_META,
  calcOrderTotal,
  type Order,
  type OrderStatus,
  type ShopSettings,
  type TemplateKey,
  type UiLang,
} from '../types';
import type { CustomerReviewRecord } from '../lib/firestoreStore';
import { formatCurrencyAmount } from '../lib/templates';
import { buildCourierTrackingUrl, getPaymentLabel, normalizePhoneKey } from '../lib/regions';
import { t } from '../lib/i18n';

interface OrdersDashboardProps {
  uiLang: UiLang;
  orders: Order[];
  reviews: CustomerReviewRecord[];
  settings: ShopSettings;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onNewOrder: () => void;
  onOpenParser: () => void;
  onOpenSettings?: () => void;
  onEditOrder: (order: Order) => void;
  onDeleteOrder: (id: string) => void;
  onStatusChange: (id: string, status: OrderStatus) => void;
  onBulkStatusChange: (ids: string[], status: OrderStatus) => void;
  onSendWhatsApp: (order: Order, defaultTemplate: TemplateKey) => void;
  onPrintSlip: (order: Order) => void;
  onPrintSlipsBulk: (orders: Order[]) => void;
  onCopyTrackingLink: (order: Order) => void;
  onLoadSamples: () => void;
  onExportCsv: () => void;
}

const STATUS_ORDER: ('all' | OrderStatus)[] = [
  'all',
  'pending',
  'sent',
  'confirmed',
  'packed',
  'dispatched',
  'delivered',
  'cancelled',
];

function getSuggestedTemplate(status: OrderStatus): TemplateKey {
  if (status === 'pending') return 'confirmation';
  if (status === 'sent') return 'reminder';
  if (status === 'confirmed' || status === 'packed') return 'dispatched';
  if (status === 'dispatched') return 'out_for_delivery';
  if (status === 'delivered') return 'delivered';
  return 'cancelled';
}

export function OrdersDashboard({
  uiLang,
  orders,
  reviews,
  settings,
  soundEnabled,
  onToggleSound,
  onNewOrder,
  onOpenParser,
  onOpenSettings,
  onEditOrder,
  onDeleteOrder,
  onStatusChange,
  onBulkStatusChange,
  onSendWhatsApp,
  onPrintSlip,
  onPrintSlipsBulk,
  onCopyTrackingLink,
  onLoadSamples,
  onExportCsv,
}: OrdersDashboardProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [guideDismissed, setGuideDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wa_order_quickstart_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const dismissGuide = () => {
    setGuideDismissed(true);
    try {
      localStorage.setItem('wa_order_quickstart_dismissed', '1');
    } catch {
      // ignore storage restrictions
    }
  };

  const reviewByOrderId = useMemo(() => {
    const map: Record<string, CustomerReviewRecord> = {};
    for (const r of reviews) {
      map[r.orderId] = r;
    }
    return map;
  }, [reviews]);

  const phoneStats = useMemo(() => {
    const map: Record<string, { cancelled: number; active: number }> = {};
    for (const o of orders) {
      const key = normalizePhoneKey(o.phone);
      if (!key) continue;
      if (!map[key]) map[key] = { cancelled: 0, active: 0 };
      if (o.status === 'cancelled') {
        map[key].cancelled += 1;
      } else {
        map[key].active += 1;
      }
    }
    return map;
  }, [orders]);

  const staleSentCount = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    let count = 0;
    for (const o of orders) {
      if (o.status !== 'sent') continue;
      const sentAt = o.lastMessagedAt || o.statusHistory?.sent || o.createdAt;
      if (sentAt <= cutoff) count++;
    }
    return count;
  }, [orders]);

  const firstPendingOrder = useMemo(
    () => orders.find((o) => o.status === 'pending') || orders[0] || null,
    [orders]
  );

  const quickSteps = useMemo(() => {
    const hasOrders = orders.length > 0;
    const hasSent = orders.some((o) =>
      o.status === 'sent' ||
      o.status === 'confirmed' ||
      o.status === 'packed' ||
      o.status === 'dispatched' ||
      o.status === 'delivered'
    );
    const hasStoreName =
      Boolean(settings.shopName.trim()) &&
      settings.shopName.trim().toLowerCase() !== 'my online store';
    return { hasOrders, hasSent, hasStoreName, done: hasOrders && hasSent && hasStoreName };
  }, [orders, settings.shopName]);

  const showQuickStart = !guideDismissed && !quickSteps.done && orders.length <= 5;

  const metrics = useMemo(() => {
    let pending = 0;
    let awaiting = 0;
    let confirmed = 0;
    let revenue = 0;

    for (const o of orders) {
      if (o.status !== 'cancelled') {
        revenue += calcOrderTotal(o);
      }
      if (o.status === 'pending') pending++;
      if (o.status === 'sent') awaiting++;
      if (o.status === 'confirmed' || o.status === 'packed' || o.status === 'dispatched' || o.status === 'delivered') {
        confirmed++;
      }
    }
    return { total: orders.length, pending, awaiting, confirmed, revenue };
  }, [orders]);

  const countsByStatus = useMemo(() => {
    const map: Record<string, number> = { all: orders.length };
    for (const o of orders) {
      map[o.status] = (map[o.status] || 0) + 1;
    }
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (filter !== 'all' && o.status !== filter) return false;
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q) ||
          o.items.some((i) => i.name.toLowerCase().includes(q)) ||
          o.trackingNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [orders, filter, query]);

  const selectedOrders = useMemo(
    () => orders.filter((o) => selectedIds.has(o.id)),
    [orders, selectedIds]
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((o) => selectedIds.has(o.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const o of filtered) next.delete(o.id);
      } else {
        for (const o of filtered) next.add(o.id);
      }
      return next;
    });
  };

  const applyBulkStatus = (status: OrderStatus) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    onBulkStatusChange(ids, status);
    setSelectedIds(new Set());
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t(uiLang, 'Orders', 'Tamam Orders')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t(
              uiLang,
              'Confirm COD orders, share tracking updates, and print dispatch slips in seconds.',
              'COD orders confirm karain, tracking bhein aur seconds mein slip print karain.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            onClick={onOpenParser}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>{t(uiLang, 'Paste Order', 'Paste kar ke Banain')}</span>
          </button>

          <button
            onClick={onNewOrder}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t(uiLang, 'New Order', 'Naya Order')}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(uiLang, 'Total Orders', 'Kul Orders')}
          </p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.total}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(uiLang, 'Pending / Unconfirmed', 'Confirm Baaqi')}
          </p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {metrics.pending}
            {metrics.awaiting > 0 && (
              <span className="ml-2 text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
                · {metrics.awaiting} {t(uiLang, 'sent', 'bheje')}
              </span>
            )}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(uiLang, 'Confirmed & Active', 'Confirm / Rawana')}
          </p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {metrics.confirmed}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(uiLang, 'Active Order Value', 'Kul Raqam')}
          </p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
            {formatCurrencyAmount(metrics.revenue, settings)}
          </p>
        </div>
      </div>

      {/* Dismissible 3-Step Quick Start Guide for New Sellers */}
      {showQuickStart && (
        <div className="bg-white dark:bg-[#111820] border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Quick Start Guide
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Get your first order confirmed in under a minute.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissGuide}
              aria-label="Dismiss quick start guide"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={onOpenParser}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                quickSteps.hasOrders
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400 text-slate-700 dark:text-slate-200'
              }`}
            >
              {quickSteps.hasOrders ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Circle className="w-4 h-4 shrink-0 text-slate-400" />
              )}
              <span className="font-medium">1. Add or paste an order</span>
            </button>

            <button
              type="button"
              disabled={!firstPendingOrder}
              onClick={() =>
                firstPendingOrder &&
                onSendWhatsApp(firstPendingOrder, getSuggestedTemplate(firstPendingOrder.status))
              }
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                quickSteps.hasSent
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400 text-slate-700 dark:text-slate-200'
              }`}
            >
              {quickSteps.hasSent ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Circle className="w-4 h-4 shrink-0 text-slate-400" />
              )}
              <span className="font-medium">2. Send WhatsApp confirm</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenSettings?.()}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                quickSteps.hasStoreName
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400 text-slate-700 dark:text-slate-200'
              }`}
            >
              {quickSteps.hasStoreName ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Circle className="w-4 h-4 shrink-0 text-slate-400" />
              )}
              <span className="font-medium">3. Set your store name</span>
            </button>
          </div>
        </div>
      )}

      {/* Subtle Follow-Up Banner when sent orders wait 24h+ */}
      {staleSentCount > 0 && filter !== 'sent' && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 min-w-0">
            <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {staleSentCount} order{staleSentCount > 1 ? 's' : ''} awaiting confirmation for 24h+
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilter('sent')}
            className="text-xs font-semibold text-amber-900 dark:text-amber-200 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Send reminders
          </button>
        </div>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
          {STATUS_ORDER.map((st) => {
            const count = countsByStatus[st] || 0;
            const label =
              st === 'all'
                ? t(uiLang, 'All', 'Sab')
                : t(uiLang, ORDER_STATUS_META[st].en, ORDER_STATUS_META[st].ur);
            return (
              <button
                key={st}
                onClick={() => setFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === st
                    ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
                {count > 0 && (
                  <span className="ml-1.5 font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 xl:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(uiLang, 'Search order #, name, phone...', 'Order #, naam, phone...')}
              className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Mute new order sound' : 'Enable new order sound'}
            aria-label={soundEnabled ? 'Mute new order sound' : 'Enable new order sound'}
            className={`inline-flex items-center justify-center p-2 rounded-lg border transition-colors shrink-0 ${
              soundEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-400'
                : 'border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-[#111820] dark:text-slate-400'
            }`}
          >
            {soundEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>

          {orders.length > 0 && (
            <button
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {orders.length === 0 ? (
        <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-14 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t(uiLang, 'No orders added yet', 'Abhi koi order darj nahi hai')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t(
                uiLang,
                'Add your first customer order or paste a message from WhatsApp/Instagram to generate a ready confirmation message.',
                'Apna pehla order darj karain ya customer ka message paste kar ke foran confirmation WhatsApp bhein.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              onClick={onNewOrder}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t(uiLang, 'Add First Order', 'Pehla Order Likhain')}</span>
            </button>
            <button
              onClick={onOpenParser}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Paste WhatsApp Message</span>
            </button>
            <button
              onClick={onLoadSamples}
              className="px-4 py-2.5 text-sm font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
            >
              {t(uiLang, 'Load 3 sample orders', '3 demo orders try karain')}
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-12 text-center space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t(uiLang, 'No orders match this filter or search.', 'Is filter ya search mein koi order nahi mila.')}
          </p>
          <button
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
            className="text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            {t(uiLang, 'Show all orders', 'Sab orders dikhain')}
          </button>
        </div>
      ) : (
        <>
          {/* Bulk Actions Toolbar */}
          {selectedOrders.length > 0 && (
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <span>{selectedOrders.length} selected</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="font-normal underline text-emerald-700 dark:text-emerald-400"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['confirmed', 'packed', 'dispatched', 'delivered'] as OrderStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => applyBulkStatus(st)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#111820] border border-emerald-200 dark:border-emerald-800 text-slate-800 dark:text-slate-100 hover:border-emerald-500"
                  >
                    Mark {ORDER_STATUS_META[st].en}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onPrintSlipsBulk(selectedOrders)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Labels</span>
                </button>
              </div>
            </div>
          )}

          {/* Desktop Table */}
          <div className="hidden md:block bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Select all visible orders"
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-3">{t(uiLang, 'Order', 'Order')}</th>
                    <th className="py-3 px-4">{t(uiLang, 'Customer', 'Customer')}</th>
                    <th className="py-3 px-4">{t(uiLang, 'Items', 'Samaan')}</th>
                    <th className="py-3 px-4 text-right">{t(uiLang, 'Total', 'Total')}</th>
                    <th className="py-3 px-4">{t(uiLang, 'Status', 'Status')}</th>
                    <th className="py-3 px-5 text-right">{t(uiLang, 'Actions', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filtered.map((order) => {
                    const total = calcOrderTotal(order);
                    const meta = ORDER_STATUS_META[order.status];
                    const rev = reviewByOrderId[order.id];
                    const checked = selectedIds.has(order.id);
                    const itemSummary =
                      order.items.length === 0
                        ? '—'
                        : order.items.length === 1
                        ? `${order.items[0].qty}× ${order.items[0].name}`
                        : `${order.items[0].qty}× ${order.items[0].name} +${order.items.length - 1}`;
                    return (
                      <tr
                        key={order.id}
                        className={`transition-colors ${
                          checked
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(order.id)}
                            aria-label={`Select order ${order.orderNumber}`}
                            className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                            #{order.orderNumber}
                          </div>
                          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            {order.date}
                          </div>
                          {rev && (
                            <div
                              title={rev.reviewText || `${rev.rating}/5 star rating`}
                              className="inline-flex items-center gap-0.5 mt-1 text-[10px] font-mono text-amber-600 dark:text-amber-400"
                            >
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>{rev.rating}.0</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {order.customerName}
                            </span>
                            {order.status !== 'cancelled' && (() => {
                              const st = phoneStats[normalizePhoneKey(order.phone)];
                              if (!st) return null;
                              if (st.cancelled >= 1) {
                                return (
                                  <span
                                    title="This phone number has previously cancelled order(s). Verify before shipping COD."
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900"
                                  >
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                    <span>{st.cancelled} prev cancel</span>
                                  </span>
                                );
                              }
                              if (st.active >= 3) {
                                return (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900">
                                    <Crown className="w-2.5 h-2.5" />
                                    <span>VIP</span>
                                  </span>
                                );
                              }
                              if (st.active >= 2) {
                                return (
                                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900">
                                    Repeat
                                  </span>
                                );
                              }
                              return null;
                            })()}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {order.phone}
                            {order.city ? ` · ${order.city}` : ''}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top max-w-[220px]">
                          <div className="text-slate-700 dark:text-slate-300 truncate">
                            {itemSummary}
                          </div>
                          {order.trackingNumber && (() => {
                            const trackHref = buildCourierTrackingUrl(order.courier, order.trackingNumber);
                            return trackHref ? (
                              <a
                                href={trackHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-sky-700 dark:text-sky-400 hover:underline mt-0.5 font-mono truncate max-w-full"
                              >
                                <span className="truncate">
                                  {order.courier ? `${order.courier}: ` : 'Tracking: '}
                                  {order.trackingNumber}
                                </span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono truncate">
                                {order.courier ? `${order.courier}: ` : 'Tracking: '}
                                {order.trackingNumber}
                              </div>
                            );
                          })()}
                        </td>

                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatCurrencyAmount(total, settings)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {getPaymentLabel(order.paymentMethod, settings.currency)} · {order.paymentStatus}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <select
                            value={order.status}
                            onChange={(e) =>
                              onStatusChange(order.id, e.target.value as OrderStatus)
                            }
                            aria-label={`Status for order ${order.orderNumber}`}
                            className={`text-xs font-medium bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 ${meta.textClass}`}
                          >
                            {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                              <option
                                key={st}
                                value={st}
                                className="text-slate-900 dark:text-slate-100 bg-white dark:bg-[#111820]"
                              >
                                {t(uiLang, ORDER_STATUS_META[st].en, ORDER_STATUS_META[st].ur)}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() =>
                                onSendWhatsApp(order, getSuggestedTemplate(order.status))
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors mr-1 ${
                                order.status === 'sent'
                                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                  : 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
                              }`}
                            >
                              {order.status === 'sent' ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : (
                                <MessageCircle className="w-3.5 h-3.5" />
                              )}
                              <span>{order.status === 'sent' ? 'Remind' : 'WhatsApp'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onCopyTrackingLink(order)}
                              title="Copy customer tracking link"
                              aria-label={`Copy tracking link ${order.orderNumber}`}
                              className="p-1.5 rounded-md text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Link2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onPrintSlip(order)}
                              title={t(uiLang, 'Print Slip', 'Slip Print')}
                              aria-label={`Print slip ${order.orderNumber}`}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onEditOrder(order)}
                              title={t(uiLang, 'Edit Order', 'Edit')}
                              aria-label={`Edit order ${order.orderNumber}`}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            {confirmDeleteId === order.id ? (
                              <div className="inline-flex items-center gap-1 pl-1 text-xs">
                                <button
                                  onClick={() => {
                                    onDeleteOrder(order.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="font-medium text-red-700 dark:text-red-400 hover:underline"
                                >
                                  {t(uiLang, 'Delete', 'Hata')}
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-slate-500"
                                >
                                  {t(uiLang, 'No', 'Nahi')}
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteId(order.id)}
                                title={t(uiLang, 'Delete Order', 'Delete')}
                                aria-label={`Delete order ${order.orderNumber}`}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((order) => {
              const total = calcOrderTotal(order);
              const meta = ORDER_STATUS_META[order.status];
              const rev = reviewByOrderId[order.id];
              const checked = selectedIds.has(order.id);
              return (
                <div
                  key={order.id}
                  className={`bg-white dark:bg-[#111820] border rounded-xl p-4 space-y-3 overflow-hidden ${
                    checked
                      ? 'border-emerald-500 dark:border-emerald-700'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(order.id)}
                        aria-label={`Select order ${order.orderNumber}`}
                        className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex-wrap">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            #{order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{order.date}</span>
                          {rev && (
                            <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {rev.rating}.0
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 break-words">
                            {order.customerName}
                          </h3>
                          {order.status !== 'cancelled' && (() => {
                            const st = phoneStats[normalizePhoneKey(order.phone)];
                            if (!st) return null;
                            if (st.cancelled >= 1) {
                              return (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>Prev cancel</span>
                                </span>
                              );
                            }
                            if (st.active >= 3) {
                              return (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900">
                                  <Crown className="w-2.5 h-2.5" />
                                  <span>VIP</span>
                                </span>
                              );
                            }
                            if (st.active >= 2) {
                              return (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900">
                                  Repeat
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums break-all">
                          {order.phone}
                          {order.city ? ` · ${order.city}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrencyAmount(total, settings)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {getPaymentLabel(order.paymentMethod, settings.currency)}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 break-words">
                    {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ') || '—'}
                  </p>

                  {order.trackingNumber && (() => {
                    const trackHref = buildCourierTrackingUrl(order.courier, order.trackingNumber);
                    return trackHref ? (
                      <a
                        href={trackHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-sky-700 dark:text-sky-400 hover:underline font-mono truncate max-w-full"
                      >
                        <span className="truncate">
                          {order.courier ? `${order.courier}: ` : 'Tracking: '}
                          {order.trackingNumber}
                        </span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                        {order.courier ? `${order.courier}: ` : 'Tracking: '}
                        {order.trackingNumber}
                      </div>
                    );
                  })()}

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={order.status}
                        onChange={(e) => onStatusChange(order.id, e.target.value as OrderStatus)}
                        className={`min-w-0 flex-1 max-w-[170px] text-xs font-medium bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-2 ${meta.textClass}`}
                      >
                        {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                          <option
                            key={st}
                            value={st}
                            className="text-slate-900 dark:text-slate-100 bg-white dark:bg-[#111820]"
                          >
                            {t(uiLang, ORDER_STATUS_META[st].en, ORDER_STATUS_META[st].ur)}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onCopyTrackingLink(order)}
                          aria-label="Copy tracking link"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <Link2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintSlip(order)}
                          aria-label="Print slip"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditOrder(order)}
                          aria-label="Edit order"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={() => onSendWhatsApp(order, getSuggestedTemplate(order.status))}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg text-white transition-colors ${
                        order.status === 'sent'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                      }`}
                    >
                      {order.status === 'sent' ? (
                        <Clock className="w-4 h-4 shrink-0" />
                      ) : (
                        <MessageCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{order.status === 'sent' ? 'Send Reminder on WhatsApp' : 'WhatsApp'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
