import type { CurrencyCode, PaymentMethod } from '../types';

export interface RegionProfile {
  regionName: string;
  namePlaceholder: string;
  phonePlaceholder: string;
  cityPlaceholder: string;
  addressPlaceholder: string;
  defaultDeliveryEstimate: string;
  paymentOptions: { value: PaymentMethod; label: string }[];
}

export const REGION_PROFILES: Record<CurrencyCode, RegionProfile> = {
  PKR: {
    regionName: 'Pakistan',
    namePlaceholder: 'e.g. Ayesha Khan',
    phonePlaceholder: '0300-1234567',
    cityPlaceholder: 'Lahore / Karachi',
    addressPlaceholder: 'House #, Street, Area / Sector',
    defaultDeliveryEstimate: '2–4 business days',
    paymentOptions: [
      { value: 'COD', label: 'Cash on Delivery (COD)' },
      { value: 'EasyPaisa / JazzCash', label: 'EasyPaisa / JazzCash' },
      { value: 'Bank Transfer', label: 'Bank Transfer' },
      { value: 'Paid Online', label: 'Card / Paid Online' },
    ],
  },
  INR: {
    regionName: 'India',
    namePlaceholder: 'e.g. Priya Sharma',
    phonePlaceholder: '98765 43210',
    cityPlaceholder: 'Mumbai / Delhi',
    addressPlaceholder: 'Flat #, Building, Locality, PIN',
    defaultDeliveryEstimate: '3–5 business days',
    paymentOptions: [
      { value: 'COD', label: 'Cash on Delivery (COD)' },
      { value: 'EasyPaisa / JazzCash', label: 'UPI (GPay / PhonePe / Paytm)' },
      { value: 'Bank Transfer', label: 'Bank Transfer (NEFT / IMPS)' },
      { value: 'Paid Online', label: 'Card / Paid Online' },
    ],
  },
  AED: {
    regionName: 'United Arab Emirates',
    namePlaceholder: 'e.g. Fatima Al-Mansoor',
    phonePlaceholder: '050 123 4567',
    cityPlaceholder: 'Dubai / Abu Dhabi',
    addressPlaceholder: 'Building / Villa #, Street, Area',
    defaultDeliveryEstimate: '1–3 business days',
    paymentOptions: [
      { value: 'COD', label: 'Cash on Delivery (COD)' },
      { value: 'EasyPaisa / JazzCash', label: 'Tabby / Tamara / Wallet' },
      { value: 'Bank Transfer', label: 'Bank Transfer' },
      { value: 'Paid Online', label: 'Card / Apple Pay' },
    ],
  },
  SAR: {
    regionName: 'Saudi Arabia',
    namePlaceholder: 'e.g. Abdullah Al-Harbi',
    phonePlaceholder: '055 123 4567',
    cityPlaceholder: 'Riyadh / Jeddah',
    addressPlaceholder: 'District, Street, Building #',
    defaultDeliveryEstimate: '2–4 business days',
    paymentOptions: [
      { value: 'COD', label: 'Cash on Delivery (COD)' },
      { value: 'EasyPaisa / JazzCash', label: 'STC Pay / Tabby / Tamara' },
      { value: 'Bank Transfer', label: 'Bank Transfer' },
      { value: 'Paid Online', label: 'Mada / Card / Apple Pay' },
    ],
  },
  USD: {
    regionName: 'United States / International',
    namePlaceholder: 'e.g. Jordan Smith',
    phonePlaceholder: '+1 555 234 5678',
    cityPlaceholder: 'New York / Los Angeles',
    addressPlaceholder: 'Street Address, Apt / Suite, ZIP',
    defaultDeliveryEstimate: '3–6 business days',
    paymentOptions: [
      { value: 'Paid Online', label: 'Card / Apple Pay / Google Pay' },
      { value: 'EasyPaisa / JazzCash', label: 'PayPal / Cash App / Venmo' },
      { value: 'Bank Transfer', label: 'Bank Transfer / Zelle' },
      { value: 'COD', label: 'Cash on Delivery (COD)' },
    ],
  },
  GBP: {
    regionName: 'United Kingdom',
    namePlaceholder: 'e.g. Amelia Patel',
    phonePlaceholder: '07700 900123',
    cityPlaceholder: 'London / Manchester',
    addressPlaceholder: 'House #, Street, Postcode',
    defaultDeliveryEstimate: '2–4 business days',
    paymentOptions: [
      { value: 'Paid Online', label: 'Card / Apple Pay' },
      { value: 'EasyPaisa / JazzCash', label: 'PayPal' },
      { value: 'Bank Transfer', label: 'Bank Transfer (Faster Payments)' },
      { value: 'COD', label: 'Cash on Delivery (COD)' },
    ],
  },
  EUR: {
    regionName: 'Europe',
    namePlaceholder: 'e.g. Sofia Martinez',
    phonePlaceholder: '+34 612 345 678',
    cityPlaceholder: 'Madrid / Berlin / Paris',
    addressPlaceholder: 'Street, Apt #, Postal Code',
    defaultDeliveryEstimate: '3–5 business days',
    paymentOptions: [
      { value: 'Paid Online', label: 'Card / Apple Pay' },
      { value: 'EasyPaisa / JazzCash', label: 'PayPal / Klarna' },
      { value: 'Bank Transfer', label: 'SEPA Bank Transfer' },
      { value: 'COD', label: 'Cash on Delivery (COD)' },
    ],
  },
};

