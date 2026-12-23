import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  DEFAULT_SETTINGS,
  calcOrderTotal,
  type CatalogProduct,
  type ConfirmationStatus,
  type CurrencyCode,
  type IncomingOrderRecord,
  type IncomingOrderSource,
  type MsgLang,
  type Order,
  type OrderConfirmationDoc,
  type OrderItem,
  type OrderStatus,
  type PaymentMethod,
  type PromoCode,
  type ShopSettings,
  type StatusHistoryMap,
  type StoreHookDoc,
  type TemplateKey,
  type TemplateStore,
} from '../types';
import { DEFAULT_TEMPLATES, formatCurrencyAmount } from './templates';
import { detectDefaultRegion, getSafeHttpsUrl } from './regions';
import { OperationType, db, handleFirestoreError } from './firebase';

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export function sanitizeCatalogProducts(products: CatalogProduct[] | undefined): CatalogProduct[] {
  if (!Array.isArray(products)) return [];
  const out: CatalogProduct[] = [];
  for (const p of products.slice(0, 30)) {
    const name = clampStr(p?.name, 120);
    if (!name) continue;
    const rawId = (p?.id || `prd_${Date.now()}_${out.length}`)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    const clean: CatalogProduct = {
      id: rawId || `prd_${out.length + 1}`,
      name,
      price: Math.min(100000000, Math.max(0, Number(p?.price) || 0)),
      available: typeof p?.available === 'boolean' ? p.available : true,
    };
    const img = getSafeHttpsUrl(p?.imageUrl);
    if (img) clean.imageUrl = img.slice(0, 500);
    const desc = clampStr(p?.description, 200);
    if (desc) clean.description = desc;
    const cat = clampStr(p?.category, 60);
    if (cat) clean.category = cat;
    if (typeof p?.stock === 'number' && Number.isFinite(p.stock) && p.stock >= 0) {
      clean.stock = Math.min(100000, Math.floor(p.stock));
    }
    out.push(clean);
  }
  return out;
}

export function sanitizePromoCodes(codes: PromoCode[] | undefined): PromoCode[] {
  if (!Array.isArray(codes)) return [];
  const seen = new Set<string>();
  const out: PromoCode[] = [];
  for (const c of codes.slice(0, 10)) {
    const code = (c?.code || '')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const type: 'percent' | 'fixed' = c?.type === 'fixed' ? 'fixed' : 'percent';
    const rawVal = Math.max(0, Number(c?.value) || 0);
    const value = type === 'percent' ? Math.min(100, rawVal) : Math.min(10000000, rawVal);
    out.push({
      code,
      type,
      value,
      active: typeof c?.active === 'boolean' ? c.active : true,
    });
  }
  return out;
}

function sanitizeStatusHistory(raw: unknown): StatusHistoryMap {
  if (!raw || typeof raw !== 'object') return {};
  const allowed: OrderStatus[] = [
    'pending',
    'sent',
    'confirmed',
    'packed',
    'dispatched',
    'delivered',
    'cancelled',
  ];
  const out: StatusHistoryMap = {};
  const src = raw as Record<string, unknown>;
  for (const k of allowed) {
    const val = src[k];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[k] = val;
    }
  }
  return out;
}

