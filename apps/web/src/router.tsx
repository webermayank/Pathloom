import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type JSX,
  type ReactNode,
  type Ref,
} from 'react';

export interface ParsedRoute {
  readonly kind:
    'home' | 'docs-index' | 'docs-page' | 'pricing' | 'login' | 'signup' | 'account' | 'not-found';
  readonly path: string;
  readonly docSlug?: string;
}

export function normalizePathname(raw: string): string {
  const withoutQuery = raw.split('?')[0]?.split('#')[0] ?? '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || '/';
}

export function parseRoute(pathname: string): ParsedRoute {
  const clean = normalizePathname(pathname);
  if (clean === '/') return { kind: 'home', path: clean };
  if (clean === '/docs') return { kind: 'docs-index', path: clean };
  if (clean.startsWith('/docs/')) {
    const slug = clean.slice('/docs/'.length);
    if (slug && !slug.includes('/')) {
      return { kind: 'docs-page', path: clean, docSlug: slug };
    }
    return { kind: 'not-found', path: clean };
  }
  if (clean === '/pricing') return { kind: 'pricing', path: clean };
  if (clean === '/login') return { kind: 'login', path: clean };
  if (clean === '/signup') return { kind: 'signup', path: clean };
  if (clean === '/account') return { kind: 'account', path: clean };
  return { kind: 'not-found', path: clean };
}

interface RouterContextValue {
  readonly route: ParsedRoute;
  readonly navigate: (to: string) => void;
}

const RouterContext = createContext<RouterContextValue>({
  route: { kind: 'home', path: '/' },
  navigate: () => undefined,
});

export function RouterProvider({ children }: { readonly children: ReactNode }): JSX.Element {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const hashIndex = to.indexOf('#');
    const targetPath = hashIndex >= 0 ? to.slice(0, hashIndex) || '/' : to;
    const hash = hashIndex >= 0 ? to.slice(hashIndex + 1) : '';

    if (normalizePathname(targetPath) !== normalizePathname(window.location.pathname)) {
      window.history.pushState({}, '', to);
      setPathname(targetPath);
    }

    if (hash) {
      window.setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0 });
    }
  }, []);

  const value = useMemo<RouterContextValue>(
    () => ({ route: parseRoute(pathname), navigate }),
    [navigate, pathname],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterContextValue {
  return useContext(RouterContext);
}

export function Link({
  to,
  onClick,
  children,
  ref,
  ...rest
}: {
  readonly to: string;
  readonly children: ReactNode;
  readonly ref?: Ref<HTMLAnchorElement>;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>): JSX.Element {
  const { navigate } = useRouter();

  return (
    <a
      ref={ref}
      href={to}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
