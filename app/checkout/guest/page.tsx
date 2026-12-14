'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import SiteLayout from '@/components/SiteLayout';
import Link from 'next/link';
import { effectivePrice as computePrice } from '@/lib/effectivePrice';

interface Product {
  _id: string; name: string; slug: string; regularPrice: number; salePrice?: number;
  saleOverPrice?: number | null;
  saleStartDate?: string; saleEndDate?: string;
  durationType: string; durationValue: number; shortDescription?: string; featuredImage?: string;
}

declare global { interface Window { paypal?: any; } }

function GuestCheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planSlug = searchParams.get('plan') ?? '';
  const saleOffer = searchParams.get('saleOffer') === '1';

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [paypalReady, setPaypalReady] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState<{ name: string; email: string; isNewAccount: boolean } | null>(null);
  const [savedToken, setSavedToken] = useState('');
  const [freeName, setFreeName] = useState('');
  const [freeEmail, setFreeEmail] = useState('');
  const [freeLoading, setFreeLoading] = useState(false);
  const paypalRef = useRef<HTMLDivElement>(null);
  const paypalRendered = useRef(false);
  const paEnabled = process.env.NEXT_PUBLIC_PAYADVANTAGE_ENABLED === 'true';
  const [payMethod, setPayMethod] = useState<'paypal' | 'payadvantage'>('paypal');
  const [paName, setPaName] = useState('');
  const [paEmail, setPaEmail] = useState('');
  const [paIframeUrl, setPaIframeUrl] = useState('');
  const [paCheckoutToken, setPaCheckoutToken] = useState('');
  const [paIsNewAccount, setPaIsNewAccount] = useState(false);
  const [paSubInfo, setPaSubInfo] = useState<{ name: string; email: string } | null>(null);
  const [paLoading, setPaLoading] = useState(false);
  const paIframeRef = useRef<HTMLIFrameElement>(null);
  const paInstanceRef = useRef<any>(null);

  useEffect(() => {
    if (!planSlug) { router.replace('/subscribe'); return; }
    fetch(`/api/public/products/${planSlug}`)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) setProduct(d.data);
        else router.replace('/subscribe');
      })
      .catch(() => router.replace('/subscribe'))
      .finally(() => setLoading(false));
  }, [planSlug, router]);

  useEffect(() => {
    if (!product || paypalRendered.current) return;
    if (computePrice(product, saleOffer) <= 0) return;
    const clientId = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID;
    if (!clientId) { setErr('PayPal is not configured.'); return; }
    const scriptId = 'paypal-sdk';
    const existing = document.getElementById(scriptId);
    if (existing) { setPaypalReady(true); renderPayPalButtons(); return; }
    const script = document.createElement('script');
    script.id = scriptId;
    script.src = `https://www.paypal.com/sdk/js?client-id=${clientId}&currency=AUD&intent=capture&disable-funding=card,credit`;
    script.async = true;
    script.onload = () => { setPaypalReady(true); renderPayPalButtons(); };
    script.onerror = () => setErr('Failed to load PayPal. Please try again.');
    document.body.appendChild(script);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  function renderPayPalButtons() {
    if (!window.paypal || !paypalRef.current || paypalRendered.current) return;
    paypalRendered.current = true;
    paypalRef.current.innerHTML = '';
    window.paypal.Buttons({
      style: { layout: 'vertical', color: 'blue', shape: 'rect', label: 'pay' },
      createOrder: async () => {
        setErr('');
        const res = await fetch('/api/checkout/guest/paypal/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ planSlug, saleOffer }),
        });
        const d = await res.json();
        if (!d.success) throw new Error(d.error || 'Failed to create order');
        return d.data.orderId;
      },
      onApprove: async (data: { orderID: string }) => {
        setMsg('Processing payment...');
        const res = await fetch('/api/checkout/guest/paypal/capture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paypalOrderId: data.orderID, planSlug, saleOffer }),
        });
        const d = await res.json();
        if (d.success) {
          if (d.data.token) {
            localStorage.setItem('subscriber_token', d.data.token);
            setSavedToken(d.data.token);
          }
          setSuccess({
            name: d.data.subscriber.name,
            email: d.data.subscriber.email,
            isNewAccount: d.data.isNewAccount,
          });
          setMsg('');
        } else {
          setErr(d.error || 'Payment failed. Please try again.');
          setMsg('');
        }
      },
      onError: (e: Error) => setErr('PayPal error: ' + e.message),
      onCancel: () => setMsg(''),
    }).render(paypalRef.current);
  }

  const claimFree = async () => {
    setErr('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(freeEmail.trim())) { setErr('Please enter a valid email address.'); return; }
    setFreeLoading(true);
    try {
      const res = await fetch('/api/checkout/guest/free', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planSlug, saleOffer, email: freeEmail, name: freeName }),
      });
      const d = await res.json();
      if (d.success) {
        if (d.data.token) { localStorage.setItem('subscriber_token', d.data.token); setSavedToken(d.data.token); }
        setSuccess({ name: d.data.subscriber.name, email: d.data.subscriber.email, isNewAccount: d.data.isNewAccount });
      } else {
        setErr(d.error || 'Failed to activate free access');
      }
    } catch { setErr('Network error. Please try again.'); }
    finally { setFreeLoading(false); }
  };

  const loadPaIframe = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(paEmail.trim())) { setErr('Please enter a valid email address.'); return; }
    setErr(''); setPaLoading(true); setPaIframeUrl('');
    try {
      const res = await fetch('/api/checkout/guest/payadvantage/iframe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planSlug, saleOffer, name: paName, email: paEmail }),
      });
      const d = await res.json();
      if (!d.success) { setErr(d.error || 'Failed to load payment form'); return; }
      setPaIframeUrl(d.data.iframeUrl);
      setPaCheckoutToken(d.data.checkoutToken);
      setPaIsNewAccount(d.data.isNewAccount);
      setPaSubInfo({ name: d.data.subscriberName, email: d.data.subscriberEmail });
    } catch { setErr('Network error. Please try again.'); }
    finally { setPaLoading(false); }
  };

  useEffect(() => {
    if (!paIframeUrl || !paIframeRef.current) return;

    const paBase = process.env.NEXT_PUBLIC_PAYADVANTAGE_MODE === 'live'
      ? 'https://api.payadvantage.com.au/v3'
      : 'https://api.test.payadvantage.com.au/v3';

    const initSdk = () => {
      const PA = (window as any).PayAdvantagePaymentIFrame;
      if (!PA || !paIframeRef.current) return;
      if (paInstanceRef.current) { try { paInstanceRef.current.dispose(); } catch { /* ignore */ } }

      const instance = new PA();
      paInstanceRef.current = instance;
      instance.initialise(paIframeRef.current, paIframeUrl, { showCard: true, showSummary: true })
        .catch((e: Error) => setErr('Failed to initialise payment form: ' + e.message));

      instance.addEventListener('complete', async (event: CustomEvent) => {
        const detail = event.detail;
        if (detail.status === 'success') {
          setMsg('Processing payment...');
          const chargeCode = detail.code ?? '';
          const cardCode = detail.customerPaymentAccount?.code ?? '';
          const res = await fetch('/api/checkout/guest/payadvantage/capture', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chargeCode, cardCode, checkoutToken: paCheckoutToken }),
          });
          const d = await res.json();
          if (d.success) {
            if (d.data.token) { localStorage.setItem('subscriber_token', d.data.token); setSavedToken(d.data.token); }
            setSuccess({
              name: paSubInfo?.name ?? d.data.subscriber.name,
              email: paSubInfo?.email ?? d.data.subscriber.email,
              isNewAccount: d.data.isNewAccount ?? paIsNewAccount,
            });
            setMsg('');
          } else {
            setErr(d.error || 'Payment failed. Please try again.');
            setMsg(''); setPaIframeUrl('');
          }
        } else if (detail.status === 'failed') {
          setErr('Payment was declined. Please try again or use a different card.');
          setPaIframeUrl('');
        }
      });
    };

    const cssId = 'pa-iframe-css';
    if (!document.getElementById(cssId)) {
      const link = document.createElement('link');
      link.id = cssId; link.rel = 'stylesheet';
      link.href = `${paBase}/paymentiframe.css`;
      document.head.appendChild(link);
    }

    const scriptId = 'pa-iframe-sdk';
    if (document.getElementById(scriptId)) { initSdk(); return; }
    const script = document.createElement('script');
    script.id = scriptId;
    script.src = `${paBase}/paymentiframe.js`;
    script.onload = initSdk;
    script.onerror = () => setErr('Failed to load payment SDK. Please try again.');
    document.body.appendChild(script);

    return () => { if (paInstanceRef.current) { try { paInstanceRef.current.dispose(); } catch { /* ignore */ } paInstanceRef.current = null; } };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paIframeUrl]);

  if (loading) return (
    <SiteLayout>
      <div className="page-loading">Loading checkout...</div>
    </SiteLayout>
  );

  if (!product) return null;

  const subscribePath = `/subscribe/${product.slug}${saleOffer ? '-limited-sale-offer' : ''}`;
  const isSaleActive = (() => {
    if (!saleOffer || product.salePrice == null) return false;
    const now = new Date();
    if (product.saleStartDate && new Date(product.saleStartDate) > now) return false;
    if (product.saleEndDate && new Date(product.saleEndDate) < now) return false;
    return true;
  })();
  const isSaleEnded = saleOffer && product.saleEndDate ? new Date(product.saleEndDate) < new Date() : false;
  const effectivePrice = isSaleActive
    ? product.salePrice!
    : isSaleEnded && product.saleOverPrice != null
      ? product.saleOverPrice
      : product.regularPrice;
  const price = effectivePrice.toFixed(2);
  const isFree = effectivePrice <= 0;
  const savings = saleOffer && effectivePrice < product.regularPrice
    ? (product.regularPrice - effectivePrice).toFixed(2) : null;

  if (success) {
    return (
      <SiteLayout>
        <div className="site-section">
          <div className="container">
            <div style={{ maxWidth: 540, margin: '0 auto', textAlign: 'center', padding: '3rem 1.5rem' }}>
              <div style={{ fontSize: 64, marginBottom: '1rem' }}>🎉</div>
              <h2 style={{ fontSize: 28, fontWeight: 800, color: '#0f172a', marginBottom: '0.75rem' }}>Payment Successful!</h2>
              <p style={{ fontSize: 15, color: '#475569', marginBottom: '2rem', lineHeight: 1.7 }}>
                Welcome, <strong>{success.name}</strong>! Your subscription to <strong>{product.name}</strong> is now active.
              </p>

              {success.isNewAccount && (
                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: '1.25rem', marginBottom: '1.5rem', textAlign: 'left' }}>
                  <div style={{ fontWeight: 700, color: '#1e40af', marginBottom: '0.5rem', fontSize: 14 }}>
                    ✅ Account Created Automatically
                  </div>
                  <p style={{ fontSize: 13, color: '#3b82f6', margin: 0, lineHeight: 1.6 }}>
                    We created an account for <strong>{success.email}</strong>.
                    Use <strong>Forgot Password</strong> to set your password and access your dashboard.
                  </p>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <Link
                  href="/user/dashboard"
                  style={{ display: 'block', background: '#3b82f6', color: '#fff', padding: '14px 24px', borderRadius: 10, fontWeight: 700, fontSize: 15, textDecoration: 'none' }}
                >
                  Go to My Dashboard →
                </Link>
                {success.isNewAccount && (
                  <Link
                    href="/auth/forgot-password"
                    style={{ display: 'block', background: '#f1f5f9', color: '#475569', padding: '12px 24px', borderRadius: 10, fontWeight: 600, fontSize: 14, textDecoration: 'none' }}
                  >
                    Set My Password
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <div className="site-section">
        <div className="container">
          <div style={{ maxWidth: 860, margin: '0 auto' }}>
            <div className="mb-4">
              <Link href={subscribePath} className="small text-muted text-decoration-none">← Back to plan</Link>
              <h2 className="fw-bold mt-2 mb-1" style={{ fontSize: 24, color: '#0f172a' }}>Quick Checkout</h2>
              <p className="text-muted small mb-0">No account needed. We&apos;ll set one up for you automatically.</p>
            </div>

            <div className="row g-4">
              <div className="col-lg-5">
                <div className="checkout-panel" style={{ position: 'sticky', top: 20 }}>
                  <div className="checkout-panel-title border-bottom pb-3 mb-3">Order Summary</div>
                  <div className="d-flex gap-3 mb-3">
                    <div className="sub-thumb-sm flex-shrink-0">
                      {product.featuredImage
                        ? <img src={product.featuredImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <span style={{ fontSize: 24 }}>📊</span>}
                    </div>
                    <div>
                      <div className="fw-bold" style={{ fontSize: 15, color: '#0f172a' }}>{product.name}</div>
                      <div className="small text-muted mt-1">{product.durationValue} {product.durationType} subscription</div>
                    </div>
                  </div>

                  <div className="checkout-total-box">
                    {saleOffer && effectivePrice < product.regularPrice && (
                      <div className="checkout-summary-line mb-1">
                        <span className="small text-muted">Regular price</span>
                        <span className="small text-muted text-decoration-line-through">A${product.regularPrice.toFixed(2)}</span>
                      </div>
                    )}
                    {savings && (
                      <div className="checkout-summary-line mb-1">
                        <span className="small text-success">Discount</span>
                        <span className="small text-success">-A${savings}</span>
                      </div>
                    )}
                    <div className="checkout-summary-line mt-2">
                      <span className="fw-bold" style={{ fontSize: 14, color: '#0f172a' }}>Total</span>
                      <span className="fw-black" style={{ fontSize: 24, color: '#0f172a' }}>A${price}</span>
                    </div>
                  </div>

                  <div style={{ background: '#f0fdf4', borderRadius: 8, padding: '10px 12px', fontSize: 12.5, color: '#15803d', marginTop: '1rem' }}>
                    ✅ Your account is created automatically — no registration required.
                  </div>

                  <div className="text-center small text-muted mt-3">🔒 Secure checkout · Cancel anytime · Instant access</div>
                </div>
              </div>

              <div className="col-lg-7">
                <div className="checkout-panel">
                  <div className="checkout-panel-title">{isFree ? 'Get Free Access' : 'Payment Method'}</div>

                  {!isFree && (
                    <div className="d-flex gap-2 mb-4 flex-wrap">
                      {([
                        { id: 'paypal', icon: '💳', label: 'PayPal' },
                        ...(paEnabled ? [{ id: 'payadvantage', icon: '💳', label: 'Credit / Debit Card' }] : []),
                      ] as { id: 'paypal' | 'payadvantage'; icon: string; label: string }[]).map(m => (
                        <button
                          key={m.id}
                          onClick={() => { setPayMethod(m.id); setErr(''); setPaIframeUrl(''); }}
                          className={`checkout-method-btn ${payMethod === m.id ? 'active' : ''}`}
                        >
                          <span style={{ fontSize: 18 }}>{m.icon}</span> {m.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {err && <div className="alert-inline alert-inline-danger mb-3">{err}</div>}
                  {msg && <div className="alert-inline alert-inline-success mb-3">{msg}</div>}

                  {isFree && (
                    <>
                      <p className="small text-muted mb-3">
                        This subscription is <strong>free</strong>. Enter your email and we&apos;ll set up your account and activate access instantly.
                      </p>
                      <div className="d-flex flex-column gap-3">
                        <div>
                          <label className="form-label small fw-semibold">Your Name</label>
                          <input className="form-control" value={freeName} onChange={e => setFreeName(e.target.value)} placeholder="Optional" />
                        </div>
                        <div>
                          <label className="form-label small fw-semibold">Email Address <span className="text-danger">*</span></label>
                          <input type="email" className="form-control" value={freeEmail} onChange={e => setFreeEmail(e.target.value)} placeholder="you@example.com" />
                        </div>
                        <button onClick={claimFree} disabled={freeLoading} className="checkout-place-btn">
                          {freeLoading ? 'Activating...' : 'Get Free Access'}
                        </button>
                      </div>
                    </>
                  )}

                  {!isFree && payMethod === 'paypal' && (
                    <>
                      <p className="small text-muted mb-3">
                        Complete your payment of <strong>A${price}</strong> via PayPal. Your subscription activates instantly.
                      </p>
                      {!paypalReady && <div className="text-center py-4 text-muted small">⏳ Loading PayPal...</div>}
                      <div ref={paypalRef} style={{ minHeight: paypalReady ? 48 : 0 }} />
                    </>
                  )}

                  {!isFree && payMethod === 'payadvantage' && (
                    <>
                      <p className="small text-muted mb-3">
                        Pay by credit or debit card. Enter your email so we can create your account, then proceed to the secure payment form.
                      </p>
                      {!paIframeUrl && (
                        <div className="d-flex flex-column gap-3">
                          <div>
                            <label className="form-label small fw-semibold">Your Name</label>
                            <input className="form-control" value={paName} onChange={e => setPaName(e.target.value)} placeholder="Optional" />
                          </div>
                          <div>
                            <label className="form-label small fw-semibold">Email Address <span className="text-danger">*</span></label>
                            <input type="email" className="form-control" value={paEmail} onChange={e => setPaEmail(e.target.value)} placeholder="you@example.com" />
                          </div>
                          <button onClick={loadPaIframe} disabled={paLoading} className="checkout-place-btn">
                            {paLoading ? 'Loading payment form...' : `Continue — Pay A$${price} by Card`}
                          </button>
                        </div>
                      )}
                      {paIframeUrl && (
                        <>
                          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                            <iframe
                              ref={paIframeRef}
                              src=""
                              allow="payment"
                              style={{ width: '100%', height: 420, border: 'none', display: 'block' }}
                              title="Pay by Card"
                            />
                          </div>
                          <button
                            onClick={() => { setPaIframeUrl(''); setErr(''); }}
                            className="btn btn-link btn-sm text-muted mt-2 p-0"
                          >
                            ← Enter a different email
                          </button>
                        </>
                      )}
                    </>
                  )}

                  <div style={{ marginTop: '1.5rem', padding: '1rem', background: '#f8fafc', borderRadius: 8, fontSize: 12.5, color: '#64748b', lineHeight: 1.6 }}>
                    Already have an account?{' '}
                    <Link href={`/member-account?plan=${product.slug}${saleOffer ? '-limited-sale-offer' : ''}`} style={{ color: '#3b82f6' }}>Sign in here</Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SiteLayout>
  );
}

export default function GuestCheckoutPage() {
  return (
    <Suspense fallback={<SiteLayout><div className="page-loading">Loading...</div></SiteLayout>}>
      <GuestCheckoutContent />
    </Suspense>
  );
}
