import { useMemo, useState } from 'react';
import { BarChart3, MapPin, Package, Star } from 'lucide-react';
import { calcOrderTotal, type Order, type ShopSettings } from '../types';
import type { CustomerReviewRecord } from '../lib/firestoreStore';
import { formatCurrencyAmount } from '../lib/templates';

interface AnalyticsViewProps {
  orders: Order[];
  reviews: CustomerReviewRecord[];
  settings: ShopSettings;
}

type Period = '7d' | '30d' | 'all';

export function AnalyticsView({ orders, reviews, settings }: AnalyticsViewProps) {
  const [period, setPeriod] = useState<Period>('30d');

  const scopedOrders = useMemo(() => {
    if (period === 'all') return orders;
    const days = period === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400000;
    return orders.filter((o) => o.createdAt >= cutoff);
  }, [orders, period]);

  const stats = useMemo(() => {
    let revenue = 0;
    let activeCount = 0;
    let confirmedOrMore = 0;
    let cancelled = 0;
    let delivered = 0;

    const productMap: Record<string, { name: string; qty: number; revenue: number }> = {};
    const cityMap: Record<string, { city: string; count: number; revenue: number }> = {};

    for (const o of scopedOrders) {
      const total = calcOrderTotal(o);
      if (o.status === 'cancelled') {
        cancelled++;
        continue;
      }
      activeCount++;
      revenue += total;
      if (
        o.status === 'confirmed' ||
        o.status === 'packed' ||
        o.status === 'dispatched' ||
        o.status === 'delivered'
      ) {
        confirmedOrMore++;
      }
      if (o.status === 'delivered') delivered++;

      for (const it of o.items) {
        const key = it.name.trim().toLowerCase() || 'item';
        if (!productMap[key]) {
          productMap[key] = { name: it.name.trim() || 'Item', qty: 0, revenue: 0 };
        }
        productMap[key].qty += Number(it.qty) || 1;
        productMap[key].revenue += (Number(it.qty) || 1) * (Number(it.price) || 0);
      }

      const cityName = (o.city || 'Unspecified').trim();
      const cityKey = cityName.toLowerCase();
      if (!cityMap[cityKey]) {
        cityMap[cityKey] = { city: cityName, count: 0, revenue: 0 };
      }
      cityMap[cityKey].count += 1;
      cityMap[cityKey].revenue += total;
    }

    const totalCount = scopedOrders.length;
    const confirmRate = totalCount > 0 ? Math.round((confirmedOrMore / totalCount) * 100) : 0;
    const cancelRate = totalCount > 0 ? Math.round((cancelled / totalCount) * 100) : 0;
    const avgOrder = activeCount > 0 ? Math.round(revenue / activeCount) : 0;

    const topProducts = Object.values(productMap)
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 6);
    const topCities = Object.values(cityMap)
      .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
      .slice(0, 6);

    return {
      totalCount,
      activeCount,
      delivered,
      cancelled,
      revenue,
      confirmRate,
      cancelRate,
      avgOrder,
      topProducts,
      topCities,
    };
  }, [scopedOrders]);

  const dailyBars = useMemo(() => {
    const days = period === '7d' ? 7 : 14;
    const buckets: { date: string; label: string; revenue: number; count: number }[] = [];
    const lookup: Record<string, (typeof buckets)[number]> = {};
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const entry = { date: iso, label, revenue: 0, count: 0 };
      buckets.push(entry);
      lookup[iso] = entry;
    }
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const b = lookup[o.date];
      if (b) {
        b.revenue += calcOrderTotal(o);
        b.count += 1;
      }
    }
    const maxRev = Math.max(1, ...buckets.map((b) => b.revenue));
    return { buckets, maxRev };
  }, [orders, period]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

  const maxProductRev = Math.max(1, ...stats.topProducts.map((p) => p.revenue));
  const maxCityCount = Math.max(1, ...stats.topCities.map((c) => c.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Reports &amp; Reviews
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track revenue, confirmation &amp; cancel rates, best-selling products, top cities, and customer ratings.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-slate-800/80 rounded-lg self-start sm:self-auto">
          {(
            [
              { id: '7d', label: 'Last 7 days' },
              { id: '30d', label: 'Last 30 days' },
              { id: 'all', label: 'All time' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                period === opt.id
                  ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Revenue</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
            {formatCurrencyAmount(stats.revenue, settings)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{stats.activeCount} active orders</p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Order Value</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
            {formatCurrencyAmount(stats.avgOrder, settings)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{stats.delivered} delivered</p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Confirm Rate</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {stats.confirmRate}%
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">of {stats.totalCount} orders</p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cancel / RTO</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-700 dark:text-red-400">
            {stats.cancelRate}%
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{stats.cancelled} cancelled</p>
        </div>

        <div className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Rating</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
            {reviews.length > 0 ? (
              <>
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span>{avgRating}</span>
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {reviews.length} review{reviews.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Daily Sales Chart */}
      <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Daily Sales Trend ({period === '7d' ? 'Last 7 Days' : 'Last 14 Days'})
          </h2>
        </div>

        <div className="flex items-end gap-1.5 sm:gap-2 h-44 pt-4">
          {dailyBars.buckets.map((b) => {
            const pct = Math.max(b.revenue > 0 ? 6 : 2, Math.round((b.revenue / dailyBars.maxRev) * 100));
            return (
              <div
                key={b.date}
                title={`${b.label}: ${formatCurrencyAmount(b.revenue, settings)} (${b.count} order${b.count === 1 ? '' : 's'})`}
                className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0"
              >
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all ${
                      b.revenue > 0
                        ? 'bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-700'
                        : 'bg-slate-200/70 dark:bg-slate-800'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="text-[9px] sm:text-[10px] text-slate-400 font-mono truncate max-w-full">
                  {b.label.split(' ')[1] || b.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top Products & Top Cities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Top-Selling Products
            </h2>
          </div>
          {stats.topProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No active orders in this period yet.</p>
          ) : (
            <div className="space-y-3">
              {stats.topProducts.map((p) => (
                <div key={p.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {p.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {p.qty}× · {formatCurrencyAmount(p.revenue, settings)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                      style={{ width: `${Math.round((p.revenue / maxProductRev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Top Cities
            </h2>
          </div>
          {stats.topCities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No active orders in this period yet.</p>
          ) : (
            <div className="space-y-3">
              {stats.topCities.map((c) => (
                <div key={c.city} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {c.city}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {c.count} order{c.count === 1 ? '' : 's'} · {formatCurrencyAmount(c.revenue, settings)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-600 dark:bg-sky-500"
                      style={{ width: `${Math.round((c.count / maxCityCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Customer Reviews */}
      <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Customer Reviews
            </h2>
          </div>
          {reviews.length > 0 && (
            <span className="text-xs font-mono text-slate-500">
              {avgRating}/5 average ({reviews.length})
            </span>
          )}
        </div>

        {reviews.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            When you mark an order as Delivered, customers can leave a 1–5 star review right from their tracking link.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {reviews.slice(0, 12).map((r) => (
              <div
                key={r.token}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">#{r.orderNumber}</span>
                </div>
                {r.reviewText && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    &ldquo;{r.reviewText}&rdquo;
                  </p>
                )}
                <p className="text-[11px] text-slate-500">
                  {r.customerFirstName} · {new Date(r.reviewedAt).toLocaleDateString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
