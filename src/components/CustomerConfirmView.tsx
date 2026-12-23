import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Package,
  PackageCheck,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import type { OrderConfirmationDoc, OrderStatus } from '../types';
import {
  submitCustomerConfirmation,
  submitCustomerReview,
  subscribeCustomerConfirmation,
} from '../lib/firestoreStore';
import { buildCourierTrackingUrl, getSafeHttpsUrl } from '../lib/regions';

interface CustomerConfirmViewProps {
  token: string;
  mode?: 'confirm' | 'track';
}

const PROGRESS_STEPS: { key: OrderStatus; label: string; icon: typeof Package }[] = [
  { key: 'pending', label: 'Received', icon: Package },
  { key: 'confirmed', label: 'Confirmed', icon: CheckCircle2 },
  { key: 'packed', label: 'Packed', icon: PackageCheck },
  { key: 'dispatched', label: 'Dispatched', icon: Truck },
  { key: 'delivered', label: 'Delivered', icon: CheckCircle2 },
];

function getStepIndex(status: OrderStatus): number {
  if (status === 'pending' || status === 'sent') return 0;
  if (status === 'confirmed') return 1;
  if (status === 'packed') return 2;
  if (status === 'dispatched') return 3;
  if (status === 'delivered') return 4;
  return -1;
}

function formatStepTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function CustomerConfirmView({ token, mode = 'confirm' }: CustomerConfirmViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<OrderConfirmationDoc | null>(null);
  const [submitting, setSubmitting] = useState<'confirmed' | 'cancelled' | null>(null);

  const [ratingDraft, setRatingDraft] = useState(0);
  const [reviewDraft, setReviewDraft] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [copiedField, setCopiedField] = useState<'order' | 'tracking' | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const copyValue = async (text: string, field: 'order' | 'tracking') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors on restricted browsers
    }
  };

  useEffect(() => {
    setLoading(true);
    setError('');
    const unsub = subscribeCustomerConfirmation(
      token,
      (res) => {
        if (!res) {
          setError('This order link is invalid or no longer active.');
          setData(null);
        } else {
          setData(res);
          setError('');
        }
        setLoading(false);
      },
      () => {
        setError('Could not load your order details right now. Please try again.');
        setLoading(false);
      }
    );
    return unsub;
  }, [token]);

  const handleSubmitReview = async () => {
    if (!data || data.rating || ratingDraft < 1 || savingReview) return;
    setSavingReview(true);
    setError('');
    try {
      await submitCustomerReview(token, ratingDraft, reviewDraft);
    } catch {
      setError('Could not submit your rating right now. Please try again.');
    } finally {
      setSavingReview(false);
    }
  };

  const handleRespond = async (decision: 'confirmed' | 'cancelled') => {
    if (!data || data.status !== 'pending' || submitting) return;
    setSubmitting(decision);
    setError('');
    try {
      await submitCustomerConfirmation(token, decision);
      setData((prev) =>
        prev
          ? {
              ...prev,
              status: decision,
              fulfillmentStatus: decision,
            }
          : prev
      );
    } catch {
      setError('Could not save your response. Please check your internet connection and try again.');
    } finally {
      setSubmitting(null);
    }
  };

  const effectiveStatus: OrderStatus =
    data?.status === 'cancelled'
      ? 'cancelled'
      : data?.status === 'confirmed' &&
        (!data?.fulfillmentStatus ||
          data.fulfillmentStatus === 'pending' ||
          data.fulfillmentStatus === 'sent')
      ? 'confirmed'
      : data?.fulfillmentStatus || 'pending';
  const activeStep = getStepIndex(effectiveStatus);
  const logoUrl = getSafeHttpsUrl(data?.shopLogoUrl);
  const courierUrl =
    data?.courier && data?.trackingNumber
      ? buildCourierTrackingUrl(data.courier, data.trackingNumber)
      : '';

  return (
    <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B0F14] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-700 dark:text-emerald-400" />
            <p className="text-sm">Loading order details...</p>
          </div>
        ) : !data ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 mx-auto flex items-center justify-center">
              <XCircle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Link Not Found
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {error || 'This order link is invalid or has been removed.'}
            </p>
          </div>
        ) : (
          <>
            <div className="px-6 pt-6 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={data.shopName}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                    <PackageCheck className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate">
                    {data.shopName}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {mode === 'track' ? `Track Order #${data.orderNumber}` : `Order #${data.orderNumber}`}
                    </h1>
                    <button
                      type="button"
                      onClick={() => void copyValue(data.orderNumber, 'order')}
                      aria-label="Copy order number"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                    >
                      {copiedField === 'order' ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Live Progress Stepper with Connected Track & Timestamps */}
              {effectiveStatus !== 'cancelled' && (
                <div className="space-y-2">
                  <div className="relative">
                    <div
                      aria-hidden="true"
                      className="absolute top-3.5 left-[10%] right-[10%] h-0.5 bg-slate-200 dark:bg-slate-800"
                    >
                      <div
                        className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-500"
                        style={{
                          width: `${Math.max(0, Math.min(100, (Math.max(0, activeStep) / (PROGRESS_STEPS.length - 1)) * 100))}%`,
                        }}
                      />
                    </div>
                    <div className="relative flex items-start justify-between gap-1">
                      {PROGRESS_STEPS.map((step, idx) => {
                        const done = idx <= activeStep;
                        const current = idx === activeStep;
                        const Icon = step.icon;
                        const stepTs =
                          step.key === 'pending'
                            ? data.statusHistory?.pending || data.statusHistory?.sent
                            : data.statusHistory?.[step.key];
                        const timeLabel = done ? formatStepTime(stepTs) : '';
                        return (
                          <div key={step.key} className="flex flex-col items-center gap-1 flex-1 min-w-0">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center border transition-colors ${
                                done
                                  ? 'bg-emerald-700 border-emerald-700 text-white dark:bg-emerald-600 dark:border-emerald-600'
                                  : 'bg-white border-slate-200 text-slate-400 dark:bg-[#111820] dark:border-slate-700'
                              } ${current ? 'ring-2 ring-emerald-200 dark:ring-emerald-900' : ''}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <span
                              className={`text-[10px] font-medium truncate max-w-full ${
                                done
                                  ? 'text-emerald-800 dark:text-emerald-300'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {step.label}
                            </span>
                            {timeLabel && (
                              <span className="text-[9px] font-mono text-slate-400 dark:text-slate-500">
                                {timeLabel}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {effectiveStatus === 'cancelled' || data.status === 'cancelled' ? (
                <div className="p-5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-center space-y-2">
                  <XCircle className="w-10 h-10 text-red-600 dark:text-red-400 mx-auto" />
                  <h2 className="text-lg font-semibold text-red-900 dark:text-red-200">
                    Order Cancelled
                  </h2>
                  <p className="text-sm text-red-800 dark:text-red-300 leading-relaxed">
                    Thank you, {data.customerFirstName}. This order with {data.shopName} has been cancelled.
                  </p>
                </div>
              ) : effectiveStatus === 'delivered' ? (
                <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-center space-y-1.5">
                  <CheckCircle2 className="w-9 h-9 text-emerald-700 dark:text-emerald-400 mx-auto" />
                  <h2 className="text-base font-semibold text-emerald-900 dark:text-emerald-200">
                    Delivered
                  </h2>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">
                    Thank you for shopping with {data.shopName}, {data.customerFirstName}!
                  </p>
                </div>
              ) : effectiveStatus === 'dispatched' ? (
                <div className="p-4 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 text-center space-y-1">
                  <Truck className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto" />
                  <h2 className="text-sm font-semibold text-teal-900 dark:text-teal-200">
                    On the Way!
                  </h2>
                  <p className="text-xs text-teal-800 dark:text-teal-300">
                    Your order has left {data.shopName}. Keep your phone handy for the delivery rider.
                  </p>
                </div>
              ) : effectiveStatus === 'packed' ? (
                <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 text-center space-y-1">
                  <PackageCheck className="w-7 h-7 text-indigo-700 dark:text-indigo-400 mx-auto" />
                  <h2 className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                    Packed &amp; Ready
                  </h2>
                  <p className="text-xs text-indigo-800 dark:text-indigo-300">
                    Your parcel is neatly packed and ready for courier pickup.
                  </p>
                </div>
              ) : data.status === 'confirmed' && mode === 'confirm' ? (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-center space-y-1">
                  <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
                  <h2 className="text-base font-semibold text-emerald-900 dark:text-emerald-200">
                    Order Confirmed
                  </h2>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    Thank you, {data.customerFirstName}. Your order is confirmed and {data.shopName} is preparing it now.
                  </p>
                </div>
              ) : mode === 'confirm' && data.status === 'pending' ? (
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Hi{' '}
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {data.customerFirstName}
                  </span>
                  , please review your order summary below and tap a button to confirm.
                </p>
              ) : null}

              {/* Courier Tracking Card */}
              {(data.courier || data.trackingNumber) && (
                <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/60 p-4 flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-sky-800 dark:text-sky-300">
                      Courier Shipment
                    </p>
                    <p className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {data.courier ? `${data.courier}: ` : ''}
                      {data.trackingNumber || 'Pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {data.trackingNumber && (
                      <button
                        type="button"
                        onClick={() => void copyValue(data.trackingNumber || '', 'tracking')}
                        aria-label="Copy tracking number"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-[#111820] text-sky-800 dark:text-sky-300 cursor-pointer"
                      >
                        {copiedField === 'tracking' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {copiedField === 'tracking' ? 'Copied' : 'Copy'}
                        </span>
                      </button>
                    )}
                    {courierUrl && (
                      <a
                        href={courierUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-700 hover:bg-sky-800 text-white shrink-0"
                      >
                        <span>Track</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Order Summary */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-sm">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Items
                  </p>
                  <p className="text-slate-900 dark:text-slate-100 whitespace-pre-line leading-relaxed">
                    {data.itemsSummary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Total ({data.paymentMethod})
                  </span>
                  <span className="font-mono font-semibold text-base text-slate-900 dark:text-slate-100 tabular-nums">
                    {data.totalDisplay}
                  </span>
                </div>

                {data.city && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Delivery City</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {data.city}
                    </span>
                  </div>
                )}

                {data.deliveryEstimate && effectiveStatus !== 'delivered' && effectiveStatus !== 'cancelled' && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>Estimated Delivery</span>
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {data.deliveryEstimate}
                    </span>
                  </div>
                )}
              </div>

              {error && (
                <p className="text-xs text-red-700 dark:text-red-400 text-center">{error}</p>
              )}

              {data.status === 'pending' && effectiveStatus !== 'cancelled' && (
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={submitting !== null}
                    onClick={() => void handleRespond('confirmed')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors disabled:opacity-60"
                  >
                    {submitting === 'confirmed' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Confirm Order</span>
                  </button>

                  {!confirmCancel ? (
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => setConfirmCancel(true)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:hover:bg-red-950/30 dark:hover:text-red-300 transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Cancel Order</span>
                    </button>
                  ) : (
                    <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-3 space-y-2.5 text-center">
                      <p className="text-xs font-medium text-red-900 dark:text-red-200">
                        Are you sure you want to cancel this order?
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={submitting !== null}
                          onClick={() => setConfirmCancel(false)}
                          className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111820] text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Keep Order
                        </button>
                        <button
                          type="button"
                          disabled={submitting !== null}
                          onClick={() => void handleRespond('cancelled')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-60 cursor-pointer"
                        >
                          {submitting === 'cancelled' && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>Yes, Cancel</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Post-Delivery Star Rating & Feedback */}
              {effectiveStatus === 'delivered' && (
                <div className="rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50 p-4 space-y-3">
                  {data.rating ? (
                    <div className="text-center space-y-1.5">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Thank you for your feedback!
                      </p>
                      <div className="flex items-center justify-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-5 h-5 ${
                              star <= (data.rating || 0)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      {data.reviewText && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 italic">
                          &ldquo;{data.reviewText}&rdquo;
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="text-center space-y-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Rate your order from {data.shopName}
                        </p>
                        <div className="flex items-center justify-center gap-1.5 pt-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              aria-label={`Rate ${star} stars`}
                              onClick={() => setRatingDraft(star)}
                              className="p-0.5 transition-transform hover:scale-110"
                            >
                              <Star
                                className={`w-7 h-7 ${
                                  star <= ratingDraft
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300 dark:text-slate-600'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        {ratingDraft > 0 && (
                          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            {
                              ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Loved it!'][ratingDraft]
                            }
                          </p>
                        )}
                      </div>
                      {ratingDraft > 0 && (
                        <>
                          <textarea
                            rows={2}
                            maxLength={400}
                            value={reviewDraft}
                            onChange={(e) => setReviewDraft(e.target.value)}
                            placeholder="Share a quick comment (optional)..."
                            className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 resize-none"
                          />
                          <button
                            type="button"
                            disabled={savingReview}
                            onClick={() => void handleSubmitReview()}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60"
                          >
                            {savingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Submit Feedback</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
                Updates live automatically · Save this link anytime to check order status.
              </p>
            </div>
          </>
        )}
      </div>
      <p className="mt-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
        Powered by{' '}
        <a
          href="https://whatsapp-order-confirmation.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
        >
          WhatsApp Order Confirmation
        </a>
      </p>
    </div>
  );
}
