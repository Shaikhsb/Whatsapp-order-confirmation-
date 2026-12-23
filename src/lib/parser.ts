import type { OrderItem, PaymentMethod } from '../types';

export interface ParsedOrderDraft {
  customerName: string;
  phone: string;
  city: string;
  address: string;
  items: OrderItem[];
  paymentMethod: PaymentMethod;
  notes: string;
}

const KNOWN_CITIES = [
  'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan',
  'Peshawar', 'Quetta', 'Sialkot', 'Gujranwala', 'Hyderabad', 'Bahawalpur',
  'Sargodha', 'Sukkur', 'Abbottabad', 'Mardan', 'Sahiwal', 'Okara',
  'Mumbai', 'Delhi', 'Bangalore', 'Bengaluru', 'Chennai', 'Kolkata', 'Pune', 'Jaipur',
  'Dubai', 'Abu Dhabi', 'Sharjah', 'Riyadh', 'Jeddah', 'Dammam', 'Doha', 'Kuwait City',
  'London', 'Manchester', 'Birmingham', 'Paris', 'Berlin', 'Madrid', 'Barcelona',
  'New York', 'Los Angeles', 'Chicago', 'Houston', 'Miami', 'Austin', 'Toronto', 'Vancouver',
  'Mexico City', 'Bogota', 'Sydney', 'Melbourne', 'Singapore', 'Kuala Lumpur',
  'Manila', 'Jakarta', 'Istanbul', 'Cairo', 'Lagos',
];

function genItemId(): string {
  return `it_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Smart offline regex parser that converts pasted WhatsApp/Instagram/Facebook
 * customer order messages into structured order fields.
 */
export function parseRawOrderText(raw: string): ParsedOrderDraft {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let customerName = '';
  let phone = '';
  let city = '';
  let address = '';
  let itemLine = '';
  let detectedPrice = 0;
  let paymentMethod: PaymentMethod = 'COD';
  const extraLines: string[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();

    if (/^(name|naam|customer|full name)\s*[:=-]\s*/i.test(line)) {
      customerName = line.replace(/^(name|naam|customer|full name)\s*[:=-]\s*/i, '').trim();
      continue;
    }

    if (/^(phone|mobile|cell|number|no|contact|whatsapp|wa|ph)\s*[:=-]\s*/i.test(line)) {
      phone = line.replace(/^(phone|mobile|cell|number|no|contact|whatsapp|wa|ph)\s*[:=-]\s*/i, '').trim();
      continue;
    }

    if (/^(city|shehr|town|district)\s*[:=-]\s*/i.test(line)) {
      city = line.replace(/^(city|shehr|town|district)\s*[:=-]\s*/i, '').trim();
      continue;
    }

    if (/^(address|addr|location|pata|delivery address|home|house)\s*[:=-]\s*/i.test(line)) {
      address = line.replace(/^(address|addr|location|pata|delivery address|home|house)\s*[:=-]\s*/i, '').trim();
      continue;
    }

    if (/^(item|items|product|order|cheez|detail|details|article)\s*[:=-]\s*/i.test(line)) {
      itemLine = line.replace(/^(item|items|product|order|cheez|detail|details|article)\s*[:=-]\s*/i, '').trim();
      continue;
    }

    if (/^(total|price|amount|bill|cod|rs|pkr|inr|usd|aed|sar|gbp|eur)\s*[:=-]\s*/i.test(line)) {
      const m = line.match(/[\d,]+(?:\.\d+)?/);
      if (m) detectedPrice = parseFloat(m[0].replace(/,/g, '')) || 0;
      continue;
    }

    if (/easypaisa|jazzcash|upi|gpay|phonepe|paytm|paypal|cash\s*app|venmo|stc\s*pay|tabby|tamara|klarna/i.test(lower)) {
      paymentMethod = 'EasyPaisa / JazzCash';
    } else if (/bank\s*transfer|online\s*transfer|iban|zelle|sepa|neft|imps/i.test(lower)) {
      paymentMethod = 'Bank Transfer';
    } else if (/\bpaid\b|advance paid|apple\s*pay|google\s*pay|stripe/i.test(lower)) {
      paymentMethod = 'Paid Online';
    }

    extraLines.push(line);
  }

  // Fallback phone extraction anywhere in the text (supports international formats)
  if (!phone) {
    const phoneMatch = raw.match(/(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,4}\)[\s-]?)?\d{2,4}[\s-]?\d{3,4}[\s-]?\d{3,4}|(?:\+?\d{1,3}[\s-]?)?0?3\d{2}[\s-]?\d{7}|\+?\d{10,15}/);
    if (phoneMatch) phone = phoneMatch[0].trim();
  }

  // Fallback city extraction from known cities
  if (!city) {
    const lowerAll = raw.toLowerCase();
    for (const c of KNOWN_CITIES) {
      const re = new RegExp(`\\b${c.toLowerCase()}\\b`);
      if (re.test(lowerAll)) {
        city = c;
        break;
      }
    }
  }

  // Fallback price extraction
  if (!detectedPrice) {
    const priceMatch = raw.match(/(?:rs\.?|pkr|inr|usd|aed|sar|gbp|eur|\$|£|€|₹)\s*([\d,]+(?:\.\d+)?)/i);
    if (priceMatch) detectedPrice = parseFloat(priceMatch[1].replace(/,/g, '')) || 0;
  }

  // Guess name/address from remaining unmatched lines
  const filteredExtras = extraLines.filter((l) => !phone || !l.includes(phone));
  if (!customerName && filteredExtras.length > 0 && filteredExtras[0].length < 40 && !/\d{4,}/.test(filteredExtras[0])) {
    customerName = filteredExtras.shift() || '';
  }
  if (!address && filteredExtras.length > 0) {
    const addrCandidate = filteredExtras.find((l) => /house|flat|street|st\.|block|sector|road|colony|phase|near|gali|makan|plot|mohalla|gulberg|dha|model/i.test(l));
    if (addrCandidate) {
      address = addrCandidate;
    } else {
      address = filteredExtras[0];
    }
  }

  // Parse item quantity & name
  const items: OrderItem[] = [];
  if (itemLine) {
    const qtyMatch = itemLine.match(/^(\d+)\s*[x×]?\s+(.+)/i);
    if (qtyMatch) {
      const qty = Math.max(1, parseInt(qtyMatch[1], 10) || 1);
      const name = qtyMatch[2].trim();
      items.push({
        id: genItemId(),
        name,
        qty,
        price: qty > 0 && detectedPrice > 0 ? Math.round((detectedPrice / qty) * 100) / 100 : 0,
      });
    } else {
      items.push({
        id: genItemId(),
        name: itemLine,
        qty: 1,
        price: detectedPrice || 0,
      });
    }
  } else {
    items.push({
      id: genItemId(),
      name: 'Order Item',
      qty: 1,
      price: detectedPrice || 0,
    });
  }

  return {
    customerName,
    phone,
    city,
    address,
    items,
    paymentMethod,
    notes: '',
  };
}
