export type NavView =
  | 'orders'
  | 'reports'
  | 'customers'
  | 'products'
  | 'parser'
  | 'templates'
  | 'connect'
  | 'settings';

export type UiLang = 'en' | 'ur';
export type MsgLang = 'roman' | 'english' | 'urdu' | 'arabic' | 'hindi' | 'spanish';

export const ALL_MSG_LANGS: MsgLang[] = [
  'english',
  'arabic',
  'hindi',
  'spanish',
  'roman',
  'urdu',
];

export type OrderStatus =
  | 'pending'
  | 'sent'
  | 'confirmed'
  | 'packed'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'COD' | 'Bank Transfer' | 'EasyPaisa / JazzCash' | 'Paid Online';

export type CurrencyCode = 'PKR' | 'INR' | 'USD' | 'AED' | 'SAR' | 'GBP' | 'EUR';

export interface OrderItem {
  id: string;
  name: string;
  qty: number;
  price: number;
}

export interface CatalogProduct {
  id: string;
  name: string;
  price: number;
  category?: string;
  stock?: number;
  imageUrl?: string;
  description?: string;
  available: boolean;
}

export interface PromoCode {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  active: boolean;
}

export type StatusHistoryMap = Partial<Record<OrderStatus, number>>;

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: OrderItem[];
  deliveryFee: number;
  discount: number;
  promoCode?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'Unpaid' | 'Paid';
  status: OrderStatus;
  statusHistory?: StatusHistoryMap;
  courier: string;
  trackingNumber: string;
  notes: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
  lastMessagedAt?: number;
  confirmToken?: string;
}

export type ConfirmationStatus = 'pending' | 'confirmed' | 'cancelled';

export interface OrderConfirmationDoc {
  token: string;
  orderId: string;
  orderNumber: string;
  shopName: string;
  shopLogoUrl?: string;
  deliveryEstimate?: string;
  customerFirstName: string;
  itemsSummary: string;
  totalDisplay: string;
  paymentMethod: PaymentMethod;
  city: string;
  courier?: string;
  trackingNumber?: string;
  fulfillmentStatus?: OrderStatus;
  statusHistory?: StatusHistoryMap;
  rating?: number;
  reviewText?: string;
  reviewedAt?: number;
  status: ConfirmationStatus;
}

export type TemplateKey =
  | 'confirmation'
  | 'reminder'
  | 'dispatched'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type TemplateStore = Record<TemplateKey, Record<MsgLang, string>>;

export interface ShopSettings {
  shopName: string;
  shopPhone: string;
  shopLogoUrl?: string;
  shopTagline?: string;
  deliveryEstimate?: string;
  freeDeliveryThreshold?: number;
  promoCodes?: PromoCode[];
  advancePaymentInstructions?: string;
  countryCode: string; // e.g. "92"
  currency: CurrencyCode;
  defaultDeliveryFee: number;
  orderPrefix: string; // e.g. "ORD-"
  nextOrderSeq: number;
  defaultMsgLang: MsgLang;
  products?: CatalogProduct[];
  webhookKey?: string;
}

export interface StoreHookDoc {
  hookKey: string;
  ownerId: string;
  shopName: string;
  shopLogoUrl?: string;
  shopTagline?: string;
  deliveryEstimate?: string;
  freeDeliveryThreshold?: number;
  promoCodes?: PromoCode[];
  advancePaymentInstructions?: string;
  currency: CurrencyCode;
  defaultDeliveryFee: number;
  shopPhone?: string;
  countryCode?: string;
  products?: CatalogProduct[];
  enabled: boolean;
}

export type IncomingOrderSource = 'website' | 'shopify' | 'woocommerce' | 'form' | 'test';

export interface IncomingOrderRecord {
  id: string;
  hookKey: string;
  ownerId: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: OrderItem[];
  deliveryFee: number;
  discount: number;
  promoCode?: string;
  paymentMethod: PaymentMethod;
  notes: string;
  source: IncomingOrderSource;
  createdAt: number;
}

export const CURRENCIES: Record<CurrencyCode, { symbol: string; label: string }> = {
  PKR: { symbol: 'Rs', label: 'PKR (Rs)' },
  INR: { symbol: '₹', label: 'INR (₹)' },
  USD: { symbol: '$', label: 'USD ($)' },
  AED: { symbol: 'AED', label: 'AED' },
  SAR: { symbol: 'SAR', label: 'SAR' },
  GBP: { symbol: '£', label: 'GBP (£)' },
  EUR: { symbol: '€', label: 'EUR (€)' },
};

