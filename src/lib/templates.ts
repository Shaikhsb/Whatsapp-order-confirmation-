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
import { getPaymentLabel } from './regions';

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
    descEn: 'Share courier name, tracking number, and live tracking link after handover.',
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
  '{{tracking_link}}',
  '{{shop_name}}',
  '{{shop_phone}}',
  '{{confirm_link}}',
];

export const DEFAULT_TEMPLATES: TemplateStore = {
  confirmation: {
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
    arabic: `مرحباً {{customer_name}}،
شكراً لطلبك من *{{shop_name}}*!

*ملخص الطلب (#{{order_id}})*
{{items}}

المجموع الفرعي: {{subtotal}}
التوصيل: {{delivery}}
الخصم: {{discount}}
*الإجمالي ({{payment_method}}): {{total}}*

*عنوان التوصيل:*
{{address}}, {{city}}

يرجى الرد بكلمة *نعم / YES* لتأكيد طلبك وعنوانك حتى نتمكن من شحنه فوراً. شكراً لك!`,
    hindi: `नमस्ते {{customer_name}},
*{{shop_name}}* से ऑर्डर करने के लिए धन्यवाद!

*ऑर्डर विवरण (#{{order_id}})*
{{items}}

सबटोटल: {{subtotal}}
डिलीवरी: {{delivery}}
डिस्काउंट: {{discount}}
*कुल राशि ({{payment_method}}): {{total}}*

*पता:*
{{address}}, {{city}}

कृपया अपना ऑर्डर कन्फर्म करने के लिए *YES* रिप्लाई करें ताकि हम पार्सल जल्द भेज सकें। धन्यवाद!`,
    spanish: `Hola {{customer_name}},
¡Gracias por tu pedido en *{{shop_name}}*!

*Resumen del pedido (#{{order_id}})*
{{items}}

Subtotal: {{subtotal}}
Envío: {{delivery}}
Descuento: {{discount}}
*Total ({{payment_method}}): {{total}}*

*Dirección de entrega:*
{{address}}, {{city}}

Por favor responde *SÍ / YES* para confirmar tu pedido y dirección y enviarlo de inmediato. ¡Gracias!`,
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
    english: `Hello {{customer_name}},
Just a quick reminder regarding your order *#{{order_id}}* (*{{total}}*) from *{{shop_name}}*.

*Address:* {{address}}, {{city}}

Please reply *YES* to confirm dispatch, or let us know if you need any changes. Thank you!`,
    arabic: `مرحباً {{customer_name}}،
تذكير لطيف بخصوص طلبك رقم *#{{order_id}}* (*{{total}}*) من *{{shop_name}}*.

*العنوان:* {{address}}, {{city}}

يرجى الرد بـ *نعم / YES* لتأكيد الشحن، أو إبلاغنا إذا كنت ترغب بأي تعديل. شكراً!`,
    hindi: `नमस्ते {{customer_name}},
*{{shop_name}}* से आपके ऑर्डर *#{{order_id}}* (*{{total}}*) के लिए यह एक छोटा रिमाइंडर है।

*पता:* {{address}}, {{city}}

डिस्पैच कन्फर्म करने के लिए *YES* रिप्लाई करें या किसी बदलाव के लिए हमें बताएं। धन्यवाद!`,
    spanish: `Hola {{customer_name}},
Te recordamos sobre tu pedido *#{{order_id}}* (*{{total}}*) en *{{shop_name}}*.

*Dirección:* {{address}}, {{city}}

Responde *SÍ / YES* para confirmar el envío o avísanos si necesitas algún cambio. ¡Gracias!`,
    roman: `Assalam-o-Alaikum {{customer_name}},
Hum aapke order *#{{order_id}}* (*{{total}}*) ki confirmation ka intezar kar rahe hain.

*Address:* {{address}}, {{city}}

Agar aap order lena chahte hain to *YES* reply kar dein, ya koi tabdeeli ho to bata dein. Shukriya!
— *{{shop_name}}*`,
    urdu: `السلام علیکم {{customer_name}}!
ہم آپ کے آرڈر *#{{order_id}}* (*{{total}}*) کی کنفرمیشن کا انتظار کر رہے ہیں۔

*پتہ:* {{address}}, {{city}}

اگر آپ آرڈر کنفرم کرنا چاہتے ہیں تو *YES* جواب دیں، یا کسی تبدیلی کی صورت میں آگاہ کریں۔ شکریہ!
— *{{shop_name}}*`,
  },

  dispatched: {
    english: `Great news, {{customer_name}}! Your order *#{{order_id}}* has been dispatched.

*Courier:* {{courier}}
*Tracking #:* {{tracking}}
*Amount ({{payment_method}}):* {{total}}

Please keep your phone reachable for delivery. Thank you for shopping with *{{shop_name}}*!`,
    arabic: `أخبار سارة يا {{customer_name}}! تم شحن طلبك رقم *#{{order_id}}*.

*شركة الشحن:* {{courier}}
*رقم التتبع:* {{tracking}}
*المبلغ ({{payment_method}}):* {{total}}

يرجى إبقاء هاتفك متاحاً لاستلام الطلب. شكراً لتسوقك من *{{shop_name}}*!`,
    hindi: `अच्छी खबर, {{customer_name}}! आपका ऑर्डर *#{{order_id}}* भेज दिया गया है।

*कूरियर:* {{courier}}
*ट्रैकिंग #:* {{tracking}}
*राशि ({{payment_method}}):* {{total}}

कृपया डिलीवरी के लिए अपना फोन चालू रखें। *{{shop_name}}* से खरीदारी के लिए धन्यवाद!`,
    spanish: `¡Buenas noticias, {{customer_name}}! Tu pedido *#{{order_id}}* ya fue enviado.

*Mensajería:* {{courier}}
*Seguimiento #:* {{tracking}}
*Total ({{payment_method}}):* {{total}}

Por favor mantén tu teléfono disponible para la entrega. ¡Gracias por comprar en *{{shop_name}}*!`,
    roman: `Assalam-o-Alaikum {{customer_name}}! 📦
Aapka order *#{{order_id}}* dispatch kar diya gaya hai.

*Courier:* {{courier}}
*Tracking #:* {{tracking}}
*Total ({{payment_method}}):* {{total}}

Umeed hai parcel jald mil jayega. Barah-e-karam apna phone active rakhein.
Shukriya — *{{shop_name}}*`,
    urdu: `السلام علیکم {{customer_name}}!
آپ کا آرڈر *#{{order_id}}* روانہ کر دیا گیا ہے۔

*کوریئر:* {{courier}}
*ٹریکنگ نمبر:* {{tracking}}
*رقم ({{payment_method}}):* {{total}}

برائے مہربانی ڈیلیوری کے لیے اپنا نمبر آن رکھیں۔ شکریہ — *{{shop_name}}*`,
  },

  out_for_delivery: {
    english: `Hello {{customer_name}},
Your order *#{{order_id}}* from *{{shop_name}}* is out for delivery today!

Please keep *{{total}}* ({{payment_method}}) ready and keep your phone handy for the rider. Thank you!`,
    arabic: `مرحباً {{customer_name}}،
طلبك رقم *#{{order_id}}* من *{{shop_name}}* خرج للتوصيل اليوم!

يرجى تجهيز *{{total}}* ({{payment_method}}) وإبقاء هاتفك متاحاً لمندوب التوصيل. شكراً!`,
    hindi: `नमस्ते {{customer_name}},
*{{shop_name}}* से आपका ऑर्डर *#{{order_id}}* आज डिलीवरी के लिए निकल गया है!

कृपया *{{total}}* ({{payment_method}}) तैयार रखें और डिलीवरी पार्टनर की कॉल उठाएं। धन्यवाद!`,
    spanish: `Hola {{customer_name}},
¡Tu pedido *#{{order_id}}* de *{{shop_name}}* está en camino hoy!

Ten listo *{{total}}* ({{payment_method}}) y mantén tu teléfono cerca. ¡Gracias!`,
    roman: `Assalam-o-Alaikum {{customer_name}},
Aapka *{{shop_name}}* ka parcel (*#{{order_id}}*) aaj delivery par hai!

Barah-e-karam *{{total}}* ({{payment_method}}) tayyar rakhein aur rider ki call receive kar lein.
Shukriya!`,
    urdu: `السلام علیکم {{customer_name}}!
آپ کا آرڈر *#{{order_id}}* آج ڈیلیوری کے لیے نکل چکا ہے۔

برائے مہربانی *{{total}}* ({{payment_method}}) تیار رکھیں اور رائیڈر کی کال اٹینڈ کریں۔ شکریہ — *{{shop_name}}*`,
  },

  delivered: {
    english: `Hello {{customer_name}},
We hope you are happy with your order *#{{order_id}}* from *{{shop_name}}*!

We would love to hear your quick feedback. Thank you for trusting us and we look forward to serving you again!`,
    arabic: `مرحباً {{customer_name}}،
نتمنى أن يكون طلبك رقم *#{{order_id}}* من *{{shop_name}}* قد نال إعجابك!

يسعدنا سماع رأيك وتقييمك. شكراً لثقتك بنا ونتطلع لخدمتك مجدداً!`,
    hindi: `नमस्ते {{customer_name}},
उम्मीद है आपको *{{shop_name}}* का आपका ऑर्डर *#{{order_id}}* पसंद आया होगा!

कृपया अपना फीडबैक ज़रूर दें। हम पर भरोसा करने के लिए बहुत धन्यवाद!`,
    spanish: `Hola {{customer_name}},
¡Esperamos que te encante tu pedido *#{{order_id}}* de *{{shop_name}}*!

Nos encantaría recibir tu opinión. ¡Gracias por confiar en nosotros!`,
    roman: `Assalam-o-Alaikum {{customer_name}}! 😊
Humein khushi hai ke aapko order *#{{order_id}}* mil gaya.

Agar cheez pasand aayi ho to apna qeemti feedback zaroor dein. Dobara khidmat ka mauqa dein!
— *{{shop_name}}*`,
    urdu: `السلام علیکم {{customer_name}}!
امید ہے آپ کو آرڈر *#{{order_id}}* پسند آیا ہوگا۔

اپنی قیمتی رائے سے ضرور آگاہ کریں۔ *{{shop_name}}* سے خریداری کا بے حد شکریہ!`,
  },

  cancelled: {
    english: `Hello {{customer_name}},
Your order *#{{order_id}}* with *{{shop_name}}* has been cancelled as requested.

Please reach out anytime if you would like to reorder or need assistance. Thank you!`,
    arabic: `مرحباً {{customer_name}}،
تم إلغاء طلبك رقم *#{{order_id}}* لدى *{{shop_name}}* بناءً على طلبك.

لا تتردد بالتواصل معنا في أي وقت إذا رغبت بإعادة الطلب أو المساعدة. شكراً لك!`,
    hindi: `नमस्ते {{customer_name}},
आपके अनुरोध पर *{{shop_name}}* का आपका ऑर्डर *#{{order_id}}* रद्द कर दिया गया है।

यदि आप दोबारा ऑर्डर करना चाहें या कोई मदद चाहिए, तो कभी भी संपर्क करें। धन्यवाद!`,
    spanish: `Hola {{customer_name}},
Tu pedido *#{{order_id}}* en *{{shop_name}}* ha sido cancelado como solicitaste.

Escríbenos cuando quieras volver a pedir o si necesitas ayuda. ¡Gracias!`,
    roman: `Assalam-o-Alaikum {{customer_name}},
Aapki darkhwast par order *#{{order_id}}* cancel kar diya gaya hai.

Agar future mein dobara order karna ho to hum hazir hain.
Shukriya — *{{shop_name}}*`,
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
  const sym = CURRENCIES[settings.currency]?.symbol || settings.currency;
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
  confirmLink = '',
  trackingLink = ''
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
      order.discount > 0
        ? `-${formatCurrencyAmount(order.discount, settings)}`
        : formatCurrencyAmount(0, settings),
    '{{total}}': formatCurrencyAmount(total, settings),
    '{{payment_method}}': getPaymentLabel(order.paymentMethod, settings.currency),
    '{{courier}}': order.courier || 'TBD',
    '{{tracking}}': order.trackingNumber || 'Will share soon',
    '{{tracking_link}}': trackingLink || '',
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
  switch (lang) {
    case 'roman':
      return 'Roman Urdu';
    case 'urdu':
      return 'Urdu';
    case 'arabic':
      return 'Arabic';
    case 'hindi':
      return 'Hindi';
    case 'spanish':
      return 'Spanish';
    default:
      return 'English';
  }
}

export function isRtlMsgLang(lang: MsgLang): boolean {
  return lang === 'urdu' || lang === 'arabic';
}
