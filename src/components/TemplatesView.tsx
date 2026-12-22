import { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  ALL_MSG_LANGS,
  type MsgLang,
  type Order,
  type ShopSettings,
  type TemplateKey,
  type TemplateStore,
  type UiLang,
} from '../types';
import {
  DEFAULT_TEMPLATES,
  TEMPLATE_META,
  TEMPLATE_VARIABLES,
  getMsgLangLabel,
  isRtlMsgLang,
  renderTemplate,
} from '../lib/templates';
import { t } from '../lib/i18n';

interface TemplatesViewProps {
  uiLang: UiLang;
  templates: TemplateStore;
  settings: ShopSettings;
  onSaveTemplate: (key: TemplateKey, values: Record<MsgLang, string>) => Promise<void> | void;
}

const PREVIEW_ORDER: Order = {
  id: 'preview',
  orderNumber: 'ORD-1042',
  customerName: 'Jordan Smith',
  phone: '+1 555 234 5678',
  city: 'Dubai',
  address: 'Apartment 402, Downtown Boulevard',
  items: [{ id: '1', name: 'Classic Cotton Hoodie (M)', qty: 2, price: 45 }],
  deliveryFee: 5,
  discount: 0,
  paymentMethod: 'COD',
  paymentStatus: 'Unpaid',
  status: 'pending',
  courier: 'DHL',
  trackingNumber: '1234567890',
  notes: '',
  date: '2026-12-22',
  createdAt: 0,
};

export function TemplatesView({
  uiLang,
  templates,
  settings,
  onSaveTemplate,
}: TemplatesViewProps) {
  const [selectedKey, setSelectedKey] = useState<TemplateKey>('confirmation');
  const [msgLang, setMsgLang] = useState<MsgLang>(settings.defaultMsgLang || 'english');
  const [draft, setDraft] = useState<string>(
    templates.confirmation[settings.defaultMsgLang || 'english'] || templates.confirmation.english
  );
  const [saving, setSaving] = useState(false);

  const selectTemplate = (key: TemplateKey, langVal: MsgLang) => {
    setSelectedKey(key);
    setMsgLang(langVal);
    setDraft(templates[key][langVal] || DEFAULT_TEMPLATES[key][langVal]);
  };

  const insertVar = (token: string) => {
    setDraft(
      (prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') || !prev ? '' : ' '}${token}`
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveTemplate(selectedKey, {
        ...templates[selectedKey],
        [msgLang]: draft,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft(DEFAULT_TEMPLATES[selectedKey][msgLang]);
  };

  const meta = TEMPLATE_META.find((m) => m.key === selectedKey)!;
  const previewText = renderTemplate(
    draft,
    PREVIEW_ORDER,
    settings,
    'https://whatsapp-order-confirmation.vercel.app/?confirm=sample',
    'https://whatsapp-order-confirmation.vercel.app/?track=sample'
  );
  const rtl = isRtlMsgLang(msgLang);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t(uiLang, 'WhatsApp Message Templates', 'WhatsApp Templates')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize messages in English, Arabic, Hindi, Spanish, Roman Urdu, and Urdu for customers worldwide.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {TEMPLATE_META.map((item) => (
            <button
              key={item.key}
              onClick={() => selectTemplate(item.key, msgLang)}
              className={`w-full text-left px-4 py-3.5 transition-colors ${
                selectedKey === item.key
                  ? 'bg-emerald-50 dark:bg-emerald-950/40'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <p
                className={`text-sm font-semibold ${
                  selectedKey === item.key
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {t(uiLang, item.en, item.ur)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {t(uiLang, item.descEn, item.descUr)}
              </p>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(uiLang, meta.en, meta.ur)}
              </h2>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {ALL_MSG_LANGS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => selectTemplate(selectedKey, l)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      msgLang === l
                        ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {getMsgLangLabel(l)}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(uiLang, 'Click a variable to insert:', 'Variable jorne ke liye click karain:')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => insertVar(v)}
                    className="px-2 py-1 text-xs font-mono bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 rounded transition-colors"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              dir={rtl ? 'rtl' : 'ltr'}
              rows={9}
              className={`w-full p-4 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 resize-y focus:border-emerald-600 ${
                rtl ? 'text-right text-base leading-relaxed' : 'leading-relaxed'
              }`}
            />

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t(uiLang, 'Reset default', 'Default wapas laein')}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? t(uiLang, 'Saving...', 'Save ho raha...')
                    : t(uiLang, 'Save Template', 'Template Save Karain')}
                </span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Live Preview (Sample Order #ORD-1042)
            </h3>
            <div
              dir={rtl ? 'rtl' : 'ltr'}
              className={`p-4 rounded-xl bg-[#ECFDF5] dark:bg-[#0D1E18] border border-emerald-200 dark:border-emerald-900/60 whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-100 ${
                rtl ? 'text-right text-base leading-relaxed' : 'leading-relaxed'
              }`}
            >
              {previewText}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
