import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  Search,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CURRENCIES,
  type CatalogProduct,
  type OrderItem,
  type PaymentMethod,
  type StoreHookDoc,
} from '../types';
import { fetchPublicStoreHook, submitPublicOrderForm } from '../lib/firestoreStore';
import { cleanWhatsAppPhone } from '../lib/templates';
import { getRegionProfile, getSafeHttpsUrl } from '../lib/regions';

interface PublicOrderFormProps {
  hookKey: string;
}

export function PublicOrderForm({ hookKey }: PublicOrderFormProps) {
  const [loading, setLoading] = useState(true);
  const [hook, setHook] = useState<StoreHookDoc | null>(null);
  const [error, setError] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [notes, setNotes] = useState('');

  const [selectedCatalog, setSelectedCatalog] = useState<Record<string, number>>({});
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [productQuery, setProductQuery] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState('');
  const [showCustomItems, setShowCustomItems] = useState(false);
  const [items, setItems] = useState<OrderItem[]>([
    { id: 'it_1', name: '', qty: 1, price: 0 },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [submittedOrderNo, setSubmittedOrderNo] = useState<string | null>(null);
  const [autoConfirmSent, setAutoConfirmSent] = useState(false);
  const [copiedOrderNo, setCopiedOrderNo] = useState(false);
  const [submittedSummary, setSubmittedSummary] = useState<{
    items: OrderItem[];
    total: number;
    paymentMethod: PaymentMethod;
    city: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchPublicStoreHook(hookKey)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setError('This order link is invalid or has been updated.');
        } else if (!res.enabled) {
          setError('This store is not accepting online orders right now.');
        } else {
          setHook(res);
          const profile = getRegionProfile(res.currency);
          if (profile.paymentOptions[0]) {
            setPaymentMethod(profile.paymentOptions[0].value);
          }
          const activeProducts = (res.products || []).filter((p) => p.available);
          setShowCustomItems(activeProducts.length === 0);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load store details. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hookKey]);

  const region = getRegionProfile(hook?.currency);
  const currencySym = hook ? CURRENCIES[hook.currency]?.symbol || hook.currency : '';
  const logoUrl = getSafeHttpsUrl(hook?.shopLogoUrl);
  const availableProducts = useMemo<CatalogProduct[]>(
    () => (hook?.products || []).filter((p) => p.available),
    [hook?.products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of availableProducts) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return set.size > 0 ? ['All', ...Array.from(set)] : [];
  }, [availableProducts]);

  const visibleProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return availableProducts.filter((p) => {
      if (activeCategory !== 'All' && categories.length > 0 && (p.category || '').trim() !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [availableProducts, activeCategory, categories, productQuery]);

  const combinedItems = useMemo<OrderItem[]>(() => {
    const out: OrderItem[] = [];
    for (const p of availableProducts) {
      const qty = selectedCatalog[p.id] || 0;
      if (qty > 0) {
        out.push({ id: p.id, name: p.name, qty, price: p.price });
      }
    }
    if (showCustomItems) {
      for (const it of items) {
        if (it.name.trim()) {
          out.push({
            id: it.id,
            name: it.name.trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            price: Math.max(0, Number(it.price) || 0),
          });
        }
      }
    }
    return out;
  }, [availableProducts, selectedCatalog, showCustomItems, items]);

  const subtotal = combinedItems.reduce((sum, it) => sum + it.qty * it.price, 0);
  const freeThreshold = Number(hook?.freeDeliveryThreshold) || 0;
  const qualifiesFreeDelivery = freeThreshold > 0 && subtotal >= freeThreshold;
  const deliveryFee = qualifiesFreeDelivery ? 0 : hook?.defaultDeliveryFee || 0;

  const matchedPromo = useMemo(() => {
    if (!appliedPromo || !hook?.promoCodes) return null;
    return hook.promoCodes.find((p) => p.active && p.code === appliedPromo) || null;
  }, [appliedPromo, hook?.promoCodes]);

  const discount = useMemo(() => {
    if (!matchedPromo || subtotal <= 0) return 0;
    if (matchedPromo.type === 'percent') {
      return Math.min(subtotal, Math.round((subtotal * Math.min(100, matchedPromo.value)) / 100));
    }
    return Math.min(subtotal, Math.max(0, matchedPromo.value));
  }, [matchedPromo, subtotal]);

  const total = Math.max(0, subtotal + deliveryFee - discount);
  const hasActivePromos = (hook?.promoCodes || []).some((p) => p.active);

  const handleApplyPromo = () => {
    setPromoError('');
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    const found = (hook?.promoCodes || []).find((p) => p.active && p.code === code);
    if (!found) {
      setPromoError('Invalid or expired promo code.');
      setAppliedPromo(null);
      return;
    }
    setAppliedPromo(found.code);
  };

  const adjustCatalogQty = (product: CatalogProduct, delta: number) => {
    const maxAllowed = typeof product.stock === 'number' ? Math.max(0, product.stock) : 99;
    setSelectedCatalog((prev) => {
      const nextQty = Math.max(0, Math.min(maxAllowed, (prev[product.id] || 0) + delta));
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[product.id];
        return clone;
      }
      return { ...prev, [product.id]: nextQty };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hook || submitting) return;
    setError('');

    if (!customerName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 7) {
      setError('Please enter a valid WhatsApp / phone number.');
      return;
    }
    if (combinedItems.length === 0) {
      setError(
        availableProducts.length > 0
          ? 'Please select at least one product or enter a custom item.'
          : 'Please enter the product name you want to order.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        source: 'form',
        customerName: customerName.trim(),
        phone: phone.trim(),
        city: city.trim(),
        address: address.trim(),
        items: combinedItems,
        deliveryFee,
        discount,
        ...(matchedPromo ? { promoCode: matchedPromo.code } : {}),
        paymentMethod,
        notes: notes.trim(),
      };

      try {
        const res = await fetch(`/api/website-order?key=${encodeURIComponent(hook.hookKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const json = (await res.json()) as {
            ok?: boolean;
            orderNumber?: string;
            autoConfirmSent?: boolean;
            error?: string;
          };
          if (res.ok && json.ok && json.orderNumber) {
            setAutoConfirmSent(Boolean(json.autoConfirmSent));
            setSubmittedSummary({
              items: [...combinedItems],
              total,
              paymentMethod,
              city: city.trim(),
            });
            setSubmittedOrderNo(json.orderNumber);
            return;
          }
          if (res.status === 400 || res.status === 403 || res.status === 404) {
            setError(json.error || 'Could not submit your order right now.');
            return;
          }
        }
      } catch {
        // Fallback to direct Firestore queue write in environments without /api serverless routes
      }

      const orderNumber = await submitPublicOrderForm(hook, {
        customerName: payload.customerName,
        phone: payload.phone,
        city: payload.city,
        address: payload.address,
        items: payload.items,
        deliveryFee: payload.deliveryFee,
        discount: payload.discount,
        promoCode: matchedPromo?.code,
        paymentMethod: payload.paymentMethod,
        notes: payload.notes,
      });
      setAutoConfirmSent(false);
      setSubmittedSummary({
        items: [...combinedItems],
        total,
        paymentMethod,
        city: city.trim(),
      });
      setSubmittedOrderNo(orderNumber);
    } catch {
      setError('Could not submit your order right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B0F14] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 flex flex-col items-center gap-3 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
            <p className="text-sm">Loading order form...</p>
          </div>
        ) : !hook ? (
          <div className="p-8 text-center space-y-3">
            <XCircle className="w-10 h-10 text-slate-400 mx-auto" />
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Order Form Unavailable
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
          </div>
        ) : submittedOrderNo ? (() => {
          const sellerWa = hook.shopPhone
            ? cleanWhatsAppPhone(hook.shopPhone, hook.countryCode || '1')
            : '';
          const sellerMsg = sellerWa
            ? `https://wa.me/${sellerWa}?text=${encodeURIComponent(
                `Hi ${hook.shopName}! I just placed order #${submittedOrderNo}${
                  submittedSummary && submittedSummary.total > 0
                    ? ` (${currencySym} ${submittedSummary.total.toLocaleString()})`
                    : ''
                }.`
              )}`
            : '';
          return (
            <div className="p-6 sm:p-8 text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Order Received!
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Thank you, {customerName}. Your order has been sent directly to{' '}
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {hook.shopName}
                  </span>
                  .
                </p>
              </div>

              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500">Order #</span>
                <span className="font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {submittedOrderNo}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(submittedOrderNo)
                      .then(() => {
                        setCopiedOrderNo(true);
                        setTimeout(() => setCopiedOrderNo(false), 2000);
                      })
                      .catch(() => {});
                  }}
                  aria-label="Copy order number"
                  className="p-1 rounded text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                >
                  {copiedOrderNo ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {submittedSummary && (
                <div className="text-left rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    Order Summary
                  </p>
                  <div className="space-y-1 text-slate-600 dark:text-slate-400">
                    {submittedSummary.items.map((it) => (
                      <div key={it.id} className="flex justify-between gap-2">
                        <span className="truncate">
                          {it.qty}× {it.name}
                        </span>
                        {it.price > 0 && (
                          <span className="font-mono tabular-nums shrink-0">
                            {currencySym} {(it.qty * it.price).toLocaleString()}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <span>Total ({submittedSummary.paymentMethod})</span>
                    <span className="font-mono tabular-nums">
                      {submittedSummary.total > 0
                        ? `${currencySym} ${submittedSummary.total.toLocaleString()}`
                        : 'Confirmed by store'}
                    </span>
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {autoConfirmSent
                  ? `A confirmation message has been sent to your WhatsApp from ${hook.shopName}.`
                  : 'You will receive a confirmation message on WhatsApp shortly.'}
              </p>

              <div className="space-y-2 pt-1">
                {sellerMsg && (
                  <a
                    href={sellerMsg}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Message {hook.shopName} on WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedOrderNo(null);
                    setSubmittedSummary(null);
                    setSelectedCatalog({});
                    setAppliedPromo(null);
                    setPromoInput('');
                    setPromoError('');
                    setItems([{ id: `it_${Date.now()}`, name: '', qty: 1, price: 0 }]);
                    setNotes('');
                    setCopiedOrderNo(false);
                  }}
                  className="w-full px-4 py-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Place Another Order
                </button>
              </div>
            </div>
          );
        })() : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            {/* Branded Store Header */}
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-start gap-3.5">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={hook.shopName}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <PackageCheck className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {hook.shopName}
                </h1>
                {hook.shopTagline ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {hook.shopTagline}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Quick Order Form · Direct to Store
                  </p>
                )}
                {(hook.deliveryEstimate || region.defaultDeliveryEstimate) && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1.5">
                    <Clock className="w-3 h-3" />
                    <span>
                      Est. delivery: {hook.deliveryEstimate || region.defaultDeliveryEstimate}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="p-6 space-y-4">
              {/* Interactive Product Catalog */}
              {availableProducts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Choose Products *
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCustomItems((v) => !v)}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      {showCustomItems ? 'Hide custom item' : '+ Custom item'}
                    </button>
                  </div>

                  {availableProducts.length >= 6 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={productQuery}
                        onChange={(e) => setProductQuery(e.target.value)}
                        placeholder="Search products..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                    </div>
                  )}

                  {categories.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setActiveCategory(cat)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
                            activeCategory === cat
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-slate-50 dark:bg-[#0B0F14] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {visibleProducts.map((p) => {
                      const qty = selectedCatalog[p.id] || 0;
                      const safeImg = getSafeHttpsUrl(p.imageUrl);
                      const outOfStock = typeof p.stock === 'number' && p.stock === 0;
                      const atStockCap = typeof p.stock === 'number' && qty >= p.stock;
                      return (
                        <div
                          key={p.id}
                          className={`p-2.5 rounded-xl border flex items-center gap-3 transition-colors ${
                            outOfStock
                              ? 'opacity-60 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14]'
                              : qty > 0
                              ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-700 dark:bg-emerald-950/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0F14]'
                          }`}
                        >
                          {safeImg ? (
                            <img
                              src={safeImg}
                              alt={p.name}
                              className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {p.name}
                            </p>
                            {(p.description || p.category) && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {p.description || p.category}
                              </p>
                            )}
                            <div className="flex items-center gap-2 mt-0.5">
                              <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {currencySym} {p.price.toLocaleString()}
                              </p>
                              {outOfStock ? (
                                <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                                  Out of stock
                                </span>
                              ) : typeof p.stock === 'number' && p.stock <= 5 ? (
                                <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                  Only {p.stock} left
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {outOfStock ? (
                            <span className="px-2.5 py-1 text-[10px] font-semibold rounded-md bg-slate-200 dark:bg-slate-800 text-slate-500 shrink-0">
                              Sold out
                            </span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => adjustCatalogQty(p, 1)}
                              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#111820] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-emerald-600 shrink-0"
                            >
                              Add
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                aria-label={`Decrease quantity of ${p.name}`}
                                onClick={() => adjustCatalogQty(p, -1)}
                                className="w-7 h-7 rounded-lg bg-white dark:bg-[#111820] border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-6 text-center text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={atStockCap}
                                aria-label={`Increase quantity of ${p.name}`}
                                onClick={() => adjustCatalogQty(p, 1)}
                                className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center disabled:opacity-40"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Custom Item Inputs */}
              {showCustomItems && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {availableProducts.length > 0 ? 'Custom Item(s)' : 'Product(s) *'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => [
                          ...prev,
                          { id: `it_${Date.now()}`, name: '', qty: 1, price: 0 },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add item
                    </button>
                  </div>

                  {items.map((item, idx) => (
                    <div key={item.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        required={availableProducts.length === 0 && idx === 0}
                        value={item.name}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === item.id ? { ...it, name: e.target.value } : it
                            )
                          )
                        }
                        placeholder="Product name / size / color"
                        className="col-span-6 px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={item.qty}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === item.id
                                ? { ...it, qty: Math.max(1, Number(e.target.value) || 1) }
                                : it
                            )
                          )
                        }
                        title="Quantity"
                        className="col-span-2 px-2 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 font-mono text-center"
                      />
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={item.price || ''}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === item.id
                                ? { ...it, price: Math.max(0, Number(e.target.value) || 0) }
                                : it
                            )
                          )
                        }
                        placeholder="Price"
                        title="Unit price (optional)"
                        className="col-span-3 px-2 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 font-mono text-right"
                      />
                      {items.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => prev.filter((it) => it.id !== item.id))
                          }
                          aria-label="Remove item"
                          className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <div className="col-span-1" />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Customer Details (Region-Localized) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Full Name *
                  </span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={region.namePlaceholder}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    WhatsApp / Phone *
                  </span>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={region.phonePlaceholder}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    City *
                  </span>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={region.cityPlaceholder}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Payment Method
                  </span>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {region.paymentOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Full Delivery Address *
                </span>
                <textarea
                  required
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={region.addressPlaceholder}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Notes (Optional)
                </span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Size, color, or delivery instructions"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </label>

              {/* Advance Payment Instructions */}
              {hook.advancePaymentInstructions &&
                (paymentMethod === 'Bank Transfer' || paymentMethod === 'EasyPaisa / JazzCash') && (
                  <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/60 p-3.5 space-y-1">
                    <p className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                      Payment Instructions
                    </p>
                    <p className="text-xs text-sky-800 dark:text-sky-300 whitespace-pre-line leading-relaxed">
                      {hook.advancePaymentInstructions}
                    </p>
                  </div>
                )}

              {/* Promo Code Input */}
              {hasActivePromos && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Promo code (optional)"
                        className="w-full pl-8 pr-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    {appliedPromo ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedPromo(null);
                          setPromoInput('');
                          setPromoError('');
                        }}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shrink-0"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                  {promoError && <p className="text-[11px] text-red-600 dark:text-red-400">{promoError}</p>}
                  {matchedPromo && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      Code {matchedPromo.code} applied (
                      {matchedPromo.type === 'percent'
                        ? `${matchedPromo.value}% off`
                        : `${currencySym} ${matchedPromo.value.toLocaleString()} off`}
                      ).
                    </p>
                  )}
                </div>
              )}

              {/* Free Delivery Progress */}
              {freeThreshold > 0 && subtotal > 0 && (
                <div
                  className={`rounded-lg px-3 py-2.5 text-xs font-medium space-y-1.5 ${
                    qualifiesFreeDelivery
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/50'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-900/50'
                  }`}
                >
                  <p>
                    {qualifiesFreeDelivery
                      ? 'Free delivery unlocked!'
                      : `Add ${currencySym} ${(freeThreshold - subtotal).toLocaleString()} more for Free Delivery.`}
                  </p>
                  <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        qualifiesFreeDelivery ? 'bg-emerald-600' : 'bg-amber-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((subtotal / freeThreshold) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {combinedItems.length > 0 && subtotal > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {currencySym} {subtotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Delivery</span>
                    <span className="font-mono tabular-nums">
                      {deliveryFee > 0 ? `${currencySym} ${deliveryFee.toLocaleString()}` : 'FREE'}
                    </span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Discount{matchedPromo ? ` (${matchedPromo.code})` : ''}</span>
                      <span className="font-mono tabular-nums">
                        -{currencySym} {discount.toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-sm text-slate-900 dark:text-slate-100 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span>Estimated Total</span>
                    <span className="font-mono tabular-nums">
                      {currencySym} {total.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              {error && (
                <p className="text-xs text-red-700 dark:text-red-400 text-center">{error}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {submitting
                    ? 'Placing Order...'
                    : subtotal > 0
                    ? `Place Order · ${currencySym} ${total.toLocaleString()}`
                    : 'Place Order'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
      <p className="mt-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
        Powered by{' '}
        <a
          href="https://whatsapp-order-confirmation.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
        >
          WhatsApp Order Confirmation
        </a>
      </p>
    </div>
  );
}
