import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface FirebasePublicConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebasePublicConfig {
  let fileCfg: Partial<FirebasePublicConfig> = {};
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    fileCfg = JSON.parse(raw) as Partial<FirebasePublicConfig>;
  } catch {
    fileCfg = {};
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || fileCfg.projectId || '',
    firestoreDatabaseId:
      process.env.FIREBASE_DATABASE_ID?.trim() || fileCfg.firestoreDatabaseId || '(default)',
  };
}

function setCors(res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res: ServerResponse, code: number, payload: unknown) {
  setCors(res);
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const existingBody = (req as IncomingMessage & { body?: unknown }).body;
  if (existingBody && typeof existingBody === 'object' && !Buffer.isBuffer(existingBody)) {
    return existingBody as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 64 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function str(val: unknown, max: number): string {
  if (typeof val === 'string') return val.trim().slice(0, max);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, max);
  return '';
}

function num(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

type PaymentMethod = 'COD' | 'Bank Transfer' | 'EasyPaisa / JazzCash' | 'Paid Online';

function normalizePaymentMethod(raw: string): PaymentMethod {
  const lower = raw.toLowerCase();
  if (lower.includes('easypaisa') || lower.includes('jazzcash')) return 'EasyPaisa / JazzCash';
  if (lower.includes('bank') || lower.includes('transfer')) return 'Bank Transfer';
  if (
    lower.includes('paid') ||
    lower.includes('stripe') ||
    lower.includes('card') ||
    lower.includes('paypal') ||
    lower.includes('online') ||
    lower.includes('razorpay')
  ) {
    return 'Paid Online';
  }
  return 'COD';
}

interface NormalizedItem {
  id: string;
  name: string;
  qty: number;
  price: number;
  sourceId?: string;
}

interface NormalizedOrder {
  orderNumber: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: NormalizedItem[];
  deliveryFee: number;
  discount: number;
  promoCode?: string;
  paymentMethod: PaymentMethod;
  notes: string;
  source: 'website' | 'shopify' | 'woocommerce' | 'form' | 'test';
}

function normalizeItems(rawItems: unknown, fallbackTotal: number): NormalizedItem[] {
  const out: NormalizedItem[] = [];
  if (Array.isArray(rawItems)) {
    for (let i = 0; i < Math.min(50, rawItems.length); i++) {
      const entry = rawItems[i] as Record<string, unknown> | null;
      if (!entry || typeof entry !== 'object') continue;
      const name = str(entry.name ?? entry.title ?? entry.product_name, 150) || `Item ${i + 1}`;
      const qty = Math.max(1, Math.floor(num(entry.qty ?? entry.quantity, 1, 10000, 1)));
      let price = num(entry.price ?? entry.unit_price, 0, 100000000, 0);
      if (price === 0 && entry.total !== undefined) {
        price = num(entry.total, 0, 100000000, 0) / qty;
      }
      const sourceId = str(entry.id ?? entry.product_id, 64);
      out.push({
        id: `it_${i + 1}`,
        name,
        qty,
        price: Math.round(price * 100) / 100,
        ...(sourceId ? { sourceId } : {}),
      });
    }
  }
  if (out.length === 0) {
    out.push({
      id: 'it_1',
      name: 'Website Order Item',
      qty: 1,
      price: Math.max(0, Math.round(fallbackTotal * 100) / 100),
    });
  }
  return out;
}

function normalizeIncomingPayload(
  body: Record<string, unknown>,
  defaultDeliveryFee: number
): NormalizedOrder | null {
  const explicitSource = str(body.source, 20).toLowerCase();

  // Shopify webhook format
  if (body.shipping_address || body.financial_status || body.line_items) {
    const isWoo = Boolean(body.billing && body.payment_method_title);
    const addrObj = (
      isWoo
        ? (body.shipping || body.billing || {})
        : (body.shipping_address || body.billing_address || {})
    ) as Record<string, unknown>;
    const custObj = (isWoo ? (body.billing || {}) : (body.customer || {})) as Record<
      string,
      unknown
    >;

    const first = str(addrObj.first_name ?? custObj.first_name, 60);
    const last = str(addrObj.last_name ?? custObj.last_name, 60);
    const customerName =
      str(addrObj.name ?? `${first} ${last}`.trim(), 120) || 'Website Customer';
    const phone = str(addrObj.phone ?? custObj.phone ?? body.phone, 32);
    const city = str(addrObj.city, 80);
    const address = str(
      [addrObj.address1 ?? addrObj.address_1, addrObj.address2 ?? addrObj.address_2]
        .map((v) => str(v, 240))
        .filter(Boolean)
        .join(', '),
      500
    );
    const items = normalizeItems(body.line_items, num(body.total_price ?? body.total, 0, 100000000));
    const deliveryFee = num(
      (body.total_shipping_price_set as { shop_money?: { amount?: unknown } } | undefined)
        ?.shop_money?.amount ??
        body.shipping_total ??
        defaultDeliveryFee,
      0,
      1000000,
      defaultDeliveryFee
    );
    const discount = num(body.total_discounts ?? body.discount_total, 0, 100000000, 0);
    const paymentRaw = isWoo
      ? `${str(body.payment_method, 40)} ${str(body.payment_method_title, 40)}`
      : `${str(body.financial_status, 40)} ${str(body.gateway, 40)}`;
    const orderNumber =
      str(body.name ?? body.number ?? body.order_number, 40).replace(/^#/, '') ||
      `WEB-${Date.now().toString().slice(-5)}`;
    const notes = str(body.note ?? body.customer_note, 1000);

    if (!phone) return null;
    return {
      orderNumber,
      customerName,
      phone,
      city,
      address,
      items,
      deliveryFee,
      discount,
      paymentMethod: normalizePaymentMethod(paymentRaw),
      notes,
      source: isWoo ? 'woocommerce' : 'shopify',
    };
  }

  // Simple / Custom website JSON format
  const customerName = str(body.customerName ?? body.name, 120) || 'Website Customer';
  const phone = str(body.phone ?? body.customerPhone, 32);
  if (!phone) return null;

  const items = normalizeItems(
    body.items,
    num(body.total ?? body.price ?? body.amount, 0, 100000000, 0)
  );
  const deliveryFee =
    body.deliveryFee !== undefined
      ? num(body.deliveryFee, 0, 1000000, defaultDeliveryFee)
      : defaultDeliveryFee;
  const discount = num(body.discount, 0, 100000000, 0);
  const rawPromo = str(body.promoCode, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const orderNumber =
    str(body.orderNumber ?? body.orderId ?? body.id, 40).replace(/^#/, '') ||
    `WEB-${Date.now().toString().slice(-5)}`;

  return {
    orderNumber,
    customerName,
    phone,
    city: str(body.city, 80),
    address: str(body.address, 500),
    items,
    deliveryFee,
    discount,
    ...(rawPromo ? { promoCode: rawPromo } : {}),
    paymentMethod: normalizePaymentMethod(str(body.paymentMethod ?? body.payment, 60)),
    notes: str(body.notes ?? body.note, 1000),
    source:
      explicitSource === 'test'
        ? 'test'
        : explicitSource === 'form'
        ? 'form'
        : 'website',
  };
}

function cleanTextForWhatsApp(raw: string, max: number): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

function formatWhatsAppRecipient(rawPhone: string, countryCode: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const cc = countryCode.replace(/\D/g, '') || '1';
  if (!digits) return '';
  let formatted = digits;
  if (digits.startsWith('00')) {
    formatted = digits.slice(2);
  } else if (digits.startsWith('0')) {
    formatted = cc + digits.slice(1);
  } else if (digits.length === 10 && !digits.startsWith(cc)) {
    formatted = cc + digits;
  }
  if (formatted.length < 7 || formatted.length > 15) return '';
  return formatted;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  PKR: 'Rs.',
  INR: '₹',
  USD: '$',
  AED: 'AED',
  SAR: 'SAR',
  GBP: '£',
  EUR: '€',
};

async function sendAutoConfirmationWhatsApp(params: {
  shopName: string;
  currency: string;
  countryCode: string;
  order: NormalizedOrder;
}): Promise<{ sent: boolean; status: string }> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !phoneNumberId) {
    return { sent: false, status: 'not_configured' };
  }
  if (params.order.source === 'test') {
    return { sent: false, status: 'skipped_test' };
  }

  const recipient = formatWhatsAppRecipient(params.order.phone, params.countryCode);
  if (!recipient) {
    return { sent: false, status: 'invalid_phone' };
  }

  const safeShop = cleanTextForWhatsApp(params.shopName, 80) || 'Online Store';
  const safeFirstName =
    cleanTextForWhatsApp(params.order.customerName.split(/\s+/)[0] || '', 40) || 'Customer';
  const safeOrderNo = cleanTextForWhatsApp(params.order.orderNumber, 32) || 'New';
  const sym = CURRENCY_SYMBOLS[params.currency] || params.currency || '$';

  const subtotal = params.order.items.reduce((sum, it) => sum + it.qty * it.price, 0);
  const grandTotal = Math.max(0, subtotal + params.order.deliveryFee - params.order.discount);
  const totalDisplay = subtotal > 0 ? `${sym} ${Math.round(grandTotal).toLocaleString('en-US')}` : params.order.paymentMethod;

  const templateName = process.env.WHATSAPP_CONFIRM_TEMPLATE_NAME?.trim();
  const templateLang = process.env.WHATSAPP_CONFIRM_TEMPLATE_LANG?.trim() || 'en_US';

  const waPayload = templateName
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: safeFirstName },
                { type: 'text', text: safeOrderNo },
                { type: 'text', text: safeShop },
                { type: 'text', text: totalDisplay },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'text',
        text: {
          preview_url: false,
          body: [
            `Hello ${safeFirstName}, thank you for ordering from *${safeShop}*!`,
            '',
            `Your order *#${safeOrderNo}* has been received.`,
            subtotal > 0
              ? `*Total (${params.order.paymentMethod}):* ${totalDisplay}`
              : `*Payment Method:* ${params.order.paymentMethod}`,
            '',
            'Please reply *YES* to confirm your order or *NO* if you want to cancel.',
          ].join('\n'),
        },
      };

  try {
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(waPayload),
      }
    );

    if (metaRes.ok) {
      return { sent: true, status: templateName ? 'sent_template' : 'sent_text' };
    }

    const errJson = (await metaRes.json().catch(() => ({}))) as {
      error?: { code?: number };
    };
    if (errJson.error?.code === 131047) {
      return { sent: false, status: 'template_required_24h' };
    }
    return { sent: false, status: 'meta_api_error' };
  } catch {
    return { sent: false, status: 'network_error' };
  }
}

