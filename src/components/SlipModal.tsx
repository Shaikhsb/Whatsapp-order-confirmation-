import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Copy, Download, ImageDown, MessageCircle, Printer, Share2, X } from 'lucide-react';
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

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawDashedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color = '#94a3b8'
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function renderSingleSlipCanvas(
  order: Order,
  settings: ShopSettings,
  thermal: boolean
): HTMLCanvasElement {
  const width = thermal ? 800 : 1000;
  const pad = thermal ? 44 : 56;
  const inner = width - pad * 2;
  const fontSans = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const fontMono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;

  const subtotal = calcOrderSubtotal(order);
  const total = calcOrderTotal(order);
  const payLabel =
    order.paymentStatus === 'Paid'
      ? 'PAID'
      : getPaymentLabel(order.paymentMethod, settings.currency);

  mctx.font = `400 ${thermal ? 24 : 26}px ${fontSans}`;
  const fullAddr = `${order.address || ''}${order.city ? `, ${order.city}` : ''}`.trim();
  const addrLines = wrapCanvasText(mctx, fullAddr, inner);

  mctx.font = `500 ${thermal ? 24 : 26}px ${fontSans}`;
  const itemRows = order.items.map((it) => ({
    item: it,
    lines: wrapCanvasText(mctx, it.name, inner * 0.58),
  }));

  mctx.font = `400 ${thermal ? 22 : 24}px ${fontSans}`;
  const noteLines = order.notes ? wrapCanvasText(mctx, `Note: ${order.notes}`, inner) : [];

  mctx.font = `400 ${thermal ? 22 : 24}px ${fontSans}`;
  const taglineLines =
    !thermal && settings.shopTagline
      ? wrapCanvasText(mctx, settings.shopTagline, inner * 0.62)
      : [];

  let estHeight = pad;
  estHeight += thermal ? 78 : 92 + taglineLines.length * 30;
  estHeight += 28; // divider + gap
  estHeight += 30 + 40 + 34 + addrLines.length * 34 + 26; // DELIVER TO
  estHeight += 46; // table header
  for (const r of itemRows) {
    estHeight += Math.max(1, r.lines.length) * 34 + 18;
  }
  estHeight += 28;
  estHeight += 36 * (order.discount > 0 ? 3 : 2) + 56; // totals
  if (order.courier || order.trackingNumber || noteLines.length > 0) {
    estHeight += 26;
    if (order.courier || order.trackingNumber) estHeight += 32;
    estHeight += noteLines.length * 30;
    estHeight += 18;
  }
  estHeight += 28 + 148 + pad; // QR footer

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(estHeight, thermal ? 1050 : 720);
  const ctx = canvas.getContext('2d')!;

  // White background + border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, canvas.width - 3, canvas.height - 3);

  let y = pad;

  // Header: Shop Name + Order #
  ctx.fillStyle = '#0f172a';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.font = `700 ${thermal ? 32 : 38}px ${fontSans}`;
  ctx.fillText(settings.shopName || 'Online Store', pad, y, inner * 0.65);

  ctx.textAlign = 'right';
  ctx.font = `700 ${thermal ? 28 : 32}px ${fontMono}`;
  ctx.fillText(`#${order.orderNumber}`, width - pad, y);

  let leftY = y + (thermal ? 40 : 48);
  let rightY = y + (thermal ? 36 : 42);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  if (taglineLines.length > 0) {
    ctx.font = `400 22px ${fontSans}`;
    for (const line of taglineLines) {
      ctx.fillText(line, pad, leftY);
      leftY += 28;
    }
  }
  if (settings.shopPhone) {
    ctx.font = `500 ${thermal ? 22 : 24}px ${fontMono}`;
    ctx.fillText(settings.shopPhone, pad, leftY);
    leftY += 30;
  }

  ctx.textAlign = 'right';
  ctx.font = `400 ${thermal ? 22 : 24}px ${fontMono}`;
  ctx.fillText(order.date, width - pad, rightY);
  rightY += 30;
  if (!thermal && settings.deliveryEstimate) {
    ctx.font = `400 20px ${fontSans}`;
    ctx.fillText(`Est: ${settings.deliveryEstimate}`, width - pad, rightY);
    rightY += 28;
  }

  y = Math.max(leftY, rightY) + 14;
  drawDashedLine(ctx, pad, width - pad, y);
  y += 26;

  // DELIVER TO
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = `700 ${thermal ? 20 : 22}px ${fontSans}`;
  ctx.fillText('DELIVER TO:', pad, y);
  y += 28;

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${thermal ? 34 : 32}px ${fontSans}`;
  ctx.fillText(order.customerName, pad, y, inner);
  y += 42;

  ctx.font = `600 ${thermal ? 26 : 26}px ${fontMono}`;
  ctx.fillText(order.phone, pad, y);
  y += 34;

  ctx.fillStyle = '#334155';
  ctx.font = `400 ${thermal ? 24 : 26}px ${fontSans}`;
  for (const line of addrLines) {
    ctx.fillText(line, pad, y);
    y += 32;
  }
  y += 20;

  // Items header
  drawDashedLine(ctx, pad, width - pad, y);
  y += 14;
  ctx.fillStyle = '#64748b';
  ctx.font = `600 ${thermal ? 21 : 22}px ${fontSans}`;
  ctx.textAlign = 'left';
  ctx.fillText('Item', pad, y);
  ctx.textAlign = 'center';
  ctx.fillText('Qty', pad + inner * 0.67, y);
  ctx.textAlign = 'right';
  ctx.fillText('Amount', width - pad, y);
  y += 32;

  for (const row of itemRows) {
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
    y += 12;

    ctx.fillStyle = '#0f172a';
    ctx.font = `500 ${thermal ? 24 : 25}px ${fontSans}`;
    ctx.textAlign = 'left';
    row.lines.forEach((line, idx) => {
      ctx.fillText(line, pad, y + idx * 32);
    });

    ctx.font = `500 ${thermal ? 24 : 25}px ${fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(row.item.qty), pad + inner * 0.67, y);
    ctx.textAlign = 'right';
    ctx.fillText(
      formatCurrencyAmount(row.item.qty * row.item.price, settings),
      width - pad,
      y
    );

    y += Math.max(1, row.lines.length) * 32 + 10;
  }

  drawDashedLine(ctx, pad, width - pad, y);
  y += 24;

  // Totals
  const drawTotalRow = (label: string, value: string, bold = false) => {
    ctx.fillStyle = bold ? '#0f172a' : '#475569';
    ctx.font = `${bold ? 700 : 400} ${bold ? (thermal ? 30 : 32) : thermal ? 24 : 26}px ${fontMono}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, pad, y);
    ctx.textAlign = 'right';
    ctx.fillText(value, width - pad, y);
    y += bold ? 42 : 34;
  };

  drawTotalRow('Subtotal', formatCurrencyAmount(subtotal, settings));
  drawTotalRow(
    'Delivery',
    order.deliveryFee > 0 ? formatCurrencyAmount(order.deliveryFee, settings) : 'FREE'
  );
  if (order.discount > 0) {
    drawTotalRow(
      `Discount${order.promoCode ? ` (${order.promoCode})` : ''}`,
      `-${formatCurrencyAmount(order.discount, settings)}`
    );
  }

  y += 4;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 16;

  drawTotalRow(payLabel, formatCurrencyAmount(total, settings), true);

  // Courier / Notes
  if (order.courier || order.trackingNumber || noteLines.length > 0) {
    y += 10;
    drawDashedLine(ctx, pad, width - pad, y, '#cbd5e1');
    y += 20;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `600 ${thermal ? 22 : 24}px ${fontSans}`;
    if (order.courier || order.trackingNumber) {
      const courierText = `Courier: ${order.courier || '-'}${order.trackingNumber ? ` (${order.trackingNumber})` : ''}`;
      ctx.fillText(courierText, pad, y, inner);
      y += 32;
    }
    ctx.fillStyle = '#475569';
    ctx.font = `400 ${thermal ? 22 : 24}px ${fontSans}`;
    for (const line of noteLines) {
      ctx.fillText(line, pad, y);
      y += 30;
    }
    y += 8;
  }

  // QR Footer
  const footerY = canvas.height - pad - 136;
  drawDashedLine(ctx, pad, width - pad, footerY - 22);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = `400 ${thermal ? 21 : 23}px ${fontSans}`;
  ctx.fillText('Scan QR to contact customer', pad, footerY + 34);
  ctx.fillText('on WhatsApp directly.', pad, footerY + 66);

  try {
    const cleanPhone = cleanWhatsAppPhone(order.phone, settings.countryCode);
    const target = cleanPhone
      ? `https://wa.me/${cleanPhone}`
      : `Order #${order.orderNumber} - ${order.customerName}`;
    const qr = encodeQr(target, 'M');
    const qrBox = 128;
    const quiet = 2;
    const totalModules = qr.size + quiet * 2;
    const cell = qrBox / totalModules;
    const qx = width - pad - qrBox;
    const qy = footerY;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qx, qy, qrBox, qrBox);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(qx, qy, qrBox, qrBox);

    ctx.fillStyle = '#000000';
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          ctx.fillRect(
            qx + (c + quiet) * cell,
            qy + (r + quiet) * cell,
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
  } catch {
    // Skip QR if text cannot encode
  }

  return canvas;
}