export const COUNTRY_CODES = [
  { code: '1', label: 'USA / Canada (+1)' },
  { code: '44', label: 'United Kingdom (+44)' },
  { code: '971', label: 'UAE (+971)' },
  { code: '966', label: 'Saudi Arabia (+966)' },
  { code: '91', label: 'India (+91)' },
  { code: '92', label: 'Pakistan (+92)' },
  { code: '61', label: 'Australia (+61)' },
  { code: '64', label: 'New Zealand (+64)' },
  { code: '49', label: 'Germany (+49)' },
  { code: '33', label: 'France (+33)' },
  { code: '34', label: 'Spain (+34)' },
  { code: '39', label: 'Italy (+39)' },
  { code: '31', label: 'Netherlands (+31)' },
  { code: '90', label: 'Turkey (+90)' },
  { code: '20', label: 'Egypt (+20)' },
  { code: '212', label: 'Morocco (+212)' },
  { code: '234', label: 'Nigeria (+234)' },
  { code: '254', label: 'Kenya (+254)' },
  { code: '27', label: 'South Africa (+27)' },
  { code: '965', label: 'Kuwait (+965)' },
  { code: '974', label: 'Qatar (+974)' },
  { code: '968', label: 'Oman (+968)' },
  { code: '973', label: 'Bahrain (+973)' },
  { code: '962', label: 'Jordan (+962)' },
  { code: '880', label: 'Bangladesh (+880)' },
  { code: '65', label: 'Singapore (+65)' },
  { code: '60', label: 'Malaysia (+60)' },
  { code: '62', label: 'Indonesia (+62)' },
  { code: '63', label: 'Philippines (+63)' },
  { code: '52', label: 'Mexico (+52)' },
  { code: '55', label: 'Brazil (+55)' },
  { code: '57', label: 'Colombia (+57)' },
];

export const COURIERS = [
  'DHL',
  'FedEx',
  'UPS',
  'USPS',
  'DPD',
  'Evri / Hermes',
  'Royal Mail',
  'Canada Post',
  'Australia Post',
  'Aramex',
  'SMSA',
  'Naqel',
  'Quiqup',
  'Delhivery',
  'Blue Dart',
  'Shiprocket',
  'Ecom Express',
  'J&T Express',
  'Ninja Van',
  'LBC Express',
  'Correos',
  'Estafeta',
  'TCS',
  'Leopards',
  'PostEx',
  'M&P',
  'Trax',
  'CallCourier',
  'BlueEx',
  'Local Rider',
  'Other',
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { en: string; ur: string; textClass: string }
> = {
  pending: {
    en: 'Pending',
    ur: 'Pending',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
  sent: {
    en: 'Msg Sent',
    ur: 'Msg Bheja',
    textClass: 'text-sky-700 dark:text-sky-400',
  },
  confirmed: {
    en: 'Confirmed',
    ur: 'Confirm',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  },
  packed: {
    en: 'Packed',
    ur: 'Pack Hua',
    textClass: 'text-indigo-700 dark:text-indigo-400',
  },
  dispatched: {
    en: 'Dispatched',
    ur: 'Rawana',
    textClass: 'text-teal-700 dark:text-teal-400',
  },
  delivered: {
    en: 'Delivered',
    ur: 'Mil Gaya',
    textClass: 'text-green-700 dark:text-green-400',
  },
  cancelled: {
    en: 'Cancelled',
    ur: 'Cancel',
    textClass: 'text-red-700 dark:text-red-400',
  },
};

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: 'My Online Store',
  shopPhone: '',
  shopLogoUrl: '',
  shopTagline: '',
  deliveryEstimate: '2–5 business days',
  countryCode: '1',
  currency: 'USD',
  defaultDeliveryFee: 5,
  orderPrefix: 'ORD-',
  nextOrderSeq: 1001,
  defaultMsgLang: 'english',
  products: [],
};

export function calcOrderSubtotal(order: Pick<Order, 'items'>): number {
  return order.items.reduce((sum, item) => sum + item.qty * item.price, 0);
}

export function calcOrderTotal(
  order: Pick<Order, 'items' | 'deliveryFee' | 'discount'>
): number {
  const sub = calcOrderSubtotal(order);
  return Math.max(0, sub + (Number(order.deliveryFee) || 0) - (Number(order.discount) || 0));
}
