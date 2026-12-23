import { useMemo, useState } from 'react';
import { AlertTriangle, Crown, MessageCircle, Search, Users, X } from 'lucide-react';
import { calcOrderTotal, type Order, type ShopSettings } from '../types';
import { cleanWhatsAppPhone, formatCurrencyAmount } from '../lib/templates';
import { normalizePhoneKey } from '../lib/regions';

interface CustomersViewProps {
  orders: Order[];
  settings: ShopSettings;
}

type TagFilter = 'all' | 'vip' | 'repeat' | 'risk';

interface CustomerSummary {
  key: string;
  name: string;
  phone: string;
  city: string;
  orderCount: number;
  deliveredCount: number;
  cancelledCount: number;
  totalSpent: number;
  lastOrderDate: string;
  lastOrderAt: number;
  tag: 'vip' | 'repeat' | 'risk' | 'regular';
}

export function CustomersView({ orders, settings }: CustomersViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TagFilter>('all');

  const customers = useMemo<CustomerSummary[]>(() => {
    const map: Record<string, CustomerSummary> = {};
    for (const o of orders) {
      const key = normalizePhoneKey(o.phone) || o.customerName.trim().toLowerCase();
      if (!key) continue;
      if (!map[key]) {
        map[key] = {
          key,
          name: o.customerName,
          phone: o.phone,
          city: o.city,
          orderCount: 0,
          deliveredCount: 0,
          cancelledCount: 0,
          totalSpent: 0,
          lastOrderDate: o.date,
          lastOrderAt: o.createdAt,
          tag: 'regular',
        };
      }
      const c = map[key];
      c.orderCount += 1;
      if (o.status === 'delivered') c.deliveredCount += 1;
      if (o.status === 'cancelled') {
        c.cancelledCount += 1;
      } else {
        c.totalSpent += calcOrderTotal(o);
      }
      if (o.createdAt >= c.lastOrderAt) {
        c.lastOrderAt = o.createdAt;
        c.lastOrderDate = o.date;
        if (o.customerName) c.name = o.customerName;
        if (o.city) c.city = o.city;
      }
    }

    return Object.values(map)
      .map((c) => {
        const activeCount = c.orderCount - c.cancelledCount;
        let tag: CustomerSummary['tag'] = 'regular';
        if (c.cancelledCount >= 1 && c.cancelledCount >= activeCount) {
          tag = 'risk';
        } else if (activeCount >= 3) {
          tag = 'vip';
        } else if (activeCount >= 2) {
          tag = 'repeat';
        }
        return { ...c, tag };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.orderCount - a.orderCount);
  }, [orders]);

  const counts = useMemo(() => {
    let vip = 0;
    let repeat = 0;
    let risk = 0;
    for (const c of customers) {
      if (c.tag === 'vip') vip++;
      if (c.tag === 'repeat') repeat++;
      if (c.tag === 'risk') risk++;
    }
    return { all: customers.length, vip, repeat, risk };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter !== 'all' && c.tag !== filter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [customers, query, filter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Customers
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Auto-grouped by phone number so you can spot VIP buyers, repeat customers, and high-risk COD numbers instantly.
        </p>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'vip', label: 'VIP', count: counts.vip },
              { id: 'repeat', label: 'Repeat', count: counts.repeat },
              { id: 'risk', label: 'High Risk COD', count: counts.risk },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 font-mono text-slate-400">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, phone, city..."
            className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-12 text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 mx-auto flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No customers found
          </p>
          <p className="text-xs text-slate-500">
            Customer profiles appear automatically as orders come in.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((c) => {
            const waPhone = cleanWhatsAppPhone(c.phone, settings.countryCode);
            return (
              <div
                key={c.key}
                className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {c.name}
                      </h3>
                      {c.tag === 'vip' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900">
                          <Crown className="w-2.5 h-2.5" />
                          <span>VIP</span>
                        </span>
                      )}
                      {c.tag === 'repeat' && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900">
                          Repeat
                        </span>
                      )}
                      {c.tag === 'risk' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          <span>High Risk COD</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      {c.phone}
                      {c.city ? ` · ${c.city}` : ''}
                    </p>
                  </div>

                  {waPhone && (
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="text-slate-400">Orders</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {c.orderCount}
                      {c.cancelledCount > 0 && (
                        <span className="text-red-600 dark:text-red-400 font-normal ml-1">
                          ({c.cancelledCount} cx)
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Total Spent</p>
                    <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                      {formatCurrencyAmount(c.totalSpent, settings)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-400">Last Order</p>
                    <p className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {c.lastOrderDate}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
