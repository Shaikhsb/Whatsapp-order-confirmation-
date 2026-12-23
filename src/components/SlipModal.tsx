import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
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

function escapeHtml(value: string | number | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildQrDataUrl(order: Order, countryCode: string): string {
  try {
    const cleanPhone = cleanWhatsAppPhone(order.phone, countryCode);
    const target = cleanPhone
      ? `https://wa.me/${cleanPhone}`
      : `Order #${order.orderNumber} - ${order.customerName}`;
    const qr = encodeQr(target, 'M');
    const svg = renderQrToSvg(qr, '#000000', '#FFFFFF', 2);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return '';
  }
}

function buildPrintableHtml(
  orders: Order[],
  settings: ShopSettings,
  thermal: boolean
): string {
  const logoUrl = getSafeHttpsUrl(settings.shopLogoUrl);
  const cards = orders
    .map((order) => {
      const subtotal = calcOrderSubtotal(order);
      const total = calcOrderTotal(order);
      const qrDataUrl = buildQrDataUrl(order, settings.countryCode);
      const payLabel =
        order.paymentStatus === 'Paid'
          ? 'PAID'
          : getPaymentLabel(order.paymentMethod, settings.currency);

      const rows = order.items
        .map(
          (it) => `
            <tr>
              <td class="item-name">${escapeHtml(it.name)}</td>
              <td class="center mono">${escapeHtml(it.qty)}</td>
              <td class="right mono">${escapeHtml(formatCurrencyAmount(it.qty * it.price, settings))}</td>
            </tr>`
        )
        .join('');

      return `
        <section class="slip ${thermal ? 'thermal' : 'standard'}">
          <div class="header">
            <div class="brand">
              ${logoUrl ? `<img class="logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(settings.shopName)}" />` : ''}
              <div>
                <h1 class="shop">${escapeHtml(settings.shopName)}</h1>
                ${!thermal && settings.shopTagline ? `<p class="muted">${escapeHtml(settings.shopTagline)}</p>` : ''}
                ${settings.shopPhone ? `<p class="mono muted">${escapeHtml(settings.shopPhone)}</p>` : ''}
              </div>
            </div>
            <div class="right mono">
              <div class="order-no">#${escapeHtml(order.orderNumber)}</div>
              <div class="muted">${escapeHtml(order.date)}</div>
              ${settings.deliveryEstimate && !thermal ? `<div class="muted est">Est: ${escapeHtml(settings.deliveryEstimate)}</div>` : ''}
            </div>
          </div>

          <div class="block">
            <div class="label">DELIVER TO:</div>
            <div class="customer">${escapeHtml(order.customerName)}</div>
            <div class="mono bold">${escapeHtml(order.phone)}</div>
            <div class="addr">${escapeHtml(order.address)}${order.city ? `, ${escapeHtml(order.city)}` : ''}</div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th class="center">Qty</th>
                <th class="right">Amount</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>

          <div class="totals mono">
            <div class="row muted"><span>Subtotal</span><span>${escapeHtml(formatCurrencyAmount(subtotal, settings))}</span></div>
            <div class="row muted"><span>Delivery</span><span>${order.deliveryFee > 0 ? escapeHtml(formatCurrencyAmount(order.deliveryFee, settings)) : 'FREE'}</span></div>
            ${
              order.discount > 0
                ? `<div class="row muted"><span>Discount${order.promoCode ? ` (${escapeHtml(order.promoCode)})` : ''}</span><span>-${escapeHtml(formatCurrencyAmount(order.discount, settings))}</span></div>`
                : ''
            }
            <div class="row grand"><span>${escapeHtml(payLabel)}</span><span>${escapeHtml(formatCurrencyAmount(total, settings))}</span></div>
          </div>

          ${
            order.courier || order.trackingNumber || order.notes
              ? `<div class="meta">
                  ${order.courier ? `<div><strong>Courier:</strong> ${escapeHtml(order.courier)}${order.trackingNumber ? ` (${escapeHtml(order.trackingNumber)})` : ''}</div>` : ''}
                  ${order.notes ? `<div class="muted"><strong>Note:</strong> ${escapeHtml(order.notes)}</div>` : ''}
                </div>`
              : ''
          }

          <div class="footer">
            <div class="muted qr-text">Scan QR to contact customer on WhatsApp directly.</div>
            ${qrDataUrl ? `<img class="qr" src="${qrDataUrl}" alt="QR" />` : ''}
          </div>
        </section>`;
    })
    .join('\n');

  const pageCss = thermal
    ? '@page { size: 4in 6in; margin: 0.15in; }'
    : '@page { size: A4; margin: 0.5in; }';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Shipping ${orders.length > 1 ? `Labels (${orders.length})` : `Slip #${escapeHtml(orders[0]?.orderNumber || '')}`}</title>
  <style>
    ${pageCss}
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: #f1f5f9; color: #0f172a; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .toolbar { max-width: 520px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { background: #047857; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .slip { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; margin: 0 auto 16px; }
    .slip.thermal { max-width: 384px; padding: 16px; }
    .slip.standard { max-width: 520px; padding: 24px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 1px dashed #94a3b8; padding-bottom: 10px; }
    .brand { display: flex; gap: 8px; align-items: flex-start; min-width: 0; }
    .logo { width: 34px; height: 34px; border-radius: 6px; object-fit: cover; border: 1px solid #e2e8f0; }
    .shop { margin: 0; font-size: 15px; line-height: 1.25; }
    .muted { color: #64748b; font-size: 11px; margin: 2px 0 0; }
    .est { font-family: system-ui, sans-serif; font-size: 10px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .bold { font-weight: 700; }
    .right { text-align: right; }
    .center { text-align: center; }
    .order-no { font-weight: 700; font-size: 13px; }
    .block { margin: 12px 0; font-size: 12px; line-height: 1.4; }
    .label { font-size: 10px; font-weight: 700; color: #64748b; letter-spacing: 0.04em; }
    .customer { font-size: 15px; font-weight: 700; margin-top: 2px; }
    .addr { color: #334155; }
    table { width: 100%; border-collapse: collapse; border-top: 1px dashed #94a3b8; border-bottom: 1px dashed #94a3b8; font-size: 12px; }
    th { text-align: left; color: #64748b; font-size: 11px; padding: 6px 2px; }
    td { border-top: 1px solid #e2e8f0; padding: 6px 2px; vertical-align: top; }
    .item-name { padding-right: 8px; font-weight: 500; }
    .totals { margin-top: 10px; font-size: 12px; }
    .row { display: flex; justify-content: space-between; margin-top: 4px; }
    .grand { font-size: 14px; font-weight: 700; border-top: 1px solid #0f172a; padding-top: 6px; margin-top: 6px; color: #0f172a; }
    .meta { margin-top: 10px; border-top: 1px dashed #cbd5e1; padding-top: 8px; font-size: 11px; line-height: 1.4; }
    .footer { display: flex; justify-content: space-between; align-items: center; border-top: 1px dashed #94a3b8; margin-top: 12px; padding-top: 10px; gap: 10px; }
    .qr-text { max-width: 190px; }
    .qr { width: 60px; height: 60px; border: 1px solid #e2e8f0; border-radius: 4px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .slip { border-color: #000; border-radius: 0; page-break-after: always; break-after: page; margin: 0 auto; }
      .slip:last-child { page-break-after: auto; break-after: auto; }
      .slip.thermal { width: 100%; max-width: 3.7in; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  ${cards}
  <script>window.addEventListener('load', function () { setTimeout(function () { try { window.print(); } catch (e) {} }, 150); });</script>
</body>
</html>`;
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
  const logoUrl = getSafeHttpsUrl(settings.shopLogoUrl);

  const qrDataUrl = useMemo(
    () => buildQrDataUrl(order, settings.countryCode),
    [order, settings.countryCode]
  );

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
  const [printHint, setPrintHint] = useState('');
  const printTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
        printTimerRef.current = null;
      }
    };
    window.addEventListener('beforeprint', clearTimer);
    window.addEventListener('afterprint', clearTimer);
    return () => {
      clearTimer();
      window.removeEventListener('beforeprint', clearTimer);
      window.removeEventListener('afterprint', clearTimer);
    };
  }, []);

  const handlePrint = () => {
    setPrintHint('');
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
      printTimerRef.current = null;
    }

    try {
      let printEventFired = false;
      const markFired = () => {
        printEventFired = true;
      };
      window.addEventListener('beforeprint', markFired, { once: true });
      window.addEventListener('afterprint', markFired, { once: true });

      printTimerRef.current = window.setTimeout(() => {
        window.removeEventListener('beforeprint', markFired);
        window.removeEventListener('afterprint', markFired);
        if (!printEventFired) {
          setPrintHint(
            'Your browser blocked direct printing here. Tap "Download" to save a print-ready label file.'
          );
        }
        printTimerRef.current = null;
      }, 600);

      window.print();
    } catch {
      setPrintHint(
        'Direct printing is not supported in this view. Tap "Download" to save and print the label.'
      );
    }
  };

  const handleDownloadHtml = () => {
    const html = buildPrintableHtml(orders, settings, format === 'thermal');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      orders.length > 1
        ? `shipping-labels-${orders.length}.html`
        : `order-slip-${(orders[0]?.orderNumber || 'label').replace(/[^a-zA-Z0-9_-]/g, '')}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPrintHint('Label downloaded. Open the file in Chrome/Safari to print or save as PDF.');
  };

  const printablePortal = createPortal(
    <div id="printable-slip-root" className="hidden print:block space-y-4">
      {orders.map((order) => (
        <SingleSlipCard
          key={`print-${order.id}`}
          order={order}
          settings={settings}
          thermal={format === 'thermal'}
        />
      ))}
    </div>,
    document.body
  );

  return (
    <>
      {printablePortal}
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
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
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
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
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    format === 'standard'
                      ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Standard
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 bg-slate-100 dark:bg-[#0B0F14]">
            <div className="space-y-4">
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

          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#111820]">
            {printHint && (
              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3 py-2">
                {printHint}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t(uiLang, 'Close', 'Band Karain')}
              </button>
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
              >
                <Printer className="w-4 h-4 shrink-0" />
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
      </div>
    </>
  );
}
