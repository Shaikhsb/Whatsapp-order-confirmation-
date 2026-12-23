import { useMemo, useState } from 'react';
import { ArrowRight, Sparkles, Trash2 } from 'lucide-react';
import { parseRawOrderText, type ParsedOrderDraft } from '../lib/parser';
import type { UiLang } from '../types';
import { t } from '../lib/i18n';

interface PasteParserProps {
  uiLang: UiLang;
  onUseDraft: (draft: ParsedOrderDraft) => void;
}

const SAMPLE_MESSAGE = `Name: Jordan Smith
Phone: +1 555 234 5678
City: New York
Address: 245 Mercer St, Apt 4B, NY 10012
Item: 2 Classic Cotton Tee (Large)
Total: 78`;

export function PasteParser({ uiLang, onUseDraft }: PasteParserProps) {
  const [raw, setRaw] = useState('');

  const parsed = useMemo(() => (raw.trim() ? parseRawOrderText(raw) : null), [raw]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t(uiLang, 'Paste Order Message', 'Message Paste kar ke Order Banain')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          {t(
            uiLang,
            'Copy any raw order DM from WhatsApp, Instagram, or Facebook and paste it below. We extract the name, phone, city, address, items, and price automatically.',
            'Customer ka WhatsApp, Instagram ya Facebook message yahan paste karain. Naam, number, shehr, pata aur item khud nikal aayenge.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t(uiLang, 'Raw Customer Message', 'Customer ka Message')}
            </h2>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setRaw(SAMPLE_MESSAGE)}
                className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                {t(uiLang, 'Try example', 'Sample daalein')}
              </button>
              {raw && (
                <button
                  type="button"
                  onClick={() => setRaw('')}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{t(uiLang, 'Clear', 'Saaf')}</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={11}
            placeholder={t(
              uiLang,
              'Paste message here...\n\nExample:\nName: Jordan Smith\nPhone: +1 555 234 5678\nCity: New York\nAddress: 245 Mercer St, Apt 4B\nItem: 2 Cotton T-Shirt\nTotal: 78',
              'Customer ka message yahan paste karain...\n\nMisal:\nName: Jordan Smith\nPhone: +1 555 234 5678\nCity: New York\nAddress: 245 Mercer St, Apt 4B\nItem: 2 Cotton T-Shirt\nTotal: 78'
            )}
            className="flex-1 w-full p-4 text-sm font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-y focus:border-emerald-600"
          />
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t(uiLang, 'Extracted Order Fields', 'Nikaali Gayi Tafseel')}
            </h2>

            {!parsed ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
                <Sparkles className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                <p>
                  {t(
                    uiLang,
                    'Paste a message on the left to preview extracted details.',
                    'Baayein taraf message paste karain taake tafseel yahan dikhe.'
                  )}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'Name', 'Naam')}</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                    {parsed.customerName || '—'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'Phone', 'Number')}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 text-right">
                    {parsed.phone || '—'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'City', 'Shehr')}</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                    {parsed.city || '—'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'Address', 'Pata')}</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right max-w-[260px]">
                    {parsed.address || '—'}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'Item', 'Item')}</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                    {parsed.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'Unit Price', 'Qeemat')}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 text-right">
                    {parsed.items[0]?.price || 0}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">{t(uiLang, 'Payment', 'Payment')}</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                    {parsed.paymentMethod}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!parsed}
            onClick={() => parsed && onUseDraft(parsed)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>{t(uiLang, 'Open in New Order Form', 'Order Form Mein Kholain')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
