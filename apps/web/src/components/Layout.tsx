import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { Link, useRouter } from '../router.js';
import { PathloomSvgMark } from './HeroGraphEmblem.js';

interface CenterNavItem {
  readonly id: 'docs' | 'graph' | 'pricing';
  readonly label: string;
  readonly to: string;
}

const CENTER_NAV_ITEMS: readonly CenterNavItem[] = [
  { id: 'docs', label: 'Docs', to: '/docs' },
  { id: 'graph', label: 'Graph', to: '/#graph-explorer' },
  { id: 'pricing', label: 'Pricing', to: '/pricing' },
];

export function Layout({ children }: { readonly children: ReactNode }): JSX.Element {
  const { route } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [indicatorId, setIndicatorId] = useState<CenterNavItem['id'] | null>(null);
  const [indicatorRect, setIndicatorRect] = useState<{ left: number; width: number } | null>(null);

  const navListRef = useRef<HTMLDivElement | null>(null);
  const linkRefs = useRef<Partial<Record<CenterNavItem['id'], HTMLAnchorElement | null>>>({});

  const activeCenterId: CenterNavItem['id'] | null =
    route.kind === 'docs-index' || route.kind === 'docs-page'
      ? 'docs'
      : route.kind === 'pricing'
        ? 'pricing'
        : null;

  const targetId = indicatorId ?? activeCenterId;

  useEffect(() => {
    const onScroll = (): void => {
      setScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const updateIndicator = (): void => {
      if (!targetId) {
        setIndicatorRect(null);
        return;
      }
      const container = navListRef.current;
      const el = linkRefs.current[targetId];
      if (!container || !el) {
        setIndicatorRect(null);
        return;
      }
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      setIndicatorRect({
        left: eRect.left - cRect.left + 12,
        width: Math.max(12, eRect.width - 24),
      });
    };

    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [targetId]);

  const mobileLinks: readonly {
    readonly label: string;
    readonly to: string;
    readonly active: boolean;
  }[] = [
    { label: 'Docs', to: '/docs', active: activeCenterId === 'docs' },
    { label: 'Graph', to: '/#graph-explorer', active: false },
    { label: 'Pricing', to: '/pricing', active: activeCenterId === 'pricing' },
    { label: 'Log in', to: '/login', active: route.kind === 'login' },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--pl-canvas)] text-[var(--pl-text)]">
      <header className="sticky top-4 z-40 px-4">
        <div
          className={[
            'mx-auto flex h-14 max-w-[960px] items-center justify-between gap-4 rounded-full border px-4 transition-all duration-200 motion-reduce:transition-none sm:px-5',
            scrolled
              ? 'border-[var(--pl-accent)]/25 bg-[var(--pl-surface)]/80 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-xl'
              : 'border-transparent bg-transparent',
          ].join(' ')}
        >
          {/* Left: transparent SVG logo + Pathloom */}
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 rounded-full pr-1 text-[var(--pl-text)] no-underline focus-visible:outline-2 focus-visible:outline-[var(--pl-accent)]"
          >
            <PathloomSvgMark className="h-7 w-7 shrink-0" />
            <span className="text-[16px] font-semibold tracking-tight">Pathloom</span>
          </Link>

          {/* Center: Docs, Graph, Pricing with sliding teal line + node */}
          <nav
            aria-label="Primary"
            className="hidden items-center md:flex"
            onMouseLeave={() => setIndicatorId(null)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setIndicatorId(null);
              }
            }}
          >
            <div ref={navListRef} className="relative flex items-center gap-1 pb-1">
              {CENTER_NAV_ITEMS.map((item) => {
                const isActive = activeCenterId === item.id;
                return (
                  <Link
                    key={item.id}
                    ref={(el) => {
                      linkRefs.current[item.id] = el;
                    }}
                    to={item.to}
                    onMouseEnter={() => setIndicatorId(item.id)}
                    onFocus={() => setIndicatorId(item.id)}
                    className={[
                      'rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pl-accent)]',
                      isActive
                        ? 'text-[var(--pl-text)]'
                        : 'text-[var(--pl-text-muted)] hover:text-[var(--pl-text)]',
                    ].join(' ')}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {/* Sliding 1.5px teal line + 6px node dot */}
              <span
                aria-hidden="true"
                className={[
                  'pointer-events-none absolute bottom-0 left-0 h-[1.5px] rounded-full bg-[var(--pl-accent)] transition-all duration-200 ease-out motion-reduce:transition-none',
                  indicatorRect ? 'opacity-100' : 'opacity-0',
                ].join(' ')}
                style={{
                  transform: `translate3d(${indicatorRect?.left ?? 0}px, 0, 0)`,
                  width: `${indicatorRect?.width ?? 0}px`,
                }}
              >
                <span className="absolute -right-[3px] top-1/2 h-[6px] w-[6px] -translate-y-1/2 rounded-full bg-[var(--pl-accent)] shadow-[0_0_8px_var(--pl-accent)]" />
              </span>
            </div>
          </nav>

          {/* Right (desktop): Log in text + solid teal Get started */}
          <div className="hidden items-center gap-3 md:flex">
            <Link
              to="/login"
              className={[
                'rounded-full px-3 py-1.5 text-[14px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pl-accent)]',
                route.kind === 'login'
                  ? 'text-[var(--pl-text)]'
                  : 'text-[var(--pl-text-muted)] hover:text-[var(--pl-text)]',
              ].join(' ')}
            >
              Log in
            </Link>
            <Link
              to="/docs/getting-started"
              className="inline-flex items-center rounded-full bg-[var(--pl-accent)] px-4 py-1.5 text-[14px] font-semibold text-[#07131A] transition-opacity duration-150 hover:opacity-90 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pl-accent)]"
            >
              Get started
            </Link>
          </div>

          {/* Right (mobile): Get started + menu button */}
          <div className="flex items-center gap-2 md:hidden">
            <Link
              to="/docs/getting-started"
              className="inline-flex items-center rounded-full bg-[var(--pl-accent)] px-3.5 py-1.5 text-[13px] font-semibold text-[#07131A] transition-opacity duration-150 hover:opacity-90 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pl-accent)]"
            >
              Get started
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--pl-accent)]/25 bg-[var(--pl-surface)]/80 text-[var(--pl-text)] transition-colors duration-150 hover:border-[var(--pl-accent)]/60 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pl-accent)]"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile menu panel connected by a vertical thread with a node per link */}
        {mobileMenuOpen && (
          <nav
            className="mx-auto mt-2.5 max-w-[960px] rounded-2xl border border-[var(--pl-accent)]/25 bg-[var(--pl-surface)]/92 px-5 py-4 shadow-[0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-xl md:hidden"
            aria-label="Mobile"
          >
            <div className="relative flex flex-col pl-6">
              <span
                aria-hidden="true"
                className="absolute bottom-3 left-[7px] top-3 w-[1.5px] bg-[var(--pl-accent)]/35"
              />
              {mobileLinks.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={[
                    'relative flex items-center rounded-lg px-2 py-2.5 text-[15px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pl-accent)]',
                    item.active
                      ? 'text-[var(--pl-text)]'
                      : 'text-[var(--pl-text-muted)] hover:text-[var(--pl-text)]',
                  ].join(' ')}
                >
                  <span
                    aria-hidden="true"
                    className={[
                      'absolute -left-[20.5px] h-[7px] w-[7px] rounded-full border transition-colors duration-150',
                      item.active
                        ? 'border-[var(--pl-accent)] bg-[var(--pl-accent)] shadow-[0_0_8px_var(--pl-accent)]'
                        : 'border-[var(--pl-accent)]/70 bg-[var(--pl-surface)]',
                    ].join(' ')}
                  />
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--pl-border)] bg-[var(--pl-canvas)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-[14px] text-[#9AA1AB] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-md bg-white p-0.5">
              <img
                src="/brand/pathloom-mark.png"
                alt="Pathloom logo"
                className="h-full w-full object-contain"
              />
            </span>
            <span className="font-medium text-[#E6E8EB]">Pathloom</span>
            <span className="text-[#9AA1AB]">· Local-first codebase intelligence</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://www.npmjs.com/package/@pathloom/cli"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-[#E6E8EB]"
            >
              npm
            </a>
            <Link to="/docs" className="transition-colors hover:text-[#E6E8EB]">
              Docs
            </Link>
            <Link to="/pricing" className="transition-colors hover:text-[#E6E8EB]">
              Pricing
            </Link>
            <Link to="/login" className="transition-colors hover:text-[#E6E8EB]">
              Log in
            </Link>
            <Link to="/account" className="transition-colors hover:text-[#E6E8EB]">
              Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