function buildSlipShareText(orders: Order[], settings: ShopSettings): string {
  const text = orders
    .map((order) => {
      const total = calcOrderTotal(order);
      const payLabel =
        order.paymentStatus === 'Paid'
          ? 'PAID'
          : getPaymentLabel(order.paymentMethod, settings.currency);
      const itemsLine = order.items
        .map((it) => `• ${it.qty}× ${it.name} — ${formatCurrencyAmount(it.qty * it.price, settings)}`)
        .join('\n');
      const lines = [
        `*${settings.shopName || 'Order'}* — Order Slip #${order.orderNumber}`,
        `Date: ${order.date}`,
        `Customer: ${order.customerName}`,
        `Phone: ${order.phone}`,
        `Address: ${order.address}${order.city ? `, ${order.city}` : ''}`,
      ];
      if (itemsLine) {
        lines.push('', itemsLine);
      }
      lines.push('', `*${payLabel}: ${formatCurrencyAmount(total, settings)}*`);
      if (order.courier || order.trackingNumber) {
        lines.push(`Courier: ${order.courier || '-'}${order.trackingNumber ? ` (${order.trackingNumber})` : ''}`);
      }
      if (order.notes) {
        lines.push(`Note: ${order.notes}`);
      }
      return lines.join('\n');
    })
    .join('\n\n──────────\n\n')
    .trim();

  return text || `Order Slip (${settings.shopName || 'Store'})`;
}

