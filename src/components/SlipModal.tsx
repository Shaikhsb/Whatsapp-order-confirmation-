import { useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import {
  calcOrderSubtotal,
  calcOrderTotal,
  type Order,
  type ShopSettings,
  type UiLang,
} from '../types';
import { cleanWhatsAppPhone, formatCurrencyAmount } from '../lib/templates';
import { encodeQr, renderQrToSvg } from '../lib/qr';
import { getPaymentLabel, getSafeHttpsUrl } from '../lib/regions';
import { t } from '../lib/i18n';

interface SlipModalProps {
  uiLang: UiLang;
  orders: Order[];
  settings: ShopSettings;
  onClose: () => void;
}

function SingleSlipCard({
  order,
  settings,
  thermal,
}: {
  order: Order;
  settings: ShopSettings;
  thermal: boolean;
}) {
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
      className={`slip-card bg-white text-slate-900 rounded-lg border border-slate-300 font-sans ${
        thermal ? 'slip-thermal p-4 space-y-2.5 max-w-[360px] mx-auto' : 'p-6 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-dashed border-slate-400 pb-2.5">
        <div className="flex items-start gap-2 min-w-0">
          {logoUrl && (
            <img
              src={logoUrl}
              alt={settings.shopName}
              className={`${thermal ? 'w-8 h-8' : 'w-10 h-10'} rounded-lg object-cover border border-slate-200 shrink-0`}
            />
          )}
          <div className="min-w-0">
            <h3 className={`${thermal ? 'text-sm' : 'text-lg'} font-bold leading-tight truncate`}>
              {settings.shopName}
            </h3>
            {!thermal && settings.shopTagline && (
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {settings.shopTagline}
              </p>
            )}
            {settings.shopPhone && (
              <p className="text-[11px] font-mono text-slate-600 mt-0.5">{settings.shopPhone}</p>
            )}
          </div>
        </div>
        <div className="text-right font-mono shrink-0">
          <p className={`${thermal ? 'text-xs' : 'text-sm'} font-bold`}>#{order.orderNumber}</p>
          <p className="text-[11px] text-slate-600">{order.date}</p>
          {settings.deliveryEstimate && !thermal && (
            <p className="text-[10px] font-sans text-slate-500 mt-0.5">
              Est: {settings.deliveryEstimate}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-0.5 text-xs">
        <p className="font-bold text-slate-500 text-[10px] tracking-wide">DELIVER TO:</p>
        <p className={`${thermal ? 'text-base' : 'text-sm'} font-bold`}>{order.customerName}</p>
        <p className="font-mono font-semibold">{order.phone}</p>
        <p className="text-slate-700 leading-snug">
          {order.address}
          {order.city ? `, ${order.city}` : ''}
        </p>
      </div>

      <table className="w-full text-xs border-y border-dashed border-slate-400">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-1">Item</th>
            <th className="py-1 text-center">Qty</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((it) => (
            <tr key={it.id} className="border-t border-slate-200">
              <td className="py-1 pr-2 font-medium">{it.name}</td>
              <td className="py-1 text-center font-mono">{it.qty}</td>
              <td className="py-1 text-right font-mono tabular-nums">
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
            <span>Discount{order.promoCode ? ` (${order.promoCode})` : ''}</span>
            <span>-{formatCurrencyAmount(order.discount, settings)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm font-bold pt-1.5 border-t border-slate-900">
          <span>
            {order.paymentStatus === 'Paid'
              ? 'PAID'
              : getPaymentLabel(order.paymentMethod, settings.currency)}
          </span>
          <span>{formatCurrencyAmount(total, settings)}</span>
        </div>
      </div>

      {(order.courier || order.trackingNumber || order.notes) && (
        <div className="text-[11px] border-t border-dashed border-slate-300 pt-2 space-y-0.5">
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

      <div className="flex items-center justify-between pt-2 border-t border-dashed border-slate-400">
        <div className="text-[10px] text-slate-500 leading-snug max-w-[180px]">
          Scan QR to contact customer on WhatsApp directly.
        </div>
        {qrDataUrl && (
          <img
            src={qrDataUrl}
            alt={`QR for order ${order.orderNumber}`}
            className={`${thermal ? 'w-14 h-14' : 'w-16 h-16'} border border-slate-200 rounded`}
          />
        )}
      </div>
    </div>
  );
}

export function SlipModal({ uiLang, orders, settings, onClose }: SlipModalProps) {
  const [format, setFormat] = useState<'standard' | 'thermal'>('thermal');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {orders.length > 1
                ? `Print ${orders.length} Shipping Labels`
                : t(uiLang, 'Dispatch / COD Order Slip', 'Parcel / COD Slip')}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setFormat('thermal')}
                className={`px-2 py-1 rounded-md transition-colors ${
                  format === 'thermal'
                    ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                4×6 Thermal
              </button>
              <button
                type="button"
                onClick={() => setFormat('standard')}
                className={`px-2 py-1 rounded-md transition-colors ${
                  format === 'standard'
                    ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Standard
              </button>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-slate-100 dark:bg-[#0B0F14]">
          <div id="printable-slip" className="space-y-4">
            {orders.map((order) => (
              <SingleSlipCard
                key={order.id}
                order={order}
                settings={settings}
                thermal={format === 'thermal'}
              />
            ))}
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
            <span>
              {orders.length > 1
                ? `Print ${orders.length} Labels`
                : format === 'thermal'
                ? 'Print 4×6 Label'
                : t(uiLang, 'Print Slip', 'Print / PDF')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