export async function fetchUserShopConfig(uid: string): Promise<ShopSettings> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      const detected = detectDefaultRegion();
      return { ...DEFAULT_SETTINGS, ...detected };
    }
    const d = snap.data();
    return {
      shopName: typeof d.shopName === 'string' ? d.shopName : DEFAULT_SETTINGS.shopName,
      shopPhone: typeof d.shopPhone === 'string' ? d.shopPhone : '',
      shopLogoUrl: typeof d.shopLogoUrl === 'string' ? getSafeHttpsUrl(d.shopLogoUrl) : '',
      shopTagline: typeof d.shopTagline === 'string' ? d.shopTagline : '',
      deliveryEstimate:
        typeof d.deliveryEstimate === 'string'
          ? d.deliveryEstimate
          : DEFAULT_SETTINGS.deliveryEstimate,
      freeDeliveryThreshold:
        typeof d.freeDeliveryThreshold === 'number' && d.freeDeliveryThreshold >= 0
          ? d.freeDeliveryThreshold
          : 0,
      promoCodes: sanitizePromoCodes(d.promoCodes as PromoCode[] | undefined),
      advancePaymentInstructions:
        typeof d.advancePaymentInstructions === 'string' ? d.advancePaymentInstructions : '',
      countryCode: typeof d.countryCode === 'string' ? d.countryCode : DEFAULT_SETTINGS.countryCode,
      currency: d.currency || DEFAULT_SETTINGS.currency,
      defaultDeliveryFee:
        typeof d.defaultDeliveryFee === 'number'
          ? d.defaultDeliveryFee
          : DEFAULT_SETTINGS.defaultDeliveryFee,
      orderPrefix: typeof d.orderPrefix === 'string' ? d.orderPrefix : DEFAULT_SETTINGS.orderPrefix,
      nextOrderSeq:
        typeof d.nextOrderSeq === 'number' ? d.nextOrderSeq : DEFAULT_SETTINGS.nextOrderSeq,
      defaultMsgLang: (d.defaultMsgLang as MsgLang) || DEFAULT_SETTINGS.defaultMsgLang,
      products: sanitizeCatalogProducts(d.products as CatalogProduct[] | undefined),
      webhookKey: typeof d.webhookKey === 'string' ? d.webhookKey : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserShopConfig(uid: string, settings: ShopSettings): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    const sanitized: Record<string, unknown> = {
      shopName: clampStr(settings.shopName, 120) || 'My Online Store',
      shopPhone: clampStr(settings.shopPhone, 32),
      shopLogoUrl: getSafeHttpsUrl(settings.shopLogoUrl).slice(0, 500),
      shopTagline: clampStr(settings.shopTagline, 160),
      deliveryEstimate: clampStr(settings.deliveryEstimate, 80),
      freeDeliveryThreshold: Math.min(
        100000000,
        Math.max(0, Number(settings.freeDeliveryThreshold) || 0)
      ),
      promoCodes: sanitizePromoCodes(settings.promoCodes),
      advancePaymentInstructions: clampStr(settings.advancePaymentInstructions, 500),
      countryCode: (settings.countryCode || '92').replace(/\D/g, '').slice(0, 5) || '92',
      currency: settings.currency,
      defaultDeliveryFee: Math.min(1000000, Math.max(0, Number(settings.defaultDeliveryFee) || 0)),
      orderPrefix: clampStr(settings.orderPrefix, 16),
      nextOrderSeq: Math.min(100000000, Math.max(1, Math.floor(Number(settings.nextOrderSeq) || 1))),
      defaultMsgLang: settings.defaultMsgLang,
      products: sanitizeCatalogProducts(settings.products),
      updatedAt: serverTimestamp(),
    };
    if (settings.webhookKey && /^wh_[a-f0-9]{32}$/.test(settings.webhookKey)) {
      sanitized.webhookKey = settings.webhookKey;
    }
    if (snap.exists()) {
      await updateDoc(ref, sanitized);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...sanitized,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserOrders(uid: string): Promise<Order[]> {
  const path = `users/${uid}/orders`;
  try {
    const q = query(
      collection(db, 'users', uid, 'orders'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const createdAtMs =
        d.createdAt instanceof Timestamp
          ? d.createdAt.toMillis()
          : typeof d.createdAt === 'number'
          ? d.createdAt
          : Date.now();
      return {
        id: docSnap.id,
        orderNumber: String(d.orderNumber || ''),
        customerName: String(d.customerName || ''),
        phone: String(d.phone || ''),
        city: String(d.city || ''),
        address: String(d.address || ''),
        items: Array.isArray(d.items) ? d.items : [],
        deliveryFee: Number(d.deliveryFee) || 0,
        discount: Number(d.discount) || 0,
        promoCode: typeof d.promoCode === 'string' ? d.promoCode : undefined,
        paymentMethod: d.paymentMethod || 'COD',
        paymentStatus: d.paymentStatus || 'Unpaid',
        status: d.status || 'pending',
        statusHistory: sanitizeStatusHistory(d.statusHistory),
        courier: String(d.courier || ''),
        trackingNumber: String(d.trackingNumber || ''),
        notes: String(d.notes || ''),
        date: String(d.date || ''),
        createdAt: createdAtMs,
        lastMessagedAt: typeof d.lastMessagedAt === 'number' ? d.lastMessagedAt : undefined,
        confirmToken: typeof d.confirmToken === 'string' ? d.confirmToken : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function sanitizeItems(items: Order['items']) {
  const clean = items.slice(0, 50).map((it) => ({
    id:
      (it.id || `it_${Math.random().toString(36).slice(2, 8)}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64) || 'item_1',
    name: clampStr(it.name, 150) || 'Item',
    qty: Math.min(10000, Math.max(1, Number(it.qty) || 1)),
    price: Math.min(100000000, Math.max(0, Number(it.price) || 0)),
  }));
  if (clean.length === 0) {
    clean.push({ id: 'item_1', name: 'Order Item', qty: 1, price: 0 });
  }
  return clean;
}

export async function createCloudOrder(uid: string, order: Order): Promise<void> {
  const path = `users/${uid}/orders/${order.id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      orderNumber: clampStr(order.orderNumber, 40) || 'ORD-1',
      customerName: clampStr(order.customerName, 120) || 'Customer',
      phone: clampStr(order.phone, 32),
      city: clampStr(order.city, 80),
      address: clampStr(order.address, 500),
      items: sanitizeItems(order.items),
      deliveryFee: Math.min(1000000, Math.max(0, Number(order.deliveryFee) || 0)),
      discount: Math.min(100000000, Math.max(0, Number(order.discount) || 0)),
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      status: order.status,
      courier: clampStr(order.courier, 60),
      trackingNumber: clampStr(order.trackingNumber, 80),
      notes: clampStr(order.notes, 1000),
      date: /^\d{4}-\d{2}-\d{2}$/.test(order.date) ? order.date : '2026-01-01',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.promoCode) {
      payload.promoCode = clampStr(order.promoCode, 24);
    }
    const initHistory = sanitizeStatusHistory(order.statusHistory);
    if (!initHistory[order.status]) initHistory[order.status] = order.createdAt || Date.now();
    payload.statusHistory = initHistory;
    if (typeof order.lastMessagedAt === 'number') {
      payload.lastMessagedAt = order.lastMessagedAt;
    }
    if (typeof order.confirmToken === 'string' && order.confirmToken.length >= 20) {
      payload.confirmToken = order.confirmToken.slice(0, 64);
    }
    await setDoc(doc(db, 'users', uid, 'orders', order.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudOrder(uid: string, order: Order): Promise<void> {
  const path = `users/${uid}/orders/${order.id}`;
  try {
    const payload: Record<string, unknown> = {
      orderNumber: clampStr(order.orderNumber, 40) || 'ORD-1',
      customerName: clampStr(order.customerName, 120) || 'Customer',
      phone: clampStr(order.phone, 32),
      city: clampStr(order.city, 80),
      address: clampStr(order.address, 500),
      items: sanitizeItems(order.items),
      deliveryFee: Math.min(1000000, Math.max(0, Number(order.deliveryFee) || 0)),
      discount: Math.min(100000000, Math.max(0, Number(order.discount) || 0)),
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      status: order.status,
      courier: clampStr(order.courier, 60),
      trackingNumber: clampStr(order.trackingNumber, 80),
      notes: clampStr(order.notes, 1000),
      date: /^\d{4}-\d{2}-\d{2}$/.test(order.date) ? order.date : '2026-01-01',
      updatedAt: serverTimestamp(),
    };
    if (order.promoCode) {
      payload.promoCode = clampStr(order.promoCode, 24);
    }
    if (order.statusHistory) {
      payload.statusHistory = sanitizeStatusHistory(order.statusHistory);
    }
    if (typeof order.lastMessagedAt === 'number') {
      payload.lastMessagedAt = order.lastMessagedAt;
    }
    if (typeof order.confirmToken === 'string' && order.confirmToken.length >= 20) {
      payload.confirmToken = order.confirmToken.slice(0, 64);
    }
    await updateDoc(doc(db, 'users', uid, 'orders', order.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudOrderStatus(
  uid: string,
  orderId: string,
  status: OrderStatus,
  statusHistory?: StatusHistoryMap
): Promise<void> {
  const path = `users/${uid}/orders/${orderId}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (statusHistory) {
      payload.statusHistory = sanitizeStatusHistory(statusHistory);
    }
    await updateDoc(doc(db, 'users', uid, 'orders', orderId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markCloudOrderMessaged(
  uid: string,
  orderId: string,
  timestampMs: number
): Promise<void> {
  const path = `users/${uid}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'orders', orderId), {
      lastMessagedAt: timestampMs,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudOrder(uid: string, orderId: string): Promise<void> {
  const path = `users/${uid}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchUserTemplates(uid: string): Promise<TemplateStore> {
  const path = `users/${uid}/templates`;
  try {
    const q = query(
      collection(db, 'users', uid, 'templates'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    const merged: TemplateStore = {
      confirmation: { ...DEFAULT_TEMPLATES.confirmation },
      reminder: { ...DEFAULT_TEMPLATES.reminder },
      dispatched: { ...DEFAULT_TEMPLATES.dispatched },
      out_for_delivery: { ...DEFAULT_TEMPLATES.out_for_delivery },
      delivered: { ...DEFAULT_TEMPLATES.delivered },
      cancelled: { ...DEFAULT_TEMPLATES.cancelled },
    };
    snap.docs.forEach((docSnap) => {
      const k = docSnap.id as TemplateKey;
      if (k in merged) {
        const d = docSnap.data();
        merged[k] = {
          roman: typeof d.roman === 'string' ? d.roman : merged[k].roman,
          english: typeof d.english === 'string' ? d.english : merged[k].english,
          urdu: typeof d.urdu === 'string' ? d.urdu : merged[k].urdu,
          arabic: typeof d.arabic === 'string' ? d.arabic : merged[k].arabic,
          hindi: typeof d.hindi === 'string' ? d.hindi : merged[k].hindi,
          spanish: typeof d.spanish === 'string' ? d.spanish : merged[k].spanish,
        };
      }
    });
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserTemplate(
  uid: string,
  key: TemplateKey,
  values: Record<MsgLang, string>
): Promise<void> {
  const path = `users/${uid}/templates/${key}`;
  try {
    const ref = doc(db, 'users', uid, 'templates', key);
    const snap = await getDoc(ref);
    const sanitized = {
      roman: (values.roman || '').slice(0, 2000),
      english: (values.english || '').slice(0, 2000),
      urdu: (values.urdu || '').slice(0, 2000),
      arabic: (values.arabic || '').slice(0, 2000),
      hindi: (values.hindi || '').slice(0, 2000),
      spanish: (values.spanish || '').slice(0, 2000),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, sanitized);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        key,
        ...sanitized,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function generateConfirmToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `c_${hex}`;
}

export function buildConfirmUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://whatsapp-order-confirmation.vercel.app';
  return `${origin}/?confirm=${encodeURIComponent(token)}`;
}

export function buildTrackingUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://whatsapp-order-confirmation.vercel.app';
  return `${origin}/?track=${encodeURIComponent(token)}`;
}

function mapOrderStatusToConfirmationStatus(status: OrderStatus): ConfirmationStatus {
  if (status === 'cancelled') return 'cancelled';
  if (status === 'pending' || status === 'sent') return 'pending';
  return 'confirmed';
}

function buildConfirmationSummary(order: Order, settings: ShopSettings) {
  const firstName =
    clampStr((order.customerName || 'Customer').split(/\s+/)[0] || 'Customer', 60) || 'Customer';
  const itemsSummary =
    clampStr(order.items.map((i) => `${i.qty}× ${i.name}`).join('\n'), 1000) || 'Order Item';
  const totalDisplay = clampStr(formatCurrencyAmount(calcOrderTotal(order), settings), 60) || '0';
  return {
    orderNumber: clampStr(order.orderNumber, 40) || 'ORD-1',
    shopName: clampStr(settings.shopName, 120) || 'Online Store',
    shopLogoUrl: getSafeHttpsUrl(settings.shopLogoUrl).slice(0, 500),
    deliveryEstimate: clampStr(settings.deliveryEstimate, 80),
    customerFirstName: firstName,
    itemsSummary,
    totalDisplay,
    paymentMethod: order.paymentMethod,
    city: clampStr(order.city, 80),
    courier: clampStr(order.courier, 60),
    trackingNumber: clampStr(order.trackingNumber, 80),
    fulfillmentStatus: order.status,
    statusHistory: sanitizeStatusHistory(order.statusHistory),
  };
}

export async function ensureOrderConfirmation(
  uid: string,
  order: Order,
  settings: ShopSettings
): Promise<{ token: string; url: string; trackUrl: string; created: boolean }> {
  const existingToken =
    order.confirmToken && /^[a-zA-Z0-9_-]{20,64}$/.test(order.confirmToken)
      ? order.confirmToken
      : null;
  const token = existingToken || generateConfirmToken();
  const path = `confirmations/${token}`;
  const summary = buildConfirmationSummary(order, settings);
  const desiredStatus = mapOrderStatusToConfirmationStatus(order.status);
  if (!summary.statusHistory.pending) {
    summary.statusHistory.pending = order.createdAt || Date.now();
  }
  if (!summary.statusHistory[order.status]) {
    summary.statusHistory[order.status] = Date.now();
  }

  try {
    const ref = doc(db, 'confirmations', token);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        orderId: order.id,
        ...summary,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const currentData = snap.data();
      const nextStatus: ConfirmationStatus =
        (order.status === 'pending' || order.status === 'sent') &&
        (currentData.status === 'confirmed' || currentData.status === 'cancelled')
          ? currentData.status
          : desiredStatus;
      const mergedHistory: StatusHistoryMap = {
        ...sanitizeStatusHistory(currentData.statusHistory),
        ...summary.statusHistory,
      };
      await updateDoc(ref, {
        ...summary,
        statusHistory: mergedHistory,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }

    if (!existingToken) {
      await updateDoc(doc(db, 'users', uid, 'orders', order.id), {
        confirmToken: token,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      token,
      url: buildConfirmUrl(token),
      trackUrl: buildTrackingUrl(token),
      created: !existingToken,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncOrderConfirmationStatus(
  token: string | undefined,
  status: OrderStatus,
  courier?: string,
  trackingNumber?: string,
  statusHistory?: StatusHistoryMap
): Promise<void> {
  if (!token || !/^[a-zA-Z0-9_-]{20,64}$/.test(token)) return;
  try {
    const ref = doc(db, 'confirmations', token);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const mergedHistory: StatusHistoryMap = {
      ...sanitizeStatusHistory(snap.data().statusHistory),
      ...sanitizeStatusHistory(statusHistory),
      [status]: statusHistory?.[status] || Date.now(),
    };
    const payload: Record<string, unknown> = {
      status: mapOrderStatusToConfirmationStatus(status),
      fulfillmentStatus: status,
      statusHistory: mergedHistory,
      updatedAt: serverTimestamp(),
    };
    if (courier !== undefined) payload.courier = clampStr(courier, 60);
    if (trackingNumber !== undefined) payload.trackingNumber = clampStr(trackingNumber, 80);
    await updateDoc(ref, payload);
  } catch {
    // Non-critical mirror sync failure should not block seller status change
  }
}

export async function deleteOrderConfirmation(token: string | undefined): Promise<void> {
  if (!token || !/^[a-zA-Z0-9_-]{20,64}$/.test(token)) return;
  try {
    await deleteDoc(doc(db, 'confirmations', token));
  } catch {
    // Non-critical cleanup failure
  }
}

function mapConfirmationDoc(id: string, d: Record<string, unknown>): OrderConfirmationDoc {
  return {
    token: id,
    orderId: String(d.orderId || ''),
    orderNumber: String(d.orderNumber || ''),
    shopName: String(d.shopName || 'Online Store'),
    shopLogoUrl: typeof d.shopLogoUrl === 'string' ? getSafeHttpsUrl(d.shopLogoUrl) : '',
    deliveryEstimate: typeof d.deliveryEstimate === 'string' ? d.deliveryEstimate : '',
    customerFirstName: String(d.customerFirstName || 'Customer'),
    itemsSummary: String(d.itemsSummary || ''),
    totalDisplay: String(d.totalDisplay || ''),
    paymentMethod: (d.paymentMethod as PaymentMethod) || 'COD',
    city: String(d.city || ''),
    courier: typeof d.courier === 'string' ? d.courier : '',
    trackingNumber: typeof d.trackingNumber === 'string' ? d.trackingNumber : '',
    fulfillmentStatus: (d.fulfillmentStatus as OrderStatus) || undefined,
    statusHistory: sanitizeStatusHistory(d.statusHistory),
    rating: typeof d.rating === 'number' ? d.rating : undefined,
    reviewText: typeof d.reviewText === 'string' ? d.reviewText : undefined,
    reviewedAt:
      d.reviewedAt instanceof Timestamp
        ? d.reviewedAt.toMillis()
        : typeof d.reviewedAt === 'number'
        ? d.reviewedAt
        : undefined,
    status: (d.status as ConfirmationStatus) || 'pending',
  };
}

export async function fetchCustomerConfirmation(
  token: string
): Promise<OrderConfirmationDoc | null> {
  if (!/^[a-zA-Z0-9_-]{20,64}$/.test(token)) return null;
  const path = `confirmations/${token}`;
  try {
    const snap = await getDoc(doc(db, 'confirmations', token));
    if (!snap.exists()) return null;
    return mapConfirmationDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeCustomerConfirmation(
  token: string,
  onData: (docData: OrderConfirmationDoc | null) => void,
  onError?: () => void
): () => void {
  if (!/^[a-zA-Z0-9_-]{20,64}$/.test(token)) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'confirmations', token),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapConfirmationDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    () => {
      onError?.();
    }
  );
}

export async function submitCustomerConfirmation(
  token: string,
  status: 'confirmed' | 'cancelled'
): Promise<void> {
  const path = `confirmations/${token}`;
  try {
    await updateDoc(doc(db, 'confirmations', token), {
      status,
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitCustomerReview(
  token: string,
  rating: number,
  reviewText: string
): Promise<void> {
  const path = `confirmations/${token}`;
  const cleanRating = Math.min(5, Math.max(1, Math.round(rating)));
  try {
    await updateDoc(doc(db, 'confirmations', token), {
      rating: cleanRating,
      reviewText: clampStr(reviewText, 400),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface ConfirmationResponseEvent {
  token: string;
  orderId: string;
  orderNumber: string;
  status: 'confirmed' | 'cancelled';
}

export interface CustomerReviewRecord {
  token: string;
  orderId: string;
  orderNumber: string;
  customerFirstName: string;
  rating: number;
  reviewText: string;
  reviewedAt: number;
}

export function subscribeOwnerConfirmations(
  uid: string,
  onResponses: (responses: ConfirmationResponseEvent[]) => void,
  onReviews?: (reviews: CustomerReviewRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'confirmations'),
    where('ownerId', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ConfirmationResponseEvent[] = [];
      const reviews: CustomerReviewRecord[] = [];
      snap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status === 'confirmed' || d.status === 'cancelled') {
          list.push({
            token: docSnap.id,
            orderId: String(d.orderId || ''),
            orderNumber: String(d.orderNumber || ''),
            status: d.status,
          });
        }
        if (typeof d.rating === 'number' && d.rating >= 1 && d.rating <= 5) {
          reviews.push({
            token: docSnap.id,
            orderId: String(d.orderId || ''),
            orderNumber: String(d.orderNumber || ''),
            customerFirstName: String(d.customerFirstName || 'Customer'),
            rating: d.rating,
            reviewText: typeof d.reviewText === 'string' ? d.reviewText : '',
            reviewedAt:
              d.reviewedAt instanceof Timestamp ? d.reviewedAt.toMillis() : Date.now(),
          });
        }
      });
      reviews.sort((a, b) => b.reviewedAt - a.reviewedAt);
      onResponses(list);
      onReviews?.(reviews);
    },
    (err) => {
      console.error('Confirmation sync listener error:', err);
    }
  );
}

async function hashWaMessageIdClient(waMessageId: string): Promise<string> {
  const bytes = new TextEncoder().encode(waMessageId);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
  return `wa_${hex}`;
}

export async function saveWaMessageLink(
  uid: string,
  waMessageId: string,
  confirmToken: string
): Promise<void> {
  if (!waMessageId || !/^c_[a-f0-9]{32}$/.test(confirmToken)) return;
  try {
    const msgKey = await hashWaMessageIdClient(waMessageId);
    await setDoc(doc(db, 'waMessages', msgKey), {
      ownerId: uid,
      confirmToken,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical lookup write
  }
}

export function generateHookKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `wh_${hex}`;
}

export function getAppBaseUrl(): string {
  return typeof window !== 'undefined' && window.location.origin
    ? window.location.origin
    : 'https://whatsapp-order-confirmation.vercel.app';
}

export async function ensureStoreHook(
  uid: string,
  settings: ShopSettings
): Promise<StoreHookDoc> {
  const existingKey =
    settings.webhookKey && /^wh_[a-f0-9]{32}$/.test(settings.webhookKey)
      ? settings.webhookKey
      : null;
  const hookKey = existingKey || generateHookKey();
  const path = `storeHooks/${hookKey}`;
  try {
    const ref = doc(db, 'storeHooks', hookKey);
    const snap = await getDoc(ref);
    const shopName = clampStr(settings.shopName, 120) || 'Online Store';
    const shopLogoUrl = getSafeHttpsUrl(settings.shopLogoUrl).slice(0, 500);
    const shopTagline = clampStr(settings.shopTagline, 160);
    const deliveryEstimate = clampStr(settings.deliveryEstimate, 80);
    const freeDeliveryThreshold = Math.min(
      100000000,
      Math.max(0, Number(settings.freeDeliveryThreshold) || 0)
    );
    const promoCodes = sanitizePromoCodes(settings.promoCodes);
    const advancePaymentInstructions = clampStr(settings.advancePaymentInstructions, 500);
    const defaultDeliveryFee = Math.min(1000000, Math.max(0, Number(settings.defaultDeliveryFee) || 0));
    const shopPhone = clampStr(settings.shopPhone, 32);
    const countryCode = (settings.countryCode || '92').replace(/\D/g, '').slice(0, 5) || '92';
    const products = sanitizeCatalogProducts(settings.products);
    let enabled = true;

    const hookData = {
      shopName,
      shopLogoUrl,
      shopTagline,
      deliveryEstimate,
      freeDeliveryThreshold,
      promoCodes,
      advancePaymentInstructions,
      currency: settings.currency,
      defaultDeliveryFee,
      shopPhone,
      countryCode,
      products,
    };

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...hookData,
        enabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const d = snap.data();
      enabled = typeof d.enabled === 'boolean' ? d.enabled : true;
      await updateDoc(ref, {
        ...hookData,
        enabled,
        updatedAt: serverTimestamp(),
      });
    }

    if (!existingKey) {
      await updateDoc(doc(db, 'users', uid), {
        webhookKey: hookKey,
        updatedAt: serverTimestamp(),
      }).catch(async () => {
        await saveUserShopConfig(uid, { ...settings, webhookKey: hookKey });
      });
    }

    return {
      hookKey,
      ownerId: uid,
      ...hookData,
      enabled,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function regenerateStoreHook(
  uid: string,
  settings: ShopSettings,
  oldKey: string | undefined
): Promise<StoreHookDoc> {
  const newKey = generateHookKey();
  const shopName = clampStr(settings.shopName, 120) || 'Online Store';
  const shopLogoUrl = getSafeHttpsUrl(settings.shopLogoUrl).slice(0, 500);
  const shopTagline = clampStr(settings.shopTagline, 160);
  const deliveryEstimate = clampStr(settings.deliveryEstimate, 80);
  const freeDeliveryThreshold = Math.min(
    100000000,
    Math.max(0, Number(settings.freeDeliveryThreshold) || 0)
  );
  const promoCodes = sanitizePromoCodes(settings.promoCodes);
  const advancePaymentInstructions = clampStr(settings.advancePaymentInstructions, 500);
  const defaultDeliveryFee = Math.min(1000000, Math.max(0, Number(settings.defaultDeliveryFee) || 0));
  const shopPhone = clampStr(settings.shopPhone, 32);
  const countryCode = (settings.countryCode || '92').replace(/\D/g, '').slice(0, 5) || '92';
  const products = sanitizeCatalogProducts(settings.products);
  const path = `storeHooks/${newKey}`;
  try {
    await setDoc(doc(db, 'storeHooks', newKey), {
      ownerId: uid,
      shopName,
      shopLogoUrl,
      shopTagline,
      deliveryEstimate,
      freeDeliveryThreshold,
      promoCodes,
      advancePaymentInstructions,
      currency: settings.currency,
      defaultDeliveryFee,
      shopPhone,
      countryCode,
      products,
      enabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', uid), {
      webhookKey: newKey,
      updatedAt: serverTimestamp(),
    }).catch(async () => {
      await saveUserShopConfig(uid, { ...settings, webhookKey: newKey });
    });
    if (oldKey && /^wh_[a-f0-9]{32}$/.test(oldKey)) {
      await deleteDoc(doc(db, 'storeHooks', oldKey)).catch(() => {});
    }
    return {
      hookKey: newKey,
      ownerId: uid,
      shopName,
      shopLogoUrl,
      shopTagline,
      deliveryEstimate,
      freeDeliveryThreshold,
      promoCodes,
      advancePaymentInstructions,
      currency: settings.currency,
      defaultDeliveryFee,
      shopPhone,
      countryCode,
      products,
      enabled: true,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function setStoreHookEnabled(hookKey: string, enabled: boolean): Promise<void> {
  if (!/^wh_[a-f0-9]{32}$/.test(hookKey)) return;
  const path = `storeHooks/${hookKey}`;
  try {
    await updateDoc(doc(db, 'storeHooks', hookKey), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchPublicStoreHook(hookKey: string): Promise<StoreHookDoc | null> {
  if (!/^wh_[a-f0-9]{32}$/.test(hookKey)) return null;
  const path = `storeHooks/${hookKey}`;
  try {
    const snap = await getDoc(doc(db, 'storeHooks', hookKey));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      hookKey: snap.id,
      ownerId: String(d.ownerId || ''),
      shopName: String(d.shopName || 'Online Store'),
      shopLogoUrl: typeof d.shopLogoUrl === 'string' ? getSafeHttpsUrl(d.shopLogoUrl) : '',
      shopTagline: typeof d.shopTagline === 'string' ? d.shopTagline : '',
      deliveryEstimate: typeof d.deliveryEstimate === 'string' ? d.deliveryEstimate : '',
      freeDeliveryThreshold:
        typeof d.freeDeliveryThreshold === 'number' && d.freeDeliveryThreshold >= 0
          ? d.freeDeliveryThreshold
          : 0,
      promoCodes: sanitizePromoCodes(d.promoCodes as PromoCode[] | undefined),
      advancePaymentInstructions:
        typeof d.advancePaymentInstructions === 'string' ? d.advancePaymentInstructions : '',
      currency: (d.currency as CurrencyCode) || 'PKR',
      defaultDeliveryFee: Number(d.defaultDeliveryFee) || 0,
      shopPhone: typeof d.shopPhone === 'string' ? d.shopPhone : '',
      countryCode: typeof d.countryCode === 'string' ? d.countryCode : '92',
      products: sanitizeCatalogProducts(d.products as CatalogProduct[] | undefined),
      enabled: Boolean(d.enabled),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface PublicOrderSubmission {
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: OrderItem[];
  deliveryFee?: number;
  discount?: number;
  promoCode?: string;
  paymentMethod: PaymentMethod;
  notes: string;
}

export async function submitPublicOrderForm(
  hook: StoreHookDoc,
  input: PublicOrderSubmission
): Promise<string> {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const idHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const orderKey = `in_${idHex}`;
  const orderNumber = `FORM-${idHex.slice(0, 5).toUpperCase()}`;
  const path = `incomingOrders/${orderKey}`;

  try {
    const payload: Record<string, unknown> = {
      hookKey: hook.hookKey,
      ownerId: hook.ownerId,
      orderNumber,
      customerName: clampStr(input.customerName, 120) || 'Customer',
      phone: clampStr(input.phone, 32),
      city: clampStr(input.city, 80),
      address: clampStr(input.address, 500),
      items: sanitizeItems(input.items),
      deliveryFee: Math.min(
        1000000,
        Math.max(0, Number(input.deliveryFee ?? hook.defaultDeliveryFee) || 0)
      ),
      discount: Math.min(100000000, Math.max(0, Number(input.discount) || 0)),
      paymentMethod: input.paymentMethod,
      notes: clampStr(input.notes, 1000),
      source: 'form' as IncomingOrderSource,
      status: 'new',
      createdAt: serverTimestamp(),
    };
    if (input.promoCode) {
      payload.promoCode = clampStr(input.promoCode, 24);
    }
    await setDoc(doc(db, 'incomingOrders', orderKey), payload);
    return orderNumber;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeIncomingOrders(
  uid: string,
  onOrders: (incoming: IncomingOrderRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'incomingOrders'),
    where('ownerId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: IncomingOrderRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtMs =
          d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
        return {
          id: docSnap.id,
          hookKey: String(d.hookKey || ''),
          ownerId: String(d.ownerId || ''),
          orderNumber: String(d.orderNumber || ''),
          customerName: String(d.customerName || 'Customer'),
          phone: String(d.phone || ''),
          city: String(d.city || ''),
          address: String(d.address || ''),
          items: Array.isArray(d.items) ? d.items : [],
          deliveryFee: Number(d.deliveryFee) || 0,
          discount: Number(d.discount) || 0,
          promoCode: typeof d.promoCode === 'string' ? d.promoCode : undefined,
          paymentMethod: (d.paymentMethod as PaymentMethod) || 'COD',
          notes: String(d.notes || ''),
          source: (d.source as IncomingOrderSource) || 'website',
          createdAt: createdAtMs,
        };
      });
      onOrders(list);
    },
    (err) => {
      console.error('Incoming order sync error:', err);
    }
  );
}

export async function deleteIncomingOrder(orderKey: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'incomingOrders', orderKey));
  } catch {
    // Non-critical cleanup failure
  }
}