function buildSlipsImageBlob(
  orders: Order[],
  settings: ShopSettings,
  thermal: boolean,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<{ blob: Blob; dataUrl: string }> {
  const canvases = orders.map((order) => renderSingleSlipCanvas(order, settings, thermal));
  let finalCanvas = canvases[0];

  if (canvases.length > 1) {
    const gap = 28;
    const width = Math.max(...canvases.map((c) => c.width));
    const totalHeight =
      canvases.reduce((sum, c) => sum + c.height, 0) + gap * (canvases.length - 1);
    const combined = document.createElement('canvas');
    combined.width = width;
    combined.height = totalHeight;
    const ctx = combined.getContext('2d')!;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, width, totalHeight);
    let y = 0;
    for (const c of canvases) {
      ctx.drawImage(c, (width - c.width) / 2, y);
      y += c.height + gap;
    }
    finalCanvas = combined;
  }

  const quality = mimeType === 'image/jpeg' ? 0.94 : 1;
  const dataUrl = finalCanvas.toDataURL(mimeType, quality);
  return new Promise((resolve, reject) => {
    finalCanvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) resolve({ blob, dataUrl });
        else reject(new Error('Could not create label image.'));
      },
      mimeType,
      quality
    );
  });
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
                  ${order.courier || order.trackingNumber ? `<div><strong>Courier:</strong> ${escapeHtml(order.courier || '-')}${order.trackingNumber ? ` (${escapeHtml(order.trackingNumber)})` : ''}</div>` : ''}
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
          {(order.courier || order.trackingNumber) && (
            <p>
              <span className="font-semibold">Courier:</span> {order.courier || '-'}{' '}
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
  const [savingImage, setSavingImage] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const printTimerRef = useRef<number | null>(null);

  const fileBaseName = useMemo(() => {
    return orders.length > 1
      ? `shipping-labels-${orders.length}`
      : `order-slip-${(orders[0]?.orderNumber || 'label').replace(/[^a-zA-Z0-9_-]/g, '')}`;
  }, [orders]);

  const shareText = useMemo(
    () => buildSlipShareText(orders, settings),
    [orders, settings]
  );

  const whatsappShareUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    [shareText]
  );

  const supportsNativeShare = useMemo(() => {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  }, []);

  useEffect(() => {
    setImagePreviewUrl(null);
    setPreviewFile(null);
    setPrintHint('');
  }, [format, orders, settings]);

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

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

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
            'Direct printing is blocked in this view. Tap "Save Image" to preview, save to Gallery, or share directly to your printer.'
          );
        }
        printTimerRef.current = null;
      }, 600);

      window.print();
    } catch {
      setPrintHint(
        'Direct printing is not supported here. Tap "Save Image" to save or share the label.'
      );
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setPrintHint('Order slip details copied. You can paste them directly into WhatsApp.');
    } catch {
      setPrintHint('Could not copy automatically. Tap the WhatsApp button to share directly.');
    }
  };

  const handleSaveImage = async () => {
    setSavingImage(true);
    setPrintHint('');
    try {
      const { blob, dataUrl } = await buildSlipsImageBlob(
        orders,
        settings,
        format === 'thermal',
        'image/png'
      );
      const filename = `${fileBaseName}.png`;
      const file = new File([blob], filename, {
        type: 'image/png',
        lastModified: Date.now(),
      });
      setPreviewFile(file);
      setImagePreviewUrl(dataUrl);
      triggerDownload(blob, filename);
      setPrintHint(
        `Saved "${filename}". If you want to send this image in WhatsApp, long-press to save to Gallery and attach it, or tap "WhatsApp" to send the full text slip.`
      );
    } catch {
      setPrintHint('Could not create label image. Please try Print or Download HTML.');
    } finally {
      setSavingImage(false);
    }
  };

  // Share guaranteed non-empty text only (avoids Android WhatsApp "Can't send empty message" bug when files + text are mixed)
  const handleShareText = async () => {
    setPrintHint('');
    if (!supportsNativeShare) {
      await handleCopyText();
      return;
    }
    try {
      await navigator.share({ text: shareText });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleCopyText();
    }
  };

  // Optional image-only share from inside PNG preview (never mixes text + files)
  const handleSharePreviewImage = async () => {
    setPrintHint('');
    if (!previewFile || !supportsNativeShare) {
      setPrintHint('Long-press the image above to save it to your Gallery, then attach it in WhatsApp.');
      return;
    }
    const canSendFile =
      typeof navigator.canShare === 'function' &&
      previewFile.size > 0 &&
      navigator.canShare({ files: [previewFile] });
    if (!canSendFile) {
      setPrintHint('Your device does not support direct image sharing here. Long-press the image above to save it to Gallery.');
      return;
    }
    try {
      await navigator.share({ files: [previewFile] });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setPrintHint('Long-press the image above to save it to Gallery, then send it in WhatsApp.');
    }
  };

  const handleDownloadHtml = () => {
    const html = buildPrintableHtml(orders, settings, format === 'thermal');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const filename = `${fileBaseName}.html`;
    triggerDownload(blob, filename);
    setPrintHint(
      `Downloaded "${filename}" to your Files / Downloads folder. Open it in Chrome or Safari to print or save as PDF.`
    );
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
            <div className="min-w-0 flex items-center gap-2">
              {imagePreviewUrl && (
                <button
                  type="button"
                  onClick={() => setImagePreviewUrl(null)}
                  aria-label="Back to slip preview"
                  className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {imagePreviewUrl
                  ? 'Ready Label Image (PNG)'
                  : orders.length > 1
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
            {imagePreviewUrl ? (
              <div className="space-y-3">
                <img
                  src={imagePreviewUrl}
                  alt={fileBaseName}
                  className="w-full max-w-[380px] mx-auto rounded-lg border border-slate-300 bg-white shadow-sm"
                />
                <div className="flex items-center justify-center gap-2">
                  {supportsNativeShare && previewFile && (
                    <button
                      type="button"
                      onClick={() => void handleSharePreviewImage()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111820] text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Image Only</span>
                    </button>
                  )}
                </div>
                <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                  Long-press (mobile) or right-click (computer) the image to save it to your Gallery.
                </p>
              </div>
            ) : (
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
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#111820]">
            {printHint && (
              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3 py-2">
                {printHint}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>HTML file</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Copy text</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-800 dark:text-emerald-200 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>WhatsApp</span>
                </a>
                {supportsNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleShareText()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 shrink-0" />
                    <span>Share</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingImage}
                  onClick={() => void handleSaveImage()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-60"
                >
                  <ImageDown className="w-4 h-4 shrink-0" />
                  <span>{savingImage ? 'Creating...' : 'Save Image'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>
                    {orders.length > 1
                      ? `Print ${orders.length}`
                      : format === 'thermal'
                      ? 'Print 4×6'
                      : t(uiLang, 'Print', 'Print / PDF')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
