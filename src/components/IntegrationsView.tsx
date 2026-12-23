import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  ShoppingBag,
} from 'lucide-react';
import type { ShopSettings, StoreHookDoc } from '../types';
import {
  ensureStoreHook,
  getAppBaseUrl,
  regenerateStoreHook,
  setStoreHookEnabled,
} from '../lib/firestoreStore';

interface IntegrationsViewProps {
  uid: string;
  settings: ShopSettings;
  onWebhookKeyChange: (newKey: string) => void;
  notify: (msg: string) => void;
}

type GuideTab = 'custom' | 'shopify' | 'woocommerce';

export function IntegrationsView({
  uid,
  settings,
  onWebhookKeyChange,
  notify,
}: IntegrationsViewProps) {
  const [hook, setHook] = useState<StoreHookDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyToggle, setBusyToggle] = useState(false);
  const [busyRegen, setBusyRegen] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab>('shopify');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [waConnected, setWaConnected] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureStoreHook(uid, settings)
      .then((res) => {
        if (cancelled) return;
        setHook(res);
        if (res.hookKey !== settings.webhookKey) {
          onWebhookKeyChange(res.hookKey);
        }
      })
      .catch(() => {
        if (!cancelled) notify('Could not initialize store connection.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    uid,
    settings.shopName,
    settings.currency,
    settings.defaultDeliveryFee,
    settings.shopPhone,
    settings.countryCode,
  ]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/whatsapp-status')
      .then((res) => (res.ok ? res.json() : { configured: false }))
      .then((json: { configured?: boolean }) => {
        if (!cancelled) setWaConnected(Boolean(json.configured));
      })
      .catch(() => {
        if (!cancelled) setWaConnected(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const baseUrl = getAppBaseUrl();
  const orderFormUrl = hook ? `${baseUrl}/?order=${hook.hookKey}` : '';
  const websiteWebhookUrl = hook ? `${baseUrl}/api/website-order?key=${hook.hookKey}` : '';
  const whatsappWebhookUrl = `${baseUrl}/api/whatsapp-webhook`;

  const copyText = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      notify(`${label} copied.`);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      notify('Could not copy automatically.');
    }
  };

  const handleToggle = async () => {
    if (!hook || busyToggle) return;
    setBusyToggle(true);
    const next = !hook.enabled;
    try {
      await setStoreHookEnabled(hook.hookKey, next);
      setHook({ ...hook, enabled: next });
      notify(next ? 'Incoming orders enabled.' : 'Incoming orders paused.');
    } catch {
      notify('Could not update status.');
    } finally {
      setBusyToggle(false);
    }
  };

  const handleRegenerate = async () => {
    if (!hook || busyRegen) return;
    setBusyRegen(true);
    try {
      const nextHook = await regenerateStoreHook(uid, settings, hook.hookKey);
      setHook(nextHook);
      onWebhookKeyChange(nextHook.hookKey);
      notify('New connection link generated. Old links have been deactivated.');
    } catch {
      notify('Could not regenerate key.');
    } finally {
      setBusyRegen(false);
    }
  };

  const handleSendTestOrder = async () => {
    if (!hook || sendingTest) return;
    setSendingTest(true);
    try {
      const res = await fetch(`/api/website-order?key=${encodeURIComponent(hook.hookKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'test',
          orderNumber: `WEB-${Math.floor(1000 + Math.random() * 9000)}`,
          customerName: 'Maya Patel (Test)',
          phone: '+1 555 234 5678',
          city: 'Dubai',
          address: 'Building 4, Marina Walk',
          items: [{ name: 'Demo Product (M)', qty: 1, price: 49 }],
          paymentMethod: 'COD',
          notes: 'Test website order',
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        notify(json.error || 'Test order failed. Make sure connection is active.');
        return;
      }
      notify('Test order sent! Check your Orders tab — it arrives automatically.');
    } catch {
      notify('Could not reach live webhook endpoint.');
    } finally {
      setSendingTest(false);
    }
  };

  const customSnippet = `fetch("${websiteWebhookUrl}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    orderNumber: "1001",
    customerName: "Jordan Smith",
    phone: "+15552345678",
    city: "London",
    address: "221 Baker Street, Flat 2",
    paymentMethod: "COD",
    items: [{ name: "Classic Hoodie (M)", qty: 1, price: 49 }]
  })
});`;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Connect Website &amp; WhatsApp
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Receive orders directly into your Orders list from your website, Instagram/WhatsApp order form, or WhatsApp Cloud API.
        </p>
      </div>

      {/* 1. Free Order Form Link (Zero Code) */}
      <section className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Customer Order Form Link
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Put this free link in your Instagram bio, Facebook page, or WhatsApp status. Every order lands straight in your dashboard.
              </p>
            </div>
          </div>

          {hook && (
            <button
              type="button"
              disabled={busyToggle}
              onClick={() => void handleToggle()}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors shrink-0 ${
                hook.enabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {hook.enabled ? 'Accepting Orders' : 'Paused'}
            </button>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Preparing your unique store links...</span>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={orderFormUrl}
              aria-label="Public Order Form Link"
              className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
            />
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void copyText('form', orderFormUrl, 'Order form link')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
              >
                {copiedId === 'form' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'form' ? 'Copied' : 'Copy Link'}</span>
              </button>
              <a
                href={orderFormUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span>Open</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </section>

      {/* 2. Website Webhook Integration (Shopify / WooCommerce / Custom) */}
      <section className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Connect Your Website (Live Webhook)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Works with Shopify, WooCommerce, WordPress, or any custom website. Paste this secret URL into your store&rsquo;s Order Created webhook.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || busyRegen}
            onClick={() => void handleRegenerate()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyRegen ? 'animate-spin' : ''}`} />
            <span>Reset Key</span>
          </button>
        </div>

        {!loading && hook && (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={websiteWebhookUrl}
                aria-label="Website Webhook URL"
                className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
              />
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyText('hook', websiteWebhookUrl, 'Webhook URL')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copiedId === 'hook' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'hook' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  disabled={sendingTest || !hook.enabled}
                  onClick={() => void handleSendTestOrder()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 disabled:opacity-50"
                >
                  {sendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Test Order</span>
                </button>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit">
                {(
                  [
                    ['shopify', 'Shopify'],
                    ['woocommerce', 'WooCommerce'],
                    ['custom', 'Custom Site'],
                  ] as [GuideTab, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGuideTab(id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      guideTab === id
                        ? 'bg-white dark:bg-[#111820] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {guideTab === 'shopify' ? (
                <ol className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>Open Shopify Admin &rarr; <span className="font-medium text-slate-800 dark:text-slate-200">Settings &rarr; Notifications &rarr; Webhooks</span>.</li>
                  <li>Click <span className="font-medium text-slate-800 dark:text-slate-200">Create webhook</span>, select Event: <span className="font-medium">Order creation</span>, Format: <span className="font-medium">JSON</span>.</li>
                  <li>Paste the Webhook URL above and click <span className="font-medium">Save</span>.</li>
                </ol>
              ) : guideTab === 'woocommerce' ? (
                <ol className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>In WordPress, go to <span className="font-medium text-slate-800 dark:text-slate-200">WooCommerce &rarr; Settings &rarr; Advanced &rarr; Webhooks</span>.</li>
                  <li>Click <span className="font-medium text-slate-800 dark:text-slate-200">Add webhook</span>, set Status: <span className="font-medium">Active</span> and Topic: <span className="font-medium">Order created</span>.</li>
                  <li>Paste the Webhook URL above into <span className="font-medium">Delivery URL</span> and save.</li>
                </ol>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Send a JSON POST request from your website checkout:
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText('code', customSnippet, 'Code snippet')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      {copiedId === 'code' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'code' ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                    {customSnippet}
                  </pre>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* 3. WhatsApp Cloud API Status */}
      <section className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                WhatsApp Auto-Confirmation (Optional)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {waConnected
                  ? 'Official WhatsApp Cloud API is active. As soon as a customer places an order, an automatic confirmation message is sent from your store to their WhatsApp (even when this app is closed).'
                  : 'For automatic Seller-to-Customer confirmation messages right after an order is placed (even when your app is closed), add your Meta WhatsApp Cloud API keys in Vercel (plus WHATSAPP_CONFIRM_TEMPLATE_NAME for first-time customers). Without it, orders arrive live here and you can send via WhatsApp in one tap.'}
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-md shrink-0 ${
              waConnected
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {waConnected === null ? 'Checking...' : waConnected ? 'Connected' : 'Standard Mode'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <Link2 className="w-3.5 h-3.5" />
            <span>Meta Callback URL:</span>
          </div>
          <input
            type="text"
            readOnly
            value={whatsappWebhookUrl}
            aria-label="WhatsApp Webhook Callback URL"
            className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-300"
          />
          <button
            type="button"
            onClick={() => void copyText('wa', whatsappWebhookUrl, 'WhatsApp callback URL')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            {copiedId === 'wa' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedId === 'wa' ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
