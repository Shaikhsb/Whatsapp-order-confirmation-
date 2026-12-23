import { useState } from 'react';
import { Bell, BellOff, Download, LogOut, Plus, Save, Tag, Trash2, Volume2 } from 'lucide-react';
import {
  ALL_MSG_LANGS,
  COUNTRY_CODES,
  CURRENCIES,
  type CurrencyCode,
  type MsgLang,
  type PromoCode,
  type ShopSettings,
  type UiLang,
} from '../types';
import { getMsgLangLabel } from '../lib/templates';
import { getRegionProfile, getSafeHttpsUrl, playNewOrderSound } from '../lib/regions';
import { t } from '../lib/i18n';

interface SettingsViewProps {
  uiLang: UiLang;
  settings: ShopSettings;
  userEmail?: string | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSaveSettings: (s: ShopSettings) => Promise<void> | void;
  onExportCsv: () => void;
  onExportBackup: () => void;
  onSignOut: () => void;
}

export function SettingsView({
  uiLang,
  settings,
  userEmail,
  soundEnabled,
  onToggleSound,
  onSaveSettings,
  onExportCsv,
  onExportBackup,
  onSignOut,
}: SettingsViewProps) {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percent' | 'fixed'>('percent');
  const [newPromoValue, setNewPromoValue] = useState('10');

  const region = getRegionProfile(form.currency);
  const logoPreview = getSafeHttpsUrl(form.shopLogoUrl);
  const promoList = form.promoCodes || [];

  const handleAddPromo = () => {
    const clean = newPromoCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const val = Math.max(0, Number(newPromoValue) || 0);
    if (!clean || val <= 0 || promoList.length >= 10) return;
    if (promoList.some((p) => p.code === clean)) return;
    const entry: PromoCode = {
      code: clean,
      type: newPromoType,
      value: newPromoType === 'percent' ? Math.min(100, val) : val,
      active: true,
    };
    setForm({ ...form, promoCodes: [...promoList, entry] });
    setNewPromoCode('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        ...form,
        products: settings.products,
        webhookKey: settings.webhookKey,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t(uiLang, 'Shop Settings & Branding', 'Dukaan ki Settings')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t(
            uiLang,
            'Customize your store identity, logo, global region, WhatsApp language, order numbering, and alerts.',
            'Apni dukaan ka naam, country code, currency, delivery fee aur backup set karain.'
          )}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        {/* Store Identity & Branding */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Store Branding (Order Form, Tracking &amp; Packing Slips)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Shop / Brand Name', 'Dukaan / Brand ka Naam')}
              </span>
              <input
                type="text"
                required
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Shop WhatsApp Number', 'Dukaan ka WhatsApp Number')}
              </span>
              <input
                type="tel"
                value={form.shopPhone}
                onChange={(e) => setForm({ ...form, shopPhone: e.target.value })}
                placeholder={region.phonePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="sm:col-span-2 space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Store Logo URL (Optional, https://)
              </span>
              <div className="flex items-center gap-3">
                {logoPreview && (
                  <img
                    src={logoPreview}
                    alt="Store logo preview"
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                  />
                )}
                <input
                  type="url"
                  value={form.shopLogoUrl || ''}
                  onChange={(e) => setForm({ ...form, shopLogoUrl: e.target.value })}
                  placeholder="https://example.com/your-logo.png"
                  className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Store Tagline (Optional)
              </span>
              <input
                type="text"
                maxLength={160}
                value={form.shopTagline || ''}
                onChange={(e) => setForm({ ...form, shopTagline: e.target.value })}
                placeholder="e.g. Premium fashion delivered worldwide"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Estimated Delivery Time
              </span>
              <input
                type="text"
                maxLength={80}
                value={form.deliveryEstimate || ''}
                onChange={(e) => setForm({ ...form, deliveryEstimate: e.target.value })}
                placeholder={region.defaultDeliveryEstimate}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        </div>

        {/* Regional & Order Settings */}
        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Region, Currency &amp; Messaging
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Default Country Code', 'Country Code')}
              </span>
              <select
                value={form.countryCode}
                onChange={(e) => setForm({ ...form, countryCode: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Currency (Sets Order Form Region)
              </span>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {CURRENCIES[code].label} — {getRegionProfile(code).regionName}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Default Delivery Fee', 'Default Delivery Charges')}
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={form.defaultDeliveryFee}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultDeliveryFee: Math.max(0, parseFloat(e.target.value) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Default Message Language', 'Default Message Zabaan')}
              </span>
              <select
                value={form.defaultMsgLang}
                onChange={(e) => setForm({ ...form, defaultMsgLang: e.target.value as MsgLang })}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {ALL_MSG_LANGS.map((lang) => (
                  <option key={lang} value={lang}>
                    {getMsgLangLabel(lang)}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Order Number Prefix', 'Order # Prefix')}
              </span>
              <input
                type="text"
                value={form.orderPrefix}
                onChange={(e) => setForm({ ...form, orderPrefix: e.target.value })}
                placeholder="ORD-"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Next Order Number', 'Agla Order Number')}
              </span>
              <input
                type="number"
                min="1"
                value={form.nextOrderSeq}
                onChange={(e) =>
                  setForm({ ...form, nextOrderSeq: Math.max(1, parseInt(e.target.value, 10) || 1) })
                }
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        </div>

        {/* Free Delivery, Promo Codes & Advance Payment */}
        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Free Delivery, Promo Codes &amp; Payment Details
          </h2>

          <label className="block space-y-1.5 sm:max-w-xs">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Free Delivery Above ({form.currency}) — 0 = Off
            </span>
            <input
              type="number"
              min="0"
              step="any"
              value={form.freeDeliveryThreshold ?? 0}
              onChange={(e) =>
                setForm({
                  ...form,
                  freeDeliveryThreshold: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Promo Codes (Up to 10, active on Order Form)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                maxLength={24}
                value={newPromoCode}
                onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                placeholder="EID10"
                className="w-32 px-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <select
                value={newPromoType}
                onChange={(e) => setNewPromoType(e.target.value as 'percent' | 'fixed')}
                className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="percent">% Off</option>
                <option value="fixed">Flat {form.currency}</option>
              </select>
              <input
                type="number"
                min="1"
                step="any"
                value={newPromoValue}
                onChange={(e) => setNewPromoValue(e.target.value)}
                className="w-24 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddPromo}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Code</span>
              </button>
            </div>
            {promoList.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {promoList.map((p) => (
                  <div
                    key={p.code}
                    className={`inline-flex items-center gap-2 px-2.5 py-1 text-xs rounded-lg border ${
                      p.active
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          promoCodes: promoList.map((x) =>
                            x.code === p.code ? { ...x, active: !x.active } : x
                          ),
                        })
                      }
                      className="font-mono font-semibold"
                    >
                      {p.code}
                    </button>
                    <span className="font-mono">
                      {p.type === 'percent' ? `${p.value}%` : `${form.currency} ${p.value}`}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove promo ${p.code}`}
                      onClick={() =>
                        setForm({
                          ...form,
                          promoCodes: promoList.filter((x) => x.code !== p.code),
                        })
                      }
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Advance Payment Details (Shown for Bank Transfer / Wallet on Order Form)
            </span>
            <textarea
              rows={3}
              maxLength={500}
              value={form.advancePaymentInstructions || ''}
              onChange={(e) => setForm({ ...form, advancePaymentInstructions: e.target.value })}
              placeholder="e.g. Bank Name / IBAN, UPI ID, PayPal, or Mobile Wallet details&#10;Please send a payment screenshot on WhatsApp after transfer."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
            />
          </label>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? t(uiLang, 'Saving...', 'Save ho raha...')
                : t(uiLang, 'Save Settings', 'Settings Save Karain')}
            </span>
          </button>
        </div>
      </form>

      {/* Alerts, Export & Account */}
      <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              New Order Sound Alert
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Play a gentle chime whenever a new website or order-form order arrives live.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={playNewOrderSound}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Test</span>
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                soundEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {soundEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t(uiLang, 'Export & Backup', 'Data Export & Backup')}
          </h2>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Download className="w-4 h-4" />
              <span>{t(uiLang, 'Export Orders CSV / Excel', 'Orders CSV Download')}</span>
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Download className="w-4 h-4" />
              <span>{t(uiLang, 'Download Full JSON Backup', 'Full Backup (JSON)')}</span>
            </button>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(uiLang, 'Signed in account', 'Login Account')}
            </p>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {userEmail || '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 self-start sm:self-auto"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(uiLang, 'Sign out', 'Sign Out')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
