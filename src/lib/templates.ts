import {
  CURRENCIES,
  calcOrderSubtotal,
  calcOrderTotal,
  type MsgLang,
  type Order,
  type ShopSettings,
  type TemplateKey,
  type TemplateStore,
} from '../types';

export const TEMPLATE_META: {
  key: TemplateKey;
  en: string;
  ur: string;
  descEn: string;
  descUr: string;
  suggestedStatus?: Order['status'];
}[] = [
  {
    key: 'confirmation',
    en: 'Order Confirmation',
    ur: 'Order Confirmation',
    descEn: 'Send right after receiving a new order to confirm address and COD total.',
    descUr: 'Naya order aane par address aur bill confirm karne ke liye bhein.',
    suggestedStatus: 'sent',
  },
  {
    key: 'reminder',
    en: 'Confirmation Reminder',
    ur: 'Yaad-dehani (Reminder)',
    descEn: 'Gentle follow-up when a customer has not replied yet.',
    descUr: 'Jab customer ne abhi tak reply na diya ho to yaad dilain.',
    suggestedStatus: 'sent',
  },
  {
    key: 'dispatched',
    en: 'Order Dispatched',
    ur: 'Order Rawana (Dispatched)',
    descEn: 'Share courier name and tracking number after handover.',
    descUr: 'Parcel bhejne ke baad courier aur tracking number share karain.',
    suggestedStatus: 'dispatched',
  },
  {
    key: 'out_for_delivery',
    en: 'Out for Delivery',
    ur: 'Delivery par Nikla Hai',
    descEn: 'Remind customer to keep phone active and cash ready.',
    descUr: 'Customer ko cash ready aur phone active rakhne ka message bhein.',
    suggestedStatus: 'dispatched',
  },
  {
    key: 'delivered',
    en: 'Delivered & Thank You',
    ur: 'Shukriya / Review',
    descEn: 'Thank customer after delivery and invite feedback.',
    descUr: 'Order milne ke baad shukriya ada karain aur feedback mangain.',
    suggestedStatus: 'delivered',
  },
  {
    key: 'cancelled',
    en: 'Order Cancelled',
    ur: 'Order Cancel Notice',
    descEn: 'Polite confirmation that the order has been cancelled.',
    descUr: 'Order cancel hone ki itlaa adab se dein.',
    suggestedStatus: 'cancelled',
  },
];

export const TEMPLATE_VARIABLES = [
  '{{order_id}}',
  '{{customer_name}}',
  '{{phone}}',
  '{{city}}',
  '{{address}}',
  '{{items}}',
  '{{subtotal}}',
  '{{delivery}}',
  '{{discount}}',
  '{{total}}',
  '{{payment_method}}',
  '{{courier}}',
  '{{tracking}}',
  '{{shop_name}}',
  '{{shop_phone}}',
  '{{confirm_link}}',
];

