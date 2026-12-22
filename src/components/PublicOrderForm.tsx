import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Loader2,
  Minus,
  PackageCheck,
  Plus,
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
  const [showCustomItems, setShowCustomItems] = useState(false);
  const [items, setItems] = useState<OrderItem[]>([
    { id: 'it_1', name: '', qty: 1, price: 0 },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [submittedOrderNo, setSubmittedOrderNo] = useState<string | null>(null);
  const [autoConfirmSent, setAutoConfirmSent] = useState(false);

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
  const total = subtotal + (hook?.defaultDeliveryFee || 0);

  const adjustCatalogQty = (productId: string, delta: number) => {
    setSelectedCatalog((prev) => {
      const nextQty = Math.max(0, Math.min(99, (prev[productId] || 0) + delta));
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[productId];
        return clone;
      }
      return { ...prev, [productId]: nextQty };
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
        paymentMethod: payload.paymentMethod,
        notes: payload.notes,
      });
      setAutoConfirmSent(false);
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
        ) : submittedOrderNo ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                Order Received!
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Thank you, {customerName}. Your order{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  #{submittedOrderNo}
                </span>{' '}
                has been sent directly to <span className="font-medium">{hook.shopName}</span>.
              </p>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {autoConfirmSent
                ? `A confirmation message has been sent to your WhatsApp from ${hook.shopName}.`
                : 'You will receive a confirmation message on WhatsApp shortly.'}
            </p>
          </div>
        ) : (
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

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {availableProducts.map((p) => {
                      const qty = selectedCatalog[p.id] || 0;
                      const safeImg = getSafeHttpsUrl(p.imageUrl);
                      return (
                        <div
                          key={p.id}
                          className={`p-2.5 rounded-xl border flex items-center gap-3 transition-colors ${
                            qty > 0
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
                            {p.description && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {p.description}
                              </p>
                            )}
                            <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                              {currencySym} {p.price.toLocaleString()}
                            </p>
                          </div>

                          {qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => adjustCatalogQty(p.id, 1)}
                              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#111820] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-emerald-600 shrink-0"
                            >
                              Add
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                aria-label={`Decrease quantity of ${p.name}`}
                                onClick={() => adjustCatalogQty(p.id, -1)}
                                className="w-7 h-7 rounded-lg bg-white dark:bg-[#111820] border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-6 text-center text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase quantity of ${p.name}`}
                                onClick={() => adjustCatalogQty(p.id, 1)}
                                className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center"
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
                      {hook.defaultDeliveryFee > 0
                        ? `${currencySym} ${hook.defaultDeliveryFee.toLocaleString()}`
                        : 'FREE'}
                    </span>
                  </div>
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
    </div>
  );
}