function toFirestoreValue(val: unknown): Record<string, unknown> {
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'boolean') return { booleanValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (val && typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: '' };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'OPTIONS') {
    setCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const url = new URL(req.url || '/', 'https://localhost');
  const hookKey = (url.searchParams.get('key') || '').trim();
  if (!/^wh_[a-f0-9]{32}$/.test(hookKey)) {
    sendJson(res, 400, { error: 'Missing or invalid webhook key.' });
    return;
  }

  const fbCfg = loadFirebaseConfig();
  if (!fbCfg.projectId) {
    sendJson(res, 500, { error: 'Server configuration error.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload.' });
    return;
  }

  // 1. Lookup store hook to verify it exists, is enabled, and get ownerId + defaults
  const hookUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbCfg.projectId
  )}/databases/${encodeURIComponent(
    fbCfg.firestoreDatabaseId
  )}/documents/storeHooks/${encodeURIComponent(hookKey)}`;

  const hookRes = await fetch(hookUrl);
  if (!hookRes.ok) {
    sendJson(res, 404, { error: 'Store webhook not found or disabled.' });
    return;
  }
  const hookDoc = (await hookRes.json()) as {
    fields?: {
      ownerId?: { stringValue?: string };
      shopName?: { stringValue?: string };
      currency?: { stringValue?: string };
      countryCode?: { stringValue?: string };
      enabled?: { booleanValue?: boolean };
      defaultDeliveryFee?: { integerValue?: string; doubleValue?: number };
      freeDeliveryThreshold?: { integerValue?: string; doubleValue?: number };
      products?: {
        arrayValue?: {
          values?: Array<{
            mapValue?: {
              fields?: {
                id?: { stringValue?: string };
                name?: { stringValue?: string };
                price?: { integerValue?: string; doubleValue?: number };
                available?: { booleanValue?: boolean };
              };
            };
          }>;
        };
      };
      promoCodes?: {
        arrayValue?: {
          values?: Array<{
            mapValue?: {
              fields?: {
                code?: { stringValue?: string };
                type?: { stringValue?: string };
                value?: { integerValue?: string; doubleValue?: number };
                active?: { booleanValue?: boolean };
              };
            };
          }>;
        };
      };
    };
  };
  const ownerId = hookDoc.fields?.ownerId?.stringValue || '';
  const shopName = hookDoc.fields?.shopName?.stringValue || 'Online Store';
  const currency = hookDoc.fields?.currency?.stringValue || 'USD';
  const countryCode = hookDoc.fields?.countryCode?.stringValue || '1';
  const enabled = Boolean(hookDoc.fields?.enabled?.booleanValue);
  const feeField = hookDoc.fields?.defaultDeliveryFee;
  const defaultDeliveryFee = Number(feeField?.doubleValue ?? feeField?.integerValue ?? 0) || 0;
  const threshField = hookDoc.fields?.freeDeliveryThreshold;
  const freeDeliveryThreshold = Number(threshField?.doubleValue ?? threshField?.integerValue ?? 0) || 0;
  const hookProducts = (hookDoc.fields?.products?.arrayValue?.values || []).map((v) => {
    const f = v.mapValue?.fields;
    return {
      id: f?.id?.stringValue || '',
      name: (f?.name?.stringValue || '').trim().toLowerCase(),
      price: Math.max(0, Number(f?.price?.doubleValue ?? f?.price?.integerValue ?? 0) || 0),
      available: Boolean(f?.available?.booleanValue),
    };
  });
  const hookPromos = (hookDoc.fields?.promoCodes?.arrayValue?.values || []).map((v) => {
    const f = v.mapValue?.fields;
    return {
      code: (f?.code?.stringValue || '').toUpperCase(),
      type: f?.type?.stringValue === 'fixed' ? 'fixed' : 'percent',
      value: Number(f?.value?.doubleValue ?? f?.value?.integerValue ?? 0) || 0,
      active: Boolean(f?.active?.booleanValue),
    };
  });

  if (!ownerId || !enabled) {
    sendJson(res, 403, { error: 'Store webhook is currently paused.' });
    return;
  }

  const normalized = normalizeIncomingPayload(body, defaultDeliveryFee);
  if (!normalized) {
    sendJson(res, 400, { error: 'Order payload must include a customer phone number.' });
    return;
  }

  // Re-validate catalog prices, free delivery & promo discount server-side for public form orders
  if (normalized.source === 'form') {
    if (normalized.phone.replace(/\D/g, '').length < 7) {
      sendJson(res, 400, { error: 'Please enter a valid WhatsApp / phone number.' });
      return;
    }
    if (hookProducts.length > 0) {
      normalized.items = normalized.items.map((item) => {
        const lowerName = item.name.trim().toLowerCase();
        const match = hookProducts.find(
          (p) =>
            (item.sourceId && p.id && p.id === item.sourceId) ||
            (p.name && p.name === lowerName)
        );
        return match ? { ...item, price: match.price } : item;
      });
    }
    const subtotal = normalized.items.reduce((sum, it) => sum + it.qty * it.price, 0);
    normalized.deliveryFee =
      freeDeliveryThreshold > 0 && subtotal >= freeDeliveryThreshold ? 0 : defaultDeliveryFee;
    normalized.discount = 0;
    if (normalized.promoCode) {
      const match = hookPromos.find((p) => p.active && p.code === normalized.promoCode);
      if (match) {
        normalized.discount =
          match.type === 'percent'
            ? Math.min(subtotal, Math.round((subtotal * Math.min(100, match.value)) / 100))
            : Math.min(subtotal, Math.max(0, match.value));
      } else {
        delete normalized.promoCode;
      }
    }
  }

  const firestoreItems = normalized.items.map(({ id, name, qty, price }) => ({
    id,
    name,
    qty,
    price,
  }));

  // 2. Write validated incoming order into /incomingOrders/{orderKey} via Firestore REST :commit
  const orderKey = `in_${crypto.randomBytes(12).toString('hex')}`;
  const docPath = `projects/${fbCfg.projectId}/databases/${fbCfg.firestoreDatabaseId}/documents/incomingOrders/${orderKey}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbCfg.projectId
  )}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents:commit`;

  const fields: Record<string, unknown> = {
    hookKey: { stringValue: hookKey },
    ownerId: { stringValue: ownerId },
    orderNumber: { stringValue: normalized.orderNumber },
    customerName: { stringValue: normalized.customerName },
    phone: { stringValue: normalized.phone },
    city: { stringValue: normalized.city },
    address: { stringValue: normalized.address },
    items: toFirestoreValue(firestoreItems),
    deliveryFee: toFirestoreValue(normalized.deliveryFee),
    discount: toFirestoreValue(normalized.discount),
    paymentMethod: { stringValue: normalized.paymentMethod },
    notes: { stringValue: normalized.notes },
    source: { stringValue: normalized.source },
    status: { stringValue: 'new' },
  };
  if (normalized.promoCode) {
    fields.promoCode = { stringValue: normalized.promoCode };
  }

  const commitRes = await fetch(commitUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docPath,
            fields,
          },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { exists: false },
        },
      ],
    }),
  });

  if (!commitRes.ok) {
    sendJson(res, 502, { error: 'Could not queue incoming order.' });
    return;
  }

  const autoConfirm = await sendAutoConfirmationWhatsApp({
    shopName,
    currency,
    countryCode,
    order: normalized,
  });

  sendJson(res, 200, {
    ok: true,
    received: true,
    orderNumber: normalized.orderNumber,
    source: normalized.source,
    autoConfirmSent: autoConfirm.sent,
    autoConfirmStatus: autoConfirm.status,
  });
}