export function getRegionProfile(currency: CurrencyCode | undefined): RegionProfile {
  return (currency && REGION_PROFILES[currency]) || REGION_PROFILES.USD;
}

export function getPaymentLabel(method: PaymentMethod, currency: CurrencyCode | undefined): string {
  const profile = getRegionProfile(currency);
  const found = profile.paymentOptions.find((p) => p.value === method);
  return found ? found.label : method;
}

export function getSafeHttpsUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function detectDefaultRegion(): {
  countryCode: string;
  currency: CurrencyCode;
  defaultDeliveryFee: number;
  deliveryEstimate: string;
} {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz === 'Asia/Karachi') {
      return { countryCode: '92', currency: 'PKR', defaultDeliveryFee: 250, deliveryEstimate: '2–4 business days' };
    }
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') {
      return { countryCode: '91', currency: 'INR', defaultDeliveryFee: 60, deliveryEstimate: '3–5 business days' };
    }
    if (tz === 'Asia/Dubai' || tz === 'Asia/Muscat') {
      return { countryCode: tz === 'Asia/Muscat' ? '968' : '971', currency: 'AED', defaultDeliveryFee: 15, deliveryEstimate: '1–3 business days' };
    }
    if (tz === 'Asia/Riyadh') {
      return { countryCode: '966', currency: 'SAR', defaultDeliveryFee: 20, deliveryEstimate: '2–4 business days' };
    }
    if (tz === 'Europe/London') {
      return { countryCode: '44', currency: 'GBP', defaultDeliveryFee: 4, deliveryEstimate: '2–4 business days' };
    }
    if (tz.startsWith('Europe/')) {
      return { countryCode: '34', currency: 'EUR', defaultDeliveryFee: 5, deliveryEstimate: '3–5 business days' };
    }
  } catch {
    // Fallback to international USD defaults
  }
  return { countryCode: '1', currency: 'USD', defaultDeliveryFee: 5, deliveryEstimate: '3–6 business days' };
}

export function buildCourierTrackingUrl(courier: string, trackingNumber: string): string {
  const tr = trackingNumber.trim();
  if (!tr) return '';
  const q = encodeURIComponent(tr);
  const c = courier.trim().toLowerCase();

  if (c.includes('dhl')) return `https://www.dhl.com/global-en/home/tracking.html?tracking-id=${q}`;
  if (c.includes('fedex')) return `https://www.fedex.com/fedextrack/?trknbr=${q}`;
  if (c.includes('ups')) return `https://www.ups.com/track?tracknum=${q}`;
  if (c.includes('usps')) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${q}`;
  if (c.includes('dpd')) return `https://www.dpd.com/tracking?parcelNumber=${q}`;
  if (c.includes('evri') || c.includes('hermes')) return `https://www.evri.com/track/parcel/${q}`;
  if (c.includes('canada post')) return `https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${q}`;
  if (c.includes('australia post')) return `https://auspost.com.au/mypost/track/#/details/${q}`;
  if (c.includes('aramex')) return `https://www.aramex.com/track/results?ShipmentNumber=${q}`;
  if (c.includes('naqel')) return `https://www.naqelexpress.com/en/sa/tracking/?waybill=${q}`;
  if (c.includes('royal')) return `https://www.royalmail.com/track-your-item#/tracking-results/${q}`;
  if (c.includes('correos')) return `https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=${q}`;
  if (c.includes('estafeta')) return `https://www.estafeta.com/herramientas/rastreo?wayBill=${q}`;
  if (c.includes('shiprocket')) return `https://shiprocket.co/tracking/${q}`;
  if (c.includes('ecom express')) return `https://ecomexpress.in/tracking/?awb_field=${q}`;
  if (c.includes('j&t')) return `https://www.jtexpress.ph/trajectoryQuery?waybillNo=${q}`;
  if (c.includes('ninja van')) return `https://www.ninjavan.co/en-sg/tracking?id=${q}`;
  if (c.includes('lbc')) return `https://www.lbcexpress.com/track/?tracking_no=${q}`;
  if (c.includes('tcs')) return `https://www.tcsexpress.com/track/${q}`;
  if (c.includes('leopard')) return `https://www.leopardscourier.com/leopards-tracking?track_numbers=${q}`;
  if (c.includes('postex')) return `https://postex.pk/tracking?cn=${q}`;
  if (c.includes('trax')) return `https://sonic.pk/tracking?tracking_number=${q}`;
  if (c.includes('blueex')) return `https://www.blue-ex.com/tracking?trackno=${q}`;
  if (c.includes('m&p') || c.includes('mulphilog')) return `https://www.mulphilog.com/tracking/${q}`;
  if (c.includes('delhivery')) return `https://www.delhivery.com/track/package/${q}`;
  if (c.includes('blue dart') || c.includes('bluedart')) return `https://www.bluedart.com/tracking?trackno=${q}`;
  if (c.includes('smsa')) return `https://www.smsaexpress.com/track/?tracknumbers=${q}`;
  return '';
}

export function normalizePhoneKey(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  return digits.slice(-9);
}

export function playNewOrderSound(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 880, start: 0, dur: 0.14 },
      { freq: 1174.66, start: 0.15, dur: 0.22 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore audio autoplay blocks cleanly
  }
}

export function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[\s]+/, '');
  const neutralized = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
