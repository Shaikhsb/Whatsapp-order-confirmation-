import { useMemo } from 'react';
import { Printer, X } from 'lucide-react';
import {
  calcOrderSubtotal,
  calcOrderTotal,
  type Order,
  type ShopSettings,
  type UiLang,
} from '../types';
import {
  cleanWhatsAppPhone,
  formatCurrencyAmount,
} from '../lib/templates';
import { encodeQr, renderQrToSvg } from '../lib/qr';
import { getPaymentLabel, getSafeHttpsUrl } from '../lib/regions';
import { t } from '../lib/i18n';

interface SlipModalProps {
  uiLang: UiLang;
  order: Order;
  settings: ShopSettings;
  onClose: () => void;
}

export function SlipModal({ uiLang, order, settings, onClose }: SlipModalProps) {
  const subtotal = calcOrderSubtotal(order);
  const total = calcOrderTotal(order);
  const cleanPhone = cleanWhatsAppPhone(order.phone, settings.countryCode);
  const logoUrl = getSafeHttpsUrl(settings.shopLogoUrl);

  const qrDataUrl = useMemo(() => {
    try {
      const target = cleanPhone
        ? `https://wa.me/${cleanPhone}`
        : `Order #${order.orderNumber} - ${order.customerName}`;
      const qr = encodeQr(target, 'M');
      const svg = renderQrToSvg(qr, '#000000', '#FFFFFF', 2);
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch {
      return '';
    }
  }, [cleanPhone, order.orderNumber, order.customerName]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t(uiLang, 'Dispatch / COD Order Slip', 'Parcel / COD Slip')}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-slate-100 dark:bg-[#0B0F14]">
          <div
            id="printable-slip"
            className="bg-white text-slate-900 p-6 rounded-lg border border-slate-300 space-y-4 font-sans"
          >
            <div className="flex items-start justify-between gap-4 border-b border-dashed border-slate-400 pb-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {logoUrl && (
                  <img
                    src={logoUrl}
                    alt={settings.shopName}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="text-lg font-bold leading-tight">{settings.shopName}</h3>
                  {settings.shopTagline && (
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {settings.shopTagline}
                    </p>
                  )}
                  {settings.shopPhone && (
                    <p className="text-xs font-mono text-slate-600 mt-0.5">{settings.shopPhone}</p>
                  )}
                </div>
              </div>
              <div className="text-right font-mono shrink-0">
                <p className="text-sm font-bold">#{order.orderNumber}</p>
                <p className="text-xs text-slate-600">{order.date}</p>
                {settings.deliveryEstimate && (
                  <p className="text-[10px] font-sans text-slate-500 mt-0.5">
                    Est: {settings.deliveryEstimate}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <p className="font-bold text-slate-500">DELIVER TO:</p>
              <p className="text-sm font-bold">{order.customerName}</p>
              <p className="font-mono font-medium">{order.phone}</p>
              <p className="text-slate-700">
                {order.address}
                {order.city ? `, ${order.city}` : ''}
              </p>
            </div>

            <table className="w-full text-xs border-y border-dashed border-slate-400">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1.5">Item</th>
                  <th className="py-1.5 text-center">Qty</th>
                  <th className="py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((it) => (
                  <tr key={it.id} className="border-t border-slate-200">
                    <td className="py-1.5 pr-2 font-medium">{it.name}</td>
                    <td className="py-1.5 text-center font-mono">{it.qty}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">
                      {formatCurrencyAmount(it.qty * it.price, settings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatCurrencyAmount(subtotal, settings)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery</span>
                <span>
                  {order.deliveryFee > 0 ? formatCurrencyAmount(order.deliveryFee, settings) : 'FREE'}
                </span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span>-{formatCurrencyAmount(order.discount, settings)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold pt-2 border-t border-slate-900">
                <span>
                  {order.paymentStatus === 'Paid'
                    ? 'PAID'
                    : getPaymentLabel(order.paymentMethod, settings.currency)}
                </span>
                <span>{formatCurrencyAmount(total, settings)}</span>
              </div>
            </div>

            {(order.courier || order.trackingNumber || order.notes) && (
              <div className="text-xs border-t border-dashed border-slate-300 pt-2 space-y-0.5">
                {order.courier && (
                  <p>
                    <span className="font-semibold">Courier:</span> {order.courier}{' '}
                    {order.trackingNumber ? `(${order.trackingNumber})` : ''}
                  </p>
                )}
                {order.notes && (
                  <p className="text-slate-600">
                    <span className="font-semibold">Note:</span> {order.notes}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-dashed border-slate-400">
              <div className="text-[11px] text-slate-500 leading-snug max-w-[190px]">
                Scan QR code to contact customer on WhatsApp directly.
              </div>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR for order ${order.orderNumber}`}
                  className="w-16 h-16 border border-slate-200 rounded"
                />
              )}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t(uiLang, 'Close', 'Band Karain')}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Printer className="w-4 h-4" />
            <span>{t(uiLang, 'Print Slip', 'Print / PDF')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
