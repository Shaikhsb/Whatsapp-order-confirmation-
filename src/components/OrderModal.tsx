import { useMemo, useState } from 'react';
import { AlertTriangle, MessageCircle, Plus, Trash2, UserCheck, X } from 'lucide-react';
import {
  COURIERS,
  ORDER_STATUS_META,
  calcOrderSubtotal,
  calcOrderTotal,
  type Order,
  type OrderItem,
  type OrderStatus,
  type PaymentMethod,
  type ShopSettings,
  type UiLang,
} from '../types';
import { formatCurrencyAmount } from '../lib/templates';
import { getRegionProfile, normalizePhoneKey } from '../lib/regions';
import { getTodayIso, t } from '../lib/i18n';
import type { ParsedOrderDraft } from '../lib/parser';

interface OrderModalProps {
  uiLang: UiLang;
  settings: ShopSettings;
  existingOrders?: Order[];
  editingOrder?: Order | null;
  prefillDraft?: ParsedOrderDraft | null;
  onClose: () => void;
  onSave: (order: Order, isNew: boolean, openWhatsApp: boolean) => void;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function OrderModal({
  uiLang,
  settings,
  existingOrders = [],
  editingOrder,
  prefillDraft,
  onClose,
  onSave,
}: OrderModalProps) {
  const isNew = !editingOrder;
  const region = getRegionProfile(settings.currency);
  const defaultOrderNum = `${settings.orderPrefix}${settings.nextOrderSeq}`;

  const [orderNumber, setOrderNumber] = useState(editingOrder?.orderNumber || defaultOrderNum);
  const [date, setDate] = useState(editingOrder?.date || getTodayIso());
  const [customerName, setCustomerName] = useState(
    editingOrder?.customerName || prefillDraft?.customerName || ''
  );
  const [phone, setPhone] = useState(editingOrder?.phone || prefillDraft?.phone || '');
  const [city, setCity] = useState(editingOrder?.city || prefillDraft?.city || '');
  const [address, setAddress] = useState(editingOrder?.address || prefillDraft?.address || '');
  const [items, setItems] = useState<OrderItem[]>(
    editingOrder?.items?.length
      ? editingOrder.items
      : prefillDraft?.items?.length
      ? prefillDraft.items
      : [{ id: makeId('it'), name: '', qty: 1, price: 0 }]
  );
  const [deliveryFee, setDeliveryFee] = useState(
    String(editingOrder?.deliveryFee ?? settings.defaultDeliveryFee)
  );
  const [discount, setDiscount] = useState(String(editingOrder?.discount ?? 0));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    editingOrder?.paymentMethod || prefillDraft?.paymentMethod || 'COD'
  );
  const [paymentStatus, setPaymentStatus] = useState<'Unpaid' | 'Paid'>(
    editingOrder?.paymentStatus || (prefillDraft?.paymentMethod === 'Paid Online' ? 'Paid' : 'Unpaid')
  );
  const [status, setStatus] = useState<OrderStatus>(editingOrder?.status || 'pending');
  const [courier, setCourier] = useState(editingOrder?.courier || '');
  const [trackingNumber, setTrackingNumber] = useState(editingOrder?.trackingNumber || '');
  const [notes, setNotes] = useState(editingOrder?.notes || prefillDraft?.notes || '');
  const [error, setError] = useState('');

  const numericDelivery = Math.max(0, parseFloat(deliveryFee) || 0);
  const numericDiscount = Math.max(0, parseFloat(discount) || 0);

  const subtotal = useMemo(() => calcOrderSubtotal({ items }), [items]);
  const total = useMemo(
    () => calcOrderTotal({ items, deliveryFee: numericDelivery, discount: numericDiscount }),
    [items, numericDelivery, numericDiscount]
  );

