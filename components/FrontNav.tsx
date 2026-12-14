'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cachedFetch } from '@/lib/clientCache';

interface SubUser { name: string; email: string; }
interface Sector { _id: string; name: string; slug: string; reportCount: number; featuredImage?: string; }
interface Product { _id: string; name: string; slug: string; featuredImage?: string; durationValue?: number; durationType?: string; }
interface SubProduct { product: { _id: string } | null; expiryDate: string; isActive: boolean; }
interface BlogType { _id: string; label: string; count: number; navHighlight?: boolean; }
interface ReportCat { _id: string; name: string; slug: string; count: number; }

export default function FrontNav() {
  const pathname = usePathname();
  const [sub, setSub] = useState<SubUser | null>(null);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [unlockedProductIds, setUnlockedProductIds] = useState<string[]>([]);
  const [blogTypes, setBlogTypes] = useState<BlogType[]>([]);
  const [reportCats, setReportCats] = useState<ReportCat[]>([]);
  const [sectorOpen, setSectorOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [marketCapOpen, setMarketCapOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileProductOpen, setMobileProductOpen] = useState(false);
  const [mobileSectorOpen, setMobileSectorOpen] = useState(false);
  const [mobileMarketCapOpen, setMobileMarketCapOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const sectorRef = useRef<HTMLDivElement>(null);
  const productRef = useRef<HTMLDivElement>(null);
  const marketCapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const token = localStorage.getItem('subscriber_token');
    if (token) {
      fetch('/api/subscriber/me', { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.json())
        .then(d => {
          if (!d.success) return;

          setSub(d.data.subscriber);
          const now = Date.now();
          const activeIds = (d.data.products as SubProduct[] | undefined ?? [])
            .filter(product => product.isActive && new Date(product.expiryDate).getTime() > now)
            .map(product => product.product?._id)
            .filter((productId): productId is string => Boolean(productId));
          setUnlockedProductIds(activeIds);
        })
        .catch(() => { });
    }
    cachedFetch<{ success: boolean; data: Sector[] }>('/api/public/sectors')
      .then(d => { if (d.success) setSectors(d.data); })
      .catch(() => { });
    cachedFetch<{ success: boolean; data: Product[] }>('/api/public/products')
      .then(d => { if (d.success) setProducts(d.data); })
      .catch(() => { });
    cachedFetch<{ success: boolean; data: BlogType[] }>('/api/public/blog-types')
      .then(d => { if (d.success) setBlogTypes(d.data); })
      .catch(() => { });
    cachedFetch<{ success: boolean; data: ReportCat[] }>('/api/public/report-categories')
      .then(d => { if (d.success) setReportCats(d.data); })
      .catch(() => { });
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sectorRef.current && !sectorRef.current.contains(e.target as Node)) setSectorOpen(false);
      if (productRef.current && !productRef.current.contains(e.target as Node)) setProductOpen(false);
      if (marketCapRef.current && !marketCapRef.current.contains(e.target as Node)) setMarketCapOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);


  const logout = async () => {
    // Clear the httpOnly subscriber_token cookie server-side; otherwise
    // server-rendered pages keep treating the user as logged in / subscribed.
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
    localStorage.removeItem('subscriber_token');
    localStorage.removeItem('subscriber_user');
    setSub(null);
    setUnlockedProductIds([]);
    window.location.href = '/';
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) window.location.href = `/search?q=${encodeURIComponent(searchQuery.trim())}`;
  };

  const goLogin = () => {
    window.location.href = '/member-account';
  };

  const unlockedProducts = new Set(unlockedProductIds);

  const ProductLock = ({ productId }: { productId: string }) => (
    unlockedProducts.has(productId) ? null : (
      <span className="nav-product-lock" aria-label="Subscription required" title="Subscription required">
        🔒
      </span>
    )
  );

  return (
    <>
      <style>{`
        @keyframes navPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.45; }
        }
        .hn-link-highlight {
          color: #ff6464 !important;
          animation: navPulse 1.4s ease-in-out infinite;
          font-style: italic;
        }
        .hn-link-highlight:hover { opacity: 1 !important; }
      `}</style>
      <header className="site-header">
        <div className="xmas-header-deco" aria-hidden="true">
          <img src="/header.png"       className="xmas-deco-banner" alt="" />
          <img src="/left-header.png"  className="xmas-deco-side xmas-deco-side--left"  alt="" />
          <img src="/right-header.png" className="xmas-deco-side xmas-deco-side--right" alt="" />
        </div>
        <div className="header-main">
          <div className="container">
            <div className="header-main-inner d-flex align-items-center flex-wrap flex-lg-nowrap gap-1 gap-xl-4 pt-3">
              <Link href="/" className="header-logo flex-shrink-0 position-relative">
                <picture>
                  <source media="(max-width: 991px)" srcSet="/logo.png" />
                  <img src="/logo.png" alt="Pristine Gaze" />
                </picture>
                <img src="/cap.png" className="logo-xmas-cap" alt="" aria-hidden="true" />
              </Link>

              <form className="header-search d-flex flex-grow-1 order-3 order-lg-0 w-100" onSubmit={handleSearch}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search By Stock or Ticker..."
                  aria-label="Search"
                  className="header-search-input"
                />
                <button type="submit" className="header-search-btn flex-shrink-0" aria-label="Search">
                  <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.8" cy="10.8" r="6.8" /><line x1="16.1" y1="16.1" x2="22" y2="22" /></svg>
                </button>
              </form>

              <div className="header-actions d-flex align-items-center gap-3 ms-lg-auto">
                {sub ? (
                  <div className="nav-header-actions d-flex align-items-center gap-2">
                    <Link href="/user/dashboard" className="header-account-btn">My Account</Link>
                    <button onClick={logout} className="header-signout-btn">Sign out</button>
                  </div>
                ) : (
                  <button type="button" onClick={goLogin} className="header-account-btn">Log-in</button>
                )}

                <div className="header-contact-card d-none d-xl-grid" aria-label="Contact details">
                  <a href="tel:0489990844" className="header-contact-phone">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 1.18h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11l-.95.95a16 16 0 0 0 8.32 8.32l.95-.95a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
                    <span>0489 990 844</span>
                  </a>
                  <a href="mailto:info@pristinegaze.com.au" className="header-contact-mail">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><polyline points="22,6 12,13 2,6" /></svg>
                    <span>info@pristinegaze.com.au</span>
                  </a>
                </div>

                <button className="nav-hamburger ms-1" onClick={() => setMobileOpen(true)} aria-label="Open menu">
                  <span /><span /><span />
                </button>
              </div>
            </div>
          </div>
        </div>

        <nav className="header-nav">
          <div className="container">
            <div className="header-nav-inner d-flex align-items-center justify-content-center gap-3 gap-xl-4">
              <Link href="/" className={`hn-link ${pathname === '/' ? 'active' : ''}`}>Home</Link>
              <Link href="/about-us" className={`hn-link ${isActive('/about-us') ? 'active' : ''}`}>About Us</Link>

              <div ref={productRef} className="position-relative">
                <button
                  className={`hn-link hn-drop ${isActive('/subscribe') ? 'active' : ''}`}
                  onClick={() => { setProductOpen(o => !o); setSectorOpen(false); }}
                >
                  Product +
                </button>
                {productOpen && (
                  <div className="hn-dropdown hn-dropdown-wide nav-product-dropdown">
                    {products.length === 0 ? (
                      <div className="hn-dd-item hn-dd-disabled">No products yet</div>
                    ) : products.map(p => {
                      const unlocked = unlockedProducts.has(p._id);
                      const href = unlocked ? `/reports/${p.slug}` : `/subscribe/${p.slug}`;
                      return (
                        <Link
                          key={p._id}
                          href={href}
                          className={`hn-dd-item nav-product-item ${isActive(href) ? 'active' : ''}`}
                          onClick={() => setProductOpen(false)}
                        >
                          {p.featuredImage && <img src={p.featuredImage} alt="" className="nav-sector-img" />}
                          <span className="nav-product-name">{p.name}</span>
                          {unlocked
                            ? null
                            : <ProductLock productId={p._id} />}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <Link href="/subscribe" className={`hn-link ${isActive('/subscribe') && !isActive('/subscribe/') ? 'active' : ''}`}>Subscribe</Link>

              <div ref={sectorRef} className="position-relative">
                <button
                  className={`hn-link hn-drop ${isActive('/sectors') ? 'active' : ''}`}
                  onClick={() => { setSectorOpen(o => !o); setProductOpen(false); }}
                >
                  Sector +
                </button>
                {sectorOpen && (
                  <div className="hn-dropdown hn-dropdown-wide">
                    {sectors.length === 0 ? (
                      <div className="hn-dd-item hn-dd-disabled">No sectors yet</div>
                    ) : sectors.map(s => (
                      <Link
                        key={s._id}
                        href={`/sectors/${s.slug}`}
                        className={`hn-dd-item ${isActive(`/sectors/${s.slug}`) ? 'active' : ''}`}
                        onClick={() => setSectorOpen(false)}
                      >
                        {s.featuredImage && <img src={s.featuredImage} alt="" className="nav-sector-img" />}
                        {s.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              {/* <div ref={marketCapRef} className="position-relative">
                <button
                  className={`hn-link hn-drop ${isActive('/category') ? 'active' : ''}`}
                  onClick={() => { setMarketCapOpen(o => !o); setSectorOpen(false); setProductOpen(false); }}
                >
                  Market Cap +
                </button>
                {marketCapOpen && (
                  <div className="hn-dropdown hn-dropdown-wide">
                    {reportCats.length === 0 ? (
                      <div className="hn-dd-item hn-dd-disabled">No categories yet</div>
                    ) : reportCats.map(cat => (
                      <Link
                        key={cat._id}
                        href={`/category/${cat.slug}`}
                        className={`hn-dd-item ${isActive(`/category/${cat.slug}`) ? 'active' : ''}`}
                        onClick={() => setMarketCapOpen(false)}
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div> */}

              <Link href="/learn-and-earn" className={`hn-link ${isActive('/learn-and-earn') ? 'active' : ''}`}>Learn And Earn</Link>
              <Link href="/videos" className={`hn-link ${isActive('/videos') ? 'active' : ''}`}>Videos</Link>

              {blogTypes.map(bt => (
                <Link
                  key={bt._id}
                  href={`/${bt._id}`}
                  className={`hn-link ${isActive(`/${bt._id}`) ? 'active' : ''} ${bt.navHighlight ? 'hn-link-highlight' : ''}`}
                >
                  {bt.label || (bt._id ?? '').replace(/-/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())}
                  {bt.navHighlight && <span className="hn-hot-badge">HOT</span>}
                </Link>
              ))}
            </div>
          </div>
        </nav>
      </header>

      <div className={`mobile-nav ${mobileOpen ? 'open' : ''}`}>
        <div className="mobile-nav-overlay" onClick={() => setMobileOpen(false)} />
        <div className="mobile-nav-panel">
          <div className="mobile-nav-header">
            <Link href="/" className="mobile-nav-logo" onClick={() => setMobileOpen(false)}>
              <img src="/logo.png" alt="Pristine Gaze" />
            </Link>
            <button className="mobile-nav-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">×</button>
          </div>

          <Link href="/" className={`mobile-nav-link ${pathname === '/' ? 'active' : ''}`} onClick={() => setMobileOpen(false)}>Home</Link>
          <Link href="/about-us" className={`mobile-nav-link ${isActive('/about-us') ? 'active' : ''}`} onClick={() => setMobileOpen(false)}>About Us</Link>

          <div className="mobile-nav-group">
            <button
              className={`mobile-nav-link mobile-nav-toggle ${mobileProductOpen ? 'open' : ''}`}
              onClick={() => setMobileProductOpen(o => !o)}
              aria-expanded={mobileProductOpen}
            >
              Product
              <svg className="mobile-nav-caret" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {mobileProductOpen && (
              <div className="mobile-nav-submenu">
                {products.length === 0 ? (
                  <span className="mobile-nav-link mobile-nav-sub">No products yet</span>
                ) : products.map(p => {
                  const unlocked = unlockedProducts.has(p._id);
                  const href = unlocked ? `/reports/${p.slug}` : `/subscribe/${p.slug}`;
                  return (
                    <Link key={p._id} href={href} className={`mobile-nav-link mobile-nav-sub nav-product-item ${isActive(href) ? 'active' : ''}`} onClick={() => setMobileOpen(false)}>
                      <span className="nav-product-name">{p.name}</span>
                      <ProductLock productId={p._id} />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <Link href="/subscribe" className={`mobile-nav-link ${isActive('/subscribe') && !isActive('/subscribe/') ? 'active' : ''}`} onClick={() => setMobileOpen(false)}>Subscribe</Link>

          <div className="mobile-nav-group">
            <button
              className={`mobile-nav-link mobile-nav-toggle ${mobileSectorOpen ? 'open' : ''}`}
              onClick={() => setMobileSectorOpen(o => !o)}
              aria-expanded={mobileSectorOpen}
            >
              Sector
              <svg className="mobile-nav-caret" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {mobileSectorOpen && (
              <div className="mobile-nav-submenu">
                {sectors.length === 0 ? (
                  <span className="mobile-nav-link mobile-nav-sub">No sectors yet</span>
                ) : sectors.map(s => (
                  <Link key={s._id} href={`/sectors/${s.slug}`} className={`mobile-nav-link mobile-nav-sub ${isActive(`/sectors/${s.slug}`) ? 'active' : ''}`} onClick={() => setMobileOpen(false)}>
                    {s.name}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="mobile-nav-group">
            <button
              className={`mobile-nav-link mobile-nav-toggle ${mobileMarketCapOpen ? 'open' : ''}`}
              onClick={() => setMobileMarketCapOpen(o => !o)}
              aria-expanded={mobileMarketCapOpen}
            >
              Market Cap
              <svg className="mobile-nav-caret" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {mobileMarketCapOpen && (
              <div className="mobile-nav-submenu">
                {reportCats.length === 0 ? (
                  <span className="mobile-nav-link mobile-nav-sub">No categories yet</span>
                ) : reportCats.map(cat => (
                  <Link key={cat._id} href={`/category/${cat.slug}`} className="mobile-nav-link mobile-nav-sub" onClick={() => setMobileOpen(false)}>
                    {cat.name}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link href="/videos" className={`mobile-nav-link ${isActive('/videos') ? 'active' : ''}`} onClick={() => setMobileOpen(false)}>Videos</Link>

          {blogTypes.map(bt => (
            <Link key={bt._id} href={`/${bt._id}`} className={`mobile-nav-link ${bt.navHighlight ? 'hn-link-highlight' : ''}`} onClick={() => setMobileOpen(false)}>
              {bt.label || bt._id.replace(/-/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())}
              {bt.navHighlight && <span className="mobile-hot-badge">HOT</span>}
            </Link>
          ))}

          <div className="mobile-auth-section">
            {sub ? (
              <>
                <Link href="/user/dashboard" className="header-account-btn d-block text-center" onClick={() => setMobileOpen(false)}>My Dashboard</Link>
                <button onClick={logout} className="mobile-signout-btn">Sign Out</button>
              </>
            ) : (
              <button type="button" onClick={() => { setMobileOpen(false); goLogin(); }} className="header-account-btn w-100">Login / My Account</button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
