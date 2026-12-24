import { Menu, X } from 'lucide-react';
import { useState, type JSX, type ReactNode } from 'react';
import { Link, useRouter } from '../router.js';

export function Layout({ children }: { readonly children: ReactNode }): JSX.Element {
  const { route } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isDocs = route.kind === 'docs-index' || route.kind === 'docs-page';

  return (
    <div className="flex min-h-screen flex-col bg-[#000000] text-[#EDEDEF]">
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6">
        <div className="pl-glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 rounded-2xl px-4 sm:px-5">
          <Link to="/" className="flex items-center gap-2.5 text-[#E6E8EB] no-underline">
            <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 shadow-sm">
              <img
                src="/brand/pathloom-mark.png"
                alt="Pathloom logo"
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-[16px] font-semibold tracking-tight">Pathloom</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            <NavLink to="/docs" active={isDocs}>
              Docs
            </NavLink>
            <NavLink to="/pricing" active={route.kind === 'pricing'}>
              Pricing
            </NavLink>
            <NavLink to="/login" active={route.kind === 'login'}>
              Log in
            </NavLink>
            <Link
              to="/docs/getting-started"
              className="pl-glass-cta ml-2 inline-flex items-center rounded-xl px-3.5 py-1.5 text-[14px] font-medium text-[#F1F5F4] transition-all"
            >
              Get started
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="inline-flex items-center justify-center rounded-lg border border-white/12 bg-white/5 p-2 text-[#E6E8EB] md:hidden"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <nav
            className="pl-glass-panel mx-auto mt-2 max-w-6xl rounded-2xl px-4 py-3 md:hidden"
            aria-label="Mobile"
          >
            <div className="flex flex-col gap-1.5">
              <Link
                to="/docs"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-[15px] font-medium text-[#E6E8EB] hover:bg-white/10"
              >
                Docs
              </Link>
              <Link
                to="/pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-[15px] font-medium text-[#E6E8EB] hover:bg-white/10"
              >
                Pricing
              </Link>
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-[15px] font-medium text-[#E6E8EB] hover:bg-white/10"
              >
                Log in
              </Link>
              <Link
                to="/docs/getting-started"
                onClick={() => setMobileMenuOpen(false)}
                className="pl-glass-cta mt-1 rounded-xl px-3 py-2.5 text-center text-[15px] font-medium text-[#F1F5F4]"
              >
                Get started
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#22252A] bg-[#000000]">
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

function NavLink({
  to,
  active,
  children,
}: {
  readonly to: string;
  readonly active: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <Link
      to={to}
      className={[
        'rounded-lg px-3 py-1.5 text-[14px] font-medium transition-colors',
        active
          ? 'bg-white/10 text-[#F1F5F4]'
          : 'text-[#B5BCC5] hover:bg-white/8 hover:text-[#F1F5F4]',
      ].join(' ')}
    >
      {children}
    </Link>
  );
}