export const DEFAULT_TEMPLATES: TemplateStore = {
  confirmation: {
    roman: `Assalam-o-Alaikum {{customer_name}}! 👋
*{{shop_name}}* se order karne ka shukriya.

*Order Details (#{{order_id}})*
{{items}}

Subtotal: {{subtotal}}
Delivery: {{delivery}}
Discount: {{discount}}
*Total ({{payment_method}}): {{total}}*

*Delivery Address:*
{{address}}, {{city}}

Barah-e-karam *YES* reply kar ke apna order aur address confirm kar dein taake hum parcel jald rawana kar sakein. Shukriya!`,
    english: `Hello {{customer_name}},
Thank you for ordering from *{{shop_name}}*!

*Order Summary (#{{order_id}})*
{{items}}

Subtotal: {{subtotal}}
Delivery: {{delivery}}
Discount: {{discount}}
*Total ({{payment_method}}): {{total}}*

*Shipping Address:*
{{address}}, {{city}}

Please reply *YES* to confirm your order and address so we can dispatch your parcel right away. Thank you!`,
    urdu: `السلام علیکم {{customer_name}}!
*{{shop_name}}* سے آرڈر کرنے کا شکریہ۔

*آرڈر نمبر: #{{order_id}}*
{{items}}

کل رقم ({{payment_method}}): *{{total}}*
ڈیلیوری چارجز: {{delivery}}

*پتہ:*
{{address}}, {{city}}

برائے مہربانی *جی ہاں / YES* لکھ کر اپنا آرڈر کنفرم کر دیں تاکہ پارسل روانہ کیا جا سکے۔ شکریہ!`,
  },

  reminder: {
    roman: `Assalam-o-Alaikum {{customer_name}},
Hum aapke order *#{{order_id}}* (*{{total}}*) ki confirmation ka intezar kar rahe hain.

*Address:* {{address}}, {{city}}

Agar aap order lena chahte hain to *YES* reply kar dein, ya koi tabdeeli ho to bata dein. Shukriya!
— *{{shop_name}}*`,
    english: `Hello {{customer_name}},
Just a quick reminder regarding your order *#{{order_id}}* (*{{total}}*) from *{{shop_name}}*.

*Address:* {{address}}, {{city}}

Please reply *YES* to confirm dispatch, or let us know if you need any changes. Thank you!`,
    urdu: `السلام علیکم {{customer_name}}!
ہم آپ کے آرڈر *#{{order_id}}* (*{{total}}*) کی کنفرمیشن کا انتظار کر رہے ہیں۔

*پتہ:* {{address}}, {{city}}

اگر آپ آرڈر کنفرم کرنا چاہتے ہیں تو *YES* جواب دیں، یا کسی تبدیلی کی صورت میں آگاہ کریں۔ شکریہ!
— *{{shop_name}}*`,
  },

  dispatched: {
    roman: `Assalam-o-Alaikum {{customer_name}}! 📦
Aapka order *#{{order_id}}* dispatch kar diya gaya hai.

*Courier:* {{courier}}
*Tracking #:* {{tracking}}
*Total ({{payment_method}}):* {{total}}

Umeed hai parcel 2 se 4 din mein mil jayega. Barah-e-karam apna phone active rakhein.
Shukriya — *{{shop_name}}*`,
    english: `Great news, {{customer_name}}! Your order *#{{order_id}}* has been dispatched.

*Courier:* {{courier}}
*Tracking #:* {{tracking}}
*Amount ({{payment_method}}):* {{total}}

Please keep your phone reachable for delivery. Thank you for shopping with *{{shop_name}}*!`,
    urdu: `السلام علیکم {{customer_name}}!
آپ کا آرڈر *#{{order_id}}* روانہ کر دیا گیا ہے۔

*کوریئر:* {{courier}}
*ٹریکنگ نمبر:* {{tracking}}
*رقم ({{payment_method}}):* {{total}}

برائے مہربانی ڈیلیوری کے لیے اپنا نمبر آن رکھیں۔ شکریہ — *{{shop_name}}*`,
  },

  out_for_delivery: {
    roman: `Assalam-o-Alaikum {{customer_name}},
Aapka *{{shop_name}}* ka parcel (*#{{order_id}}*) aaj delivery par hai!

Barah-e-karam *{{total}}* ({{payment_method}}) tayyar rakhein aur rider ki call receive kar lein.
Shukriya!`,
    english: `Hello {{customer_name}},
Your order *#{{order_id}}* from *{{shop_name}}* is out for delivery today!

Please keep *{{total}}* ({{payment_method}}) ready and keep your phone handy for the rider. Thank you!`,
    urdu: `السلام علیکم {{customer_name}}!
آپ کا آرڈر *#{{order_id}}* آج ڈیلیوری کے لیے نکل چکا ہے۔

برائے مہربانی *{{total}}* ({{payment_method}}) تیار رکھیں اور رائیڈر کی کال اٹینڈ کریں۔ شکریہ — *{{shop_name}}*`,
  },

  delivered: {
    roman: `Assalam-o-Alaikum {{customer_name}}! 😊
Humein khushi hai ke aapko order *#{{order_id}}* mil gaya.

Agar cheez pasand aayi ho to apna qeemti feedback zaroor dein. Dobara khidmat ka mauqa dein!
— *{{shop_name}}*`,
    english: `Hello {{customer_name}},
We hope you are happy with your order *#{{order_id}}* from *{{shop_name}}*!

We would love to hear your quick feedback. Thank you for trusting us and we look forward to serving you again!`,
    urdu: `السلام علیکم {{customer_name}}!
امید ہے آپ کو آرڈر *#{{order_id}}* پسند آیا ہوگا۔

اپنی قیمتی رائے سے ضرور آگاہ کریں۔ *{{shop_name}}* سے خریداری کا بے حد شکریہ!`,
  },

  cancelled: {
    roman: `Assalam-o-Alaikum {{customer_name}},
Aapki darkhwast par order *#{{order_id}}* cancel kar diya gaya hai.

Agar future mein dobara order karna ho to hum hazir hain.
Shukriya — *{{shop_name}}*`,
    english: `Hello {{customer_name}},
Your order *#{{order_id}}* with *{{shop_name}}* has been cancelled as requested.

Please reach out anytime if you would like to reorder or need assistance. Thank you!`,
    urdu: `السلام علیکم {{customer_name}}!
آپ کی درخواست پر آرڈر *#{{order_id}}* منسوخ کر دیا گیا ہے۔

آئندہ کسی بھی آرڈر یا رہنمائی کے لیے ہم حاضر ہیں۔ شکریہ — *{{shop_name}}*`,
  },
};