  const customerMatch = useMemo(() => {
    const key = normalizePhoneKey(phone);
    if (!key || key.length < 7) return null;
    const matches = existingOrders
      .filter((o) => o.id !== editingOrder?.id && normalizePhoneKey(o.phone) === key)
      .sort((a, b) => b.createdAt - a.createdAt);
    if (matches.length === 0) return null;
    let cancelled = 0;
    let delivered = 0;
    for (const o of matches) {
      if (o.status === 'cancelled') cancelled++;
      if (o.status === 'delivered') delivered++;
    }
    return {
      total: matches.length,
      cancelled,
      delivered,
      latest: matches[0],
    };
  }, [phone, existingOrders, editingOrder?.id]);

  const updateItem = (id: string, field: keyof OrderItem, value: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (field === 'qty') return { ...it, qty: Math.max(1, parseInt(value, 10) || 1) };
        if (field === 'price') return { ...it, price: Math.max(0, parseFloat(value) || 0) };
        return { ...it, name: value };
      })
    );
  };

  const addItem = () => {
    setItems((prev) => [...prev, { id: makeId('it'), name: '', qty: 1, price: 0 }]);
  };

  const removeItem = (id: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  };

  const submit = (openWhatsApp: boolean) => {
    if (!customerName.trim()) {
      setError(t(uiLang, 'Customer name is required.', 'Customer ka naam zaroori hai.'));
      return;
    }
    if (!phone.trim()) {
      setError(t(uiLang, 'WhatsApp phone number is required.', 'WhatsApp number zaroori hai.'));
      return;
    }
    const cleanItems = items
      .map((it) => ({ ...it, name: it.name.trim() }))
      .filter((it) => it.name.length > 0);
    if (cleanItems.length === 0) {
      setError(t(uiLang, 'Add at least one item name.', 'Kam az kam ek item ka naam likhain.'));
      return;
    }

    const order: Order = {
      id: editingOrder?.id || makeId('ord'),
      orderNumber: orderNumber.trim() || defaultOrderNum,
      customerName: customerName.trim(),
      phone: phone.trim(),
      city: city.trim(),
      address: address.trim(),
      items: cleanItems,
      deliveryFee: numericDelivery,
      discount: numericDiscount,
      ...(editingOrder?.promoCode ? { promoCode: editingOrder.promoCode } : {}),
      paymentMethod,
      paymentStatus,
      status,
      ...(editingOrder?.statusHistory ? { statusHistory: editingOrder.statusHistory } : {}),
      courier: courier.trim(),
      trackingNumber: trackingNumber.trim(),
      notes: notes.trim(),
      date: date || getTodayIso(),
      createdAt: editingOrder?.createdAt || Date.now(),
      lastMessagedAt: editingOrder?.lastMessagedAt,
      ...(editingOrder?.confirmToken ? { confirmToken: editingOrder.confirmToken } : {}),
    };

    onSave(order, isNew, openWhatsApp);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isNew
              ? t(uiLang, 'New Order', 'Naya Order Darj Karain')
              : `${t(uiLang, 'Edit Order', 'Order Edit Karain')} #${editingOrder.orderNumber}`}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg">
              {error}
            </div>
          )}

          {/* Order Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Order #', 'Order Number')}
              </span>
              <input
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Order Date', 'Tareekh')}
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Status', 'Status')}
              </span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OrderStatus)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {t(uiLang, ORDER_STATUS_META[st].en, ORDER_STATUS_META[st].ur)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Customer */}
          <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t(uiLang, 'Customer Details', 'Customer ki Tafseel')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t(uiLang, 'Full Name *', 'Naam *')}
                </span>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setError('');
                  }}
                  placeholder={region.namePlaceholder}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t(uiLang, 'WhatsApp Number *', 'WhatsApp Number *')}
                </span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setError('');
                  }}
                  placeholder={region.phonePlaceholder}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t(uiLang, 'City', 'Shehr')}
                </span>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={region.cityPlaceholder}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t(uiLang, 'Delivery Address', 'Mukammal Pata')}
                </span>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={region.addressPlaceholder}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            {customerMatch && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border text-xs ${
                  customerMatch.cancelled > 0
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {customerMatch.cancelled > 0 ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <UserCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span className="font-medium">
                    {customerMatch.cancelled > 0
                      ? `${customerMatch.cancelled} previous cancelled order${customerMatch.cancelled > 1 ? 's' : ''} (${customerMatch.total} total) — verify before shipping COD.`
                      : `Returning buyer · ${customerMatch.total} previous order${customerMatch.total > 1 ? 's' : ''}${
                          customerMatch.delivered > 0 ? ` (${customerMatch.delivered} delivered)` : ''
                        }`}
                  </span>
                </div>
                {isNew &&
                  (customerMatch.latest.customerName ||
                    customerMatch.latest.city ||
                    customerMatch.latest.address) &&
                  (customerName.trim() !== customerMatch.latest.customerName ||
                    city.trim() !== customerMatch.latest.city ||
                    address.trim() !== customerMatch.latest.address) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (customerMatch.latest.customerName) {
                          setCustomerName(customerMatch.latest.customerName);
                        }
                        if (customerMatch.latest.city) setCity(customerMatch.latest.city);
                        if (customerMatch.latest.address) setAddress(customerMatch.latest.address);
                      }}
                      className="font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      Fill last details
                    </button>
                  )}
              </div>
            )}
          </div>

          {/* Line Items */}
          <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t(uiLang, 'Order Items', 'Order ka Samaan')}
              </h3>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t(uiLang, 'Add item', 'Item jorein')}</span>
              </button>
            </div>

            <div className="space-y-2">
              {items.map((it) => (
                <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={it.name}
                    onChange={(e) => updateItem(it.id, 'name', e.target.value)}
                    placeholder={t(uiLang, 'Product name & size/color', 'Item ka naam / size / rang')}
                    className="col-span-6 px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min="1"
                    value={it.qty}
                    onChange={(e) => updateItem(it.id, 'qty', e.target.value)}
                    aria-label="Quantity"
                    className="col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums text-center bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={it.price}
                    onChange={(e) => updateItem(it.id, 'price', e.target.value)}
                    aria-label="Unit price"
                    className="col-span-3 px-2.5 py-2 text-sm font-mono tabular-nums text-right bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(it.id)}
                    aria-label="Remove item"
                    disabled={items.length <= 1}
                    className="col-span-1 flex justify-center p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Pricing & Payment */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Delivery Fee', 'Delivery')}
              </span>
              <input
                type="number"
                min="0"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Discount', 'Discount')}
              </span>
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Payment', 'Payment')}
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
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Payment Status', 'Adaigi')}
              </span>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as 'Unpaid' | 'Paid')}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Unpaid">{t(uiLang, 'Unpaid', 'Baqi')}</option>
                <option value="Paid">{t(uiLang, 'Paid', 'Mil Gaye')}</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 text-sm">
            <span className="text-slate-600 dark:text-slate-400 font-mono tabular-nums text-xs">
              {t(uiLang, 'Subtotal', 'Subtotal')}: {formatCurrencyAmount(subtotal, settings)}
            </span>
            <span className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {t(uiLang, 'Total', 'Kul Bill')}: {formatCurrencyAmount(total, settings)}
            </span>
          </div>

          {/* Courier & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Courier (Optional)', 'Courier (Agar bheja ho)')}
              </span>
              <select
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">{t(uiLang, 'Select courier...', 'Select karain...')}</option>
                {COURIERS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Tracking Number (Optional)', 'Tracking Number')}
              </span>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="e.g. 778902134"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Internal Notes', 'Note (Optional)')}
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t(uiLang, 'e.g. Call before delivery, gift wrap', 'Maslan delivery se pehle call karain')}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t(uiLang, 'Cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={() => submit(false)}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100"
          >
            {t(uiLang, 'Save Order', 'Save Karain')}
          </button>
          <button
            type="button"
            onClick={() => submit(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{t(uiLang, 'Save & Send WhatsApp', 'Save & WhatsApp Bhein')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
