import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  DEFAULT_SETTINGS,
  type MsgLang,
  type Order,
  type OrderStatus,
  type ShopSettings,
  type TemplateKey,
  type TemplateStore,
} from '../types';
import { DEFAULT_TEMPLATES } from './templates';
import { OperationType, db, handleFirestoreError } from './firebase';

function clampStr(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

export async function fetchUserShopConfig(uid: string): Promise<ShopSettings> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return DEFAULT_SETTINGS;
    }
    const d = snap.data();
    return {
      shopName: typeof d.shopName === 'string' ? d.shopName : DEFAULT_SETTINGS.shopName,
      shopPhone: typeof d.shopPhone === 'string' ? d.shopPhone : '',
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
    const sanitized = {
      shopName: clampStr(settings.shopName, 120) || 'My Online Store',
      shopPhone: clampStr(settings.shopPhone, 32),
      countryCode: (settings.countryCode || '92').replace(/\D/g, '').slice(0, 5) || '92',
      currency: settings.currency,
      defaultDeliveryFee: Math.min(1000000, Math.max(0, Number(settings.defaultDeliveryFee) || 0)),
      orderPrefix: clampStr(settings.orderPrefix, 16),
      nextOrderSeq: Math.min(100000000, Math.max(1, Math.floor(Number(settings.nextOrderSeq) || 1))),
      defaultMsgLang: settings.defaultMsgLang,
      updatedAt: serverTimestamp(),
    };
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
        paymentMethod: d.paymentMethod || 'COD',
        paymentStatus: d.paymentStatus || 'Unpaid',
        status: d.status || 'pending',
        courier: String(d.courier || ''),
        trackingNumber: String(d.trackingNumber || ''),
        notes: String(d.notes || ''),
        date: String(d.date || ''),
        createdAt: createdAtMs,
        lastMessagedAt: typeof d.lastMessagedAt === 'number' ? d.lastMessagedAt : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function sanitizeItems(items: Order['items']) {
  const clean = items
    .slice(0, 50)
    .map((it) => ({
      id: (it.id || `it_${Math.random().toString(36).slice(2, 8)}`)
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
    if (typeof order.lastMessagedAt === 'number') {
      payload.lastMessagedAt = order.lastMessagedAt;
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
    if (typeof order.lastMessagedAt === 'number') {
      payload.lastMessagedAt = order.lastMessagedAt;
    }
    await updateDoc(doc(db, 'users', uid, 'orders', order.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudOrderStatus(
  uid: string,
  orderId: string,
  status: OrderStatus
): Promise<void> {
  const path = `users/${uid}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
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