export function cleanWhatsAppPhone(raw: string, defaultCountryCode = '92'): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return defaultCountryCode + digits.slice(1);
  if (digits.length === 10 && !digits.startsWith(defaultCountryCode)) {
    return defaultCountryCode + digits;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string, defaultCountryCode = '92'): string {
  const cleaned = cleanWhatsAppPhone(phone, defaultCountryCode);
  const encoded = encodeURIComponent(message);
  return cleaned ? `https://wa.me/${cleaned}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function formatCurrencyAmount(amount: number, settings: ShopSettings): string {
  const sym = CURRENCIES[settings.currency].symbol;
  const formatted = amount.toLocaleString(undefined, {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sym} ${formatted}`;
}

export function renderTemplate(
  template: string,
  order: Order,
  settings: ShopSettings,
  confirmLink = ''
): string {
  const itemsText =
    order.items.length > 0
      ? order.items
          .map(
            (i) =>
              `• ${i.qty}× ${i.name} — ${formatCurrencyAmount(i.qty * i.price, settings)}`
          )
          .join('\n')
      : '• (No items listed)';

  const subtotal = calcOrderSubtotal(order);
  const total = calcOrderTotal(order);

  const map: Record<string, string> = {
    '{{order_id}}': order.orderNumber,
    '{{customer_name}}': order.customerName || 'Customer',
    '{{phone}}': order.phone,
    '{{city}}': order.city || '-',
    '{{address}}': order.address || '-',
    '{{items}}': itemsText,
    '{{subtotal}}': formatCurrencyAmount(subtotal, settings),
    '{{delivery}}':
      order.deliveryFee > 0 ? formatCurrencyAmount(order.deliveryFee, settings) : 'FREE',
    '{{discount}}':
      order.discount > 0 ? `-${formatCurrencyAmount(order.discount, settings)}` : formatCurrencyAmount(0, settings),
    '{{total}}': formatCurrencyAmount(total, settings),
    '{{payment_method}}': order.paymentMethod,
    '{{courier}}': order.courier || 'TBD',
    '{{tracking}}': order.trackingNumber || 'Will share soon',
    '{{shop_name}}': settings.shopName || 'Our Store',
    '{{shop_phone}}': settings.shopPhone || '',
    '{{confirm_link}}': confirmLink || '',
  };

  let out = template;
  for (const [token, value] of Object.entries(map)) {
    out = out.split(token).join(value);
  }
  return out;
}

export function getMsgLangLabel(lang: MsgLang): string {
  if (lang === 'roman') return 'Roman Urdu';
  if (lang === 'urdu') return 'Urdu';
  return 'English';
}
