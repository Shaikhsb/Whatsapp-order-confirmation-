import { useState } from 'react';
import { Download, LogOut, Save } from 'lucide-react';
import {
  COUNTRY_CODES,
  CURRENCIES,
  type CurrencyCode,
  type MsgLang,
  type ShopSettings,
  type UiLang,
} from '../types';
import { t } from '../lib/i18n';

interface SettingsViewProps {
  uiLang: UiLang;
  settings: ShopSettings;
  userEmail?: string | null;
  onSaveSettings: (s: ShopSettings) => Promise<void> | void;
  onExportCsv: () => void;
  onExportBackup: () => void;
  onSignOut: () => void;
}

export function SettingsView({
  uiLang,
  settings,
  userEmail,
  onSaveSettings,
  onExportCsv,
  onExportBackup,
  onSignOut,
}: SettingsViewProps) {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t(uiLang, 'Shop Settings', 'Dukaan ki Settings')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t(
            uiLang,
            'Configure your shop name, default WhatsApp country code, currency, delivery fee, and backups.',
            'Apni dukaan ka naam, country code, currency, delivery fee aur backup set karain.'
          )}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
      >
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
              placeholder="0300-0000000"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>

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
              {t(uiLang, 'Currency', 'Currency')}
            </span>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCIES[code].label}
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
              value={form.defaultDeliveryFee}
              onChange={(e) =>
                setForm({ ...form, defaultDeliveryFee: Math.max(0, parseFloat(e.target.value) || 0) })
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
              <option value="english">English</option>
              <option value="roman">Roman Urdu</option>
              <option value="urdu">Urdu</option>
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

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t(uiLang, 'Saving...', 'Save ho raha...') : t(uiLang, 'Save Settings', 'Settings Save Karain')}</span>
          </button>
        </div>
      </form>

      {/* Export & Account */}
      <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="space-y-3">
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
              <span>{t(uiLang, 'Export Orders CSV', 'Orders CSV Download')}</span>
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
