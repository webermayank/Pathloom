import { Lock } from 'lucide-react';
import type { JSX } from 'react';
import { Link } from '../router.js';

export function LoginPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-md px-5 py-16 sm:px-6 sm:py-24">
      <div className="rounded-xl border border-[#3A3F47] bg-[#25282D] p-7">
        <div className="mb-5 flex justify-center">
          <div className="flex items-center justify-center overflow-hidden rounded-xl bg-white px-4 py-2.5 shadow-sm">
            <img
              src="/brand/pathloom-wordmark-horizontal.png"
              alt="Pathloom"
              className="h-8 w-auto object-contain"
            />
          </div>
        </div>
        <h1 className="text-2xl font-semibold text-[#E6E8EB]">Log in to Pathloom</h1>
        <p className="mt-2 text-[14px] text-[#9AA1AB]">
          Accounts are only needed for future hosted AI credits and usage management.
        </p>

        <form onSubmit={(e) => e.preventDefault()} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-[13px] font-medium text-[#E6E8EB]">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              disabled
              placeholder="you@example.com"
              className="mt-1.5 w-full cursor-not-allowed rounded-md border border-[#3A3F47] bg-[#1C1E21] px-3.5 py-2.5 text-[14px] text-[#9AA1AB] opacity-70"
            />
          </div>
          <div>
            <label
              htmlFor="login-password"
              className="block text-[13px] font-medium text-[#E6E8EB]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              disabled
              placeholder="••••••••"
              className="mt-1.5 w-full cursor-not-allowed rounded-md border border-[#3A3F47] bg-[#1C1E21] px-3.5 py-2.5 text-[14px] text-[#9AA1AB] opacity-70"
            />
          </div>
          <button
            type="submit"
            disabled
            className="w-full cursor-not-allowed rounded-md border border-[#3A3F47] bg-[#2C3036] px-4 py-2.5 text-[14px] font-medium text-[#9AA1AB]"
          >
            Log in (coming soon)
          </button>
        </form>

        <p className="mt-5 text-center text-[13px] text-[#9AA1AB]">
          Need an account?{' '}
          <Link to="/signup" className="text-[#5FB3A1] hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}

export function SignupPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-md px-5 py-16 sm:px-6 sm:py-24">
      <div className="rounded-xl border border-[#3A3F47] bg-[#25282D] p-7">
        <div className="mb-5 flex justify-center">
          <div className="flex items-center justify-center overflow-hidden rounded-xl bg-white px-4 py-2.5 shadow-sm">
            <img
              src="/brand/pathloom-wordmark-stacked.png"
              alt="Pathloom"
              className="h-16 w-auto object-contain"
            />
          </div>
        </div>
        <h1 className="text-2xl font-semibold text-[#E6E8EB]">Create an account</h1>
        <p className="mt-2 text-[14px] text-[#9AA1AB]">
          Optional accounts will be enabled when Pathloom-hosted AI credits launch.
        </p>

        <form onSubmit={(e) => e.preventDefault()} className="mt-6 space-y-4">
          <div>
            <label htmlFor="signup-email" className="block text-[13px] font-medium text-[#E6E8EB]">
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              disabled
              placeholder="you@example.com"
              className="mt-1.5 w-full cursor-not-allowed rounded-md border border-[#3A3F47] bg-[#1C1E21] px-3.5 py-2.5 text-[14px] text-[#9AA1AB] opacity-70"
            />
          </div>
          <div>
            <label
              htmlFor="signup-password"
              className="block text-[13px] font-medium text-[#E6E8EB]"
            >
              Password
            </label>
            <input
              id="signup-password"
              type="password"
              disabled
              placeholder="Create a password"
              className="mt-1.5 w-full cursor-not-allowed rounded-md border border-[#3A3F47] bg-[#1C1E21] px-3.5 py-2.5 text-[14px] text-[#9AA1AB] opacity-70"
            />
          </div>
          <button
            type="submit"
            disabled
            className="w-full cursor-not-allowed rounded-md border border-[#3A3F47] bg-[#2C3036] px-4 py-2.5 text-[14px] font-medium text-[#9AA1AB]"
          >
            Create account (coming soon)
          </button>
        </form>

        <p className="mt-5 text-center text-[13px] text-[#9AA1AB]">
          Already have an account?{' '}
          <Link to="/login" className="text-[#5FB3A1] hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}

export function AccountPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-2xl px-5 py-16 sm:px-6 sm:py-20">
      <div className="rounded-xl border border-[#3A3F47] bg-[#25282D] p-7">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#3A3F47] bg-[#2C3036] text-[#C9A66B]">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold text-[#E6E8EB]">Account &amp; AI Usage</h1>
            <p className="text-[13px] text-[#9AA1AB]">Coming soon with hosted AI credits</p>
          </div>
        </div>

        <div className="mt-6 rounded-lg border border-[#3A3F47] bg-[#1C1E21] p-4">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#9AA1AB]">
            Server-side configuration required before enabling
          </div>
          <pre className="mt-2.5 overflow-x-auto font-mono text-[12px] leading-relaxed text-[#E6E8EB]">
            <code>{`# Auth & session provider (server-side only, never exposed to client)
AUTH_ISSUER_URL=
AUTH_CLIENT_ID=
AUTH_CLIENT_SECRET=
SESSION_SECRET=

# Optional hosted AI billing & inference gateway
BILLING_WEBHOOK_SECRET=
HOSTED_AI_GATEWAY_URL=`}</code>
          </pre>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/login"
            className="rounded-md border border-[#3A3F47] bg-[#2C3036] px-4 py-2 text-[14px] font-medium text-[#E6E8EB] hover:border-[#525965]"
          >
            Go to Log in
          </Link>
          <Link
            to="/docs/getting-started"
            className="rounded-md border border-[#5FB3A1] bg-[#5FB3A1]/15 px-4 py-2 text-[14px] font-medium text-[#E6E8EB] hover:bg-[#5FB3A1]/25"
          >
            Use Pathloom locally
          </Link>
        </div>
      </div>
    </div>
  );
}

export function NotFoundPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-xl px-5 py-24 text-center sm:px-6">
      <div className="font-mono text-[13px] text-[#5FB3A1]">404</div>
      <h1 className="mt-2 text-3xl font-semibold text-[#E6E8EB]">Page not found</h1>
      <p className="mt-3 text-[15px] text-[#9AA1AB]">
        That route does not exist on the Pathloom website.
      </p>
      <div className="mt-7 flex justify-center gap-3">
        <Link
          to="/"
          className="rounded-md border border-[#5FB3A1] bg-[#5FB3A1]/15 px-4 py-2 text-[14px] font-medium text-[#E6E8EB] hover:bg-[#5FB3A1]/25"
        >
          Back home
        </Link>
        <Link
          to="/docs"
          className="rounded-md border border-[#3A3F47] bg-[#25282D] px-4 py-2 text-[14px] font-medium text-[#E6E8EB] hover:border-[#525965]"
        >
          Browse docs
        </Link>
      </div>
    </div>
  );
}
