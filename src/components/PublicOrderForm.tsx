import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, MessageCircle, PackageCheck, Plus, Trash2, XCircle } from 'lucide-react';
import { CURRENCIES, type OrderItem, type PaymentMethod, type StoreHookDoc } from '../types';
import { fetchPublicStoreHook, submitPublicOrderForm } from '../lib/firestoreStore';
import { buildWhatsAppUrl } from '../lib/templates';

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
  const [items, setItems] = useState<OrderItem[]>([
    { id: 'it_1', name: '', qty: 1, price: 0 },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [submittedOrderNo, setSubmittedOrderNo] = useState<string | null>(null);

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

  const currencySym = hook ? CURRENCIES[hook.currency]?.symbol || hook.currency : '';
  const subtotal = items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const total = subtotal + (hook?.defaultDeliveryFee || 0);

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
    const validItems = items.filter((it) => it.name.trim());
    if (validItems.length === 0) {
      setError('Please enter the product name you want to order.');
      return;
    }

    setSubmitting(true);
    try {
      const orderNumber = await submitPublicOrderForm(hook, {
        customerName: customerName.trim(),
        phone: phone.trim(),
        city: city.trim(),
        address: address.trim(),
        items: validItems,
        paymentMethod,
        notes: notes.trim(),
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
        ) : submittedOrderNo ? (
          (() => {
            const validItems = items.filter((it) => it.name.trim());
            const itemsText = validItems
              .map((it) =>
                it.price > 0
                  ? `• ${it.qty}× ${it.name} — ${currencySym} ${(it.qty * it.price).toLocaleString()}`
                  : `• ${it.qty}× ${it.name}`
              )
              .join('\n');
            const summaryLines = [
              `Hello *${hook.shopName}*! I just placed order *#${submittedOrderNo}*:`,
              '',
              itemsText,
              subtotal > 0 ? `\n*Total (${paymentMethod}):* ${currencySym} ${total.toLocaleString()}` : `*Payment:* ${paymentMethod}`,
              `\n*Name:* ${customerName.trim()}`,
              `*Phone:* ${phone.trim()}`,
              `*Address:* ${address.trim()}${city.trim() ? `, ${city.trim()}` : ''}`,
              notes.trim() ? `*Note:* ${notes.trim()}` : '',
              '',
              'Please confirm my order. Thank you!',
            ]
              .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
              .join('\n');

            const hasShopPhone = Boolean(hook.shopPhone && hook.shopPhone.replace(/\D/g, '').length >= 7);
            const waConfirmUrl = hasShopPhone
              ? buildWhatsAppUrl(hook.shopPhone || '', summaryLines, hook.countryCode || '92')
              : '';

            return (
              <div className="p-8 text-center space-y-5">
                <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                    Order Received!
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Thank you, {customerName}. Your order{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      #{submittedOrderNo}
                    </span>{' '}
                    has been sent to <span className="font-medium">{hook.shopName}</span>.
                  </p>
                </div>

                {hasShopPhone ? (
                  <div className="space-y-2.5">
                    <a
                      href={waConfirmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Confirm Order on WhatsApp</span>
                    </a>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tap above to send your ready confirmation message directly to {hook.shopName} on WhatsApp.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    You will receive a confirmation message on WhatsApp shortly.
                  </p>
                )}
              </div>
            );
          })()
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <PackageCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {hook.shopName}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Quick Order Form · Direct to Store
                </p>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Full Name *
                  </span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Ayesha Khan"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    WhatsApp Number *
                  </span>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0300-1234567"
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
                    placeholder="Lahore / Karachi"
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
                    <option value="COD">Cash on Delivery (COD)</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="EasyPaisa / JazzCash">EasyPaisa / JazzCash</option>
                    <option value="Paid Online">Paid Online</option>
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
                  placeholder="House #, Street, Area / Sector"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
                />
              </label>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Product(s) *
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
                      required={idx === 0}
                      value={item.name}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it) => (it.id === item.id ? { ...it, name: e.target.value } : it))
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
                        onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}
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

              {subtotal > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{currencySym} {subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Delivery</span>
                    <span className="font-mono tabular-nums">
                      {hook.defaultDeliveryFee > 0 ? `${currencySym} ${hook.defaultDeliveryFee.toLocaleString()}` : 'FREE'}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-sm text-slate-900 dark:text-slate-100 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span>Estimated Total</span>
                    <span className="font-mono tabular-nums">{currencySym} {total.toLocaleString()}</span>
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
                <span>{submitting ? 'Placing Order...' : 'Place Order'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
