import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, Loader2, RotateCcw, Send, X } from 'lucide-react';
import {
  ALL_MSG_LANGS,
  ORDER_STATUS_META,
  type MsgLang,
  type Order,
  type OrderStatus,
  type ShopSettings,
  type TemplateKey,
  type TemplateStore,
  type UiLang,
} from '../types';
import {
  TEMPLATE_META,
  buildWhatsAppUrl,
  cleanWhatsAppPhone,
  getMsgLangLabel,
  isRtlMsgLang,
  renderTemplate,
} from '../lib/templates';
import { auth } from '../lib/firebase';
import { buildTrackingUrl, ensureOrderConfirmation, saveWaMessageLink } from '../lib/firestoreStore';
import { t } from '../lib/i18n';

interface WhatsAppDrawerProps {
  uiLang: UiLang;
  uid: string;
  order: Order;
  initialTemplate: TemplateKey;
  templates: TemplateStore;
  settings: ShopSettings;
  onClose: () => void;
  onStatusChange: (orderId: string, status: OrderStatus) => void;
  onMarkMessaged: (orderId: string) => void;
  onConfirmTokenReady: (orderId: string, token: string) => void;
  notify: (msg: string) => void;
}

export function WhatsAppDrawer({
  uiLang,
  uid,
  order,
  initialTemplate,
  templates,
  settings,
  onClose,
  onStatusChange,
  onMarkMessaged,
  onConfirmTokenReady,
  notify,
}: WhatsAppDrawerProps) {
  const [templateKey, setTemplateKey] = useState<TemplateKey>(initialTemplate);
  const [msgLang, setMsgLang] = useState<MsgLang>(settings.defaultMsgLang || 'english');
  const [messageText, setMessageText] = useState('');
  const [copied, setCopied] = useState(false);
  const [includeConfirmLink, setIncludeConfirmLink] = useState(false);
  const [confirmUrl, setConfirmUrl] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [copyingTrack, setCopyingTrack] = useState(false);
  const [waApiConfigured, setWaApiConfigured] = useState(false);
  const [sendingApi, setSendingApi] = useState(false);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/whatsapp-status')
      .then((res) => (res.ok ? res.json() : { configured: false }))
      .then((json: { configured?: boolean }) => {
        if (cancelled) return;
        const ready = Boolean(json.configured);
        setWaApiConfigured(ready);
        if (ready) {
          setIncludeConfirmLink(false);
        }
      })
      .catch(() => {
        if (!cancelled) setWaApiConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (waApiConfigured) {
      setIncludeConfirmLink(false);
    }
  }, [waApiConfigured]);

  useEffect(() => {
    if (!includeConfirmLink) return;
    let cancelled = false;
    setLinkLoading(true);
    setLinkError(false);
    ensureOrderConfirmation(uid, order, settings)
      .then(({ token, url, created }) => {
        if (cancelled) return;
        setConfirmUrl(url);
        if (created) {
          onConfirmTokenReady(order.id, token);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLinkError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLinkLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [includeConfirmLink, uid, order.id, order.confirmToken, settings.shopName]);

  const handleSendViaCloudApi = async () => {
    if (!cleanedPhone) {
      setApiError('Please add a customer phone number on this order first.');
      return;
    }
    setSendingApi(true);
    setApiError('');
    try {
      const { token, created } = await ensureOrderConfirmation(uid, order, settings);
      if (created) {
        onConfirmTokenReady(order.id, token);
      }
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setApiError('Please sign in again to send messages.');
        return;
      }

      const rawBase = templates[templateKey]?.[msgLang] || '';
      const cleanBody = renderTemplate(rawBase, order, settings, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, 980);

      const res = await fetch('/api/whatsapp-send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          to: cleanedPhone,
          confirmToken: token,
          orderNumber: order.orderNumber,
          shopName: settings.shopName,
          bodyText: `${cleanBody}\n\nTap a button below (or reply YES) to confirm.`,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; messageId?: string; error?: string };
      if (!res.ok || !json.ok) {
        setApiError(json.error || 'Could not send via WhatsApp Cloud API.');
        return;
      }
      if (json.messageId) {
        void saveWaMessageLink(uid, json.messageId, token);
      }
      onMarkMessaged(order.id);
      if (order.status === 'pending' && selectedMeta?.suggestedStatus === 'sent') {
        onStatusChange(order.id, 'sent');
      }
      notify('Sent with Confirm / Cancel buttons right inside WhatsApp.');
    } catch {
      setApiError('Could not connect to the WhatsApp send service.');
    } finally {
      setSendingApi(false);
    }
  };

  const generatedMessage = useMemo(() => {
    const raw = templates[templateKey]?.[msgLang] || templates[templateKey]?.english || '';
    const activeLink = includeConfirmLink ? confirmUrl : '';
    const trackLink = order.confirmToken ? buildTrackingUrl(order.confirmToken) : '';
    let rendered = renderTemplate(raw, order, settings, activeLink, trackLink);
    if (includeConfirmLink && activeLink && !raw.includes('{{confirm_link}}')) {
      const prompt =
        msgLang === 'roman'
          ? 'Ya 1 click mein auto-confirm karein:'
          : msgLang === 'urdu'
          ? 'یا صرف ایک کلک میں آرڈر کنفرم کریں:'
          : msgLang === 'arabic'
          ? 'أو أكد طلبك بنقرة واحدة:'
          : msgLang === 'hindi'
          ? 'या 1 क्लिक में ऑर्डर कन्फर्म करें:'
          : msgLang === 'spanish'
          ? 'O confirma tu pedido en 1 toque:'
          : 'Or confirm your order in 1 tap:';
      rendered = `${rendered.trim()}\n\n${prompt}\n${activeLink}`;
    }
    return rendered;
  }, [templateKey, msgLang, templates, order, settings, includeConfirmLink, confirmUrl]);

  const handleCopyTrackingLink = async () => {
    setCopyingTrack(true);
    try {
      const { token, trackUrl, created } = await ensureOrderConfirmation(uid, order, settings);
      if (created) onConfirmTokenReady(order.id, token);
      await navigator.clipboard.writeText(trackUrl);
      notify('Order tracking link copied.');
    } catch {
      notify('Could not copy tracking link.');
    } finally {
      setCopyingTrack(false);
    }
  };

  useEffect(() => {
    setMessageText(generatedMessage);
  }, [generatedMessage]);

  const cleanedPhone = cleanWhatsAppPhone(order.phone, settings.countryCode);
  const waUrl = buildWhatsAppUrl(order.phone, messageText, settings.countryCode);
  const selectedMeta = TEMPLATE_META.find((m) => m.key === templateKey);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      notify(t(uiLang, 'Message copied to clipboard.', 'Message copy ho gaya.'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify(t(uiLang, 'Could not copy automatically.', 'Copy nahi ho saka.'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#111820] border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t(uiLang, 'Send WhatsApp Update', 'WhatsApp Message Bhein')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono truncate">
              #{order.orderNumber} · {order.customerName} · +{cleanedPhone || 'no number'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Message Template', 'Template Chunein')}
              </span>
              <select
                value={templateKey}
                onChange={(e) => setTemplateKey(e.target.value as TemplateKey)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {TEMPLATE_META.map((item) => (
                  <option key={item.key} value={item.key}>
                    {t(uiLang, item.en, item.ur)}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Message Language', 'Message ki Zabaan')}
              </span>
              <select
                value={msgLang}
                onChange={(e) => setMsgLang(e.target.value as MsgLang)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {ALL_MSG_LANGS.map((l) => (
                  <option key={l} value={l}>
                    {getMsgLangLabel(l)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            disabled={copyingTrack}
            onClick={() => void handleCopyTrackingLink()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
          >
            {copyingTrack ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            <span>{copyingTrack ? 'Preparing Tracking Link...' : 'Copy Live Order Tracking Link'}</span>
          </button>

          {/* Official WhatsApp Button Mode vs Fallback Link */}
          {waApiConfigured ? (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
              <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                Direct WhatsApp Buttons Enabled
              </div>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-snug">
                Tap &ldquo;Send Buttons in WhatsApp&rdquo; below. Your customer gets native Confirm Order &amp; Cancel Order buttons right inside WhatsApp (no browser needed).
              </p>
              {apiError && (
                <p className="text-xs text-red-700 dark:text-red-400">{apiError}</p>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeConfirmLink}
                  onChange={(e) => setIncludeConfirmLink(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Include 1-tap auto-confirm link
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                    {linkLoading
                      ? 'Preparing confirmation link...'
                      : linkError
                      ? 'Could not generate link right now. Uncheck and retry.'
                      : 'Optional — leave unchecked for a clean plain WhatsApp "Reply YES" message.'}
                  </p>
                </div>
              </label>
            </div>
          )}

          {/* Editable message box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(uiLang, 'Message Preview (Editable)', 'Message Preview (Edit kar sakte hain)')}
              </span>
              <button
                type="button"
                onClick={() => setMessageText(generatedMessage)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t(uiLang, 'Reset', 'Reset')}</span>
              </button>
            </div>

            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              dir={isRtlMsgLang(msgLang) ? 'rtl' : 'ltr'}
              rows={12}
              className={`w-full p-4 text-sm bg-[#ECFDF5] dark:bg-[#0D1E18] border border-emerald-200 dark:border-emerald-900/60 rounded-xl text-slate-900 dark:text-slate-100 resize-y focus:border-emerald-600 ${
                isRtlMsgLang(msgLang) ? 'text-right text-base leading-relaxed' : 'leading-relaxed'
              }`}
            />

            {!cleanedPhone && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {t(
                  uiLang,
                  'No phone number saved on this order. WhatsApp will ask you to choose a contact.',
                  'Is order par phone number nahi hai. WhatsApp contact choose karne ko kahega.'
                )}
              </p>
            )}
          </div>

          {/* Quick Status Update */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(uiLang, 'Update Order Status', 'Order Status Update Karain')}
              <span className="ml-2 text-slate-400">
                ({t(uiLang, 'Current:', 'Mojooda:')}{' '}
                {t(uiLang, ORDER_STATUS_META[order.status].en, ORDER_STATUS_META[order.status].ur)})
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {(['sent', 'confirmed', 'packed', 'dispatched', 'delivered', 'cancelled'] as OrderStatus[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      onStatusChange(order.id, st);
                      notify(
                        `${t(uiLang, 'Marked as', 'Status hua')}: ${t(
                          uiLang,
                          ORDER_STATUS_META[st].en,
                          ORDER_STATUS_META[st].ur
                        )}`
                      );
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      order.status === st
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    {t(uiLang, ORDER_STATUS_META[st].en, ORDER_STATUS_META[st].ur)}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          {waApiConfigured && (
            <button
              type="button"
              disabled={sendingApi}
              onClick={() => void handleSendViaCloudApi()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors disabled:opacity-60"
            >
              {sendingApi ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {sendingApi ? 'Sending Buttons...' : 'Send Buttons in WhatsApp'}
              </span>
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
              <span>{copied ? t(uiLang, 'Copied', 'Copy hua') : t(uiLang, 'Copy', 'Copy')}</span>
            </button>

            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (includeConfirmLink && linkLoading && !confirmUrl) {
                  e.preventDefault();
                  notify('Preparing 1-tap confirm link, please wait a second.');
                  return;
                }
                onMarkMessaged(order.id);
                if (order.status === 'pending' && selectedMeta?.suggestedStatus === 'sent') {
                  onStatusChange(order.id, 'sent');
                }
                notify(t(uiLang, 'Opened in WhatsApp.', 'WhatsApp mein khol diya gaya.'));
              }}
              className={`flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors text-center ${
                waApiConfigured
                  ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  : 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
              }`}
            >
              <span className="truncate">
                {includeConfirmLink && linkLoading && !confirmUrl
                  ? 'Preparing Link...'
                  : waApiConfigured
                  ? 'Open Normal WhatsApp'
                  : t(uiLang, 'Send on WhatsApp', 'WhatsApp par Bhein')}
              </span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
