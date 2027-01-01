import { Check } from 'lucide-react';
import type { JSX } from 'react';
import { Link } from '../router.js';

export function PricingPage(): JSX.Element {
  return (
    <div className="mx-auto max-w-6xl px-5 py-16 sm:px-6 sm:py-20">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight text-[#E6E8EB] sm:text-4xl">
          Simple, local-first pricing
        </h1>
        <p className="mt-4 text-[16px] leading-relaxed text-[#9AA1AB]">
          Core Pathloom runs locally on your machine with no Pathloom account required. AI is
          optional — bring your own provider, or watch for hosted AI credits once implemented.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Core / local use */}
        <section className="flex flex-col rounded-xl border border-[#5FB3A1]/50 bg-[#25282D] p-7">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#5FB3A1]">
            Available now
          </div>
          <h2 className="mt-2 text-xl font-semibold text-[#E6E8EB]">Core / Local</h2>
          <div className="mt-4 text-3xl font-semibold text-[#E6E8EB]">Free</div>
          <p className="mt-2 text-[14px] leading-relaxed text-[#9AA1AB]">
            Run Pathloom directly on your machine and manage your own SQLite repository index.
          </p>

          <ul className="mt-6 flex-1 space-y-3 text-[14px] text-[#E6E8EB]/90">
            {[
              'Repository scanner with .gitignore support',
              'Tree-sitter TS/TSX/JS parsing & symbol extraction',
              'Incremental SQLite indexing (.pathloom/index.sqlite)',
              'Dependency graph engine & cycle detection',
              'Local interactive graph explorer dashboard',
              'SQLite FTS5 keyword search',
              'No Pathloom account required',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#8DB38B]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <Link
            to="/docs/getting-started"
            className="mt-8 inline-flex items-center justify-center rounded-md border border-[#5FB3A1] bg-[#5FB3A1]/20 px-4 py-2.5 text-[14px] font-medium text-[#E6E8EB] transition-colors hover:bg-[#5FB3A1]/30"
          >
            Get started
          </Link>
        </section>

        {/* Bring your own AI provider */}
        <section className="flex flex-col rounded-xl border border-[#3A3F47] bg-[#25282D] p-7">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#7C9CBF]">
            Available · Bring your own provider
          </div>
          <h2 className="mt-2 text-xl font-semibold text-[#E6E8EB]">Bring Your Own AI</h2>
          <div className="mt-4 text-3xl font-semibold text-[#E6E8EB]">Provider cost</div>
          <p className="mt-2 text-[14px] leading-relaxed text-[#9AA1AB]">
            Configure local Ollama or your own API key. Provider terms and costs apply directly to
            your chosen provider — Pathloom does not host or pay for these model calls.
          </p>

          <ul className="mt-6 flex-1 space-y-3 text-[14px] text-[#E6E8EB]/90">
            {[
              'Local Ollama embeddings & LanceDB semantic search (available)',
              'Configurable model & base URL via environment variables',
              'Graph-aware AI explanations (Ollama, Gemini, OpenAI, or OpenAI-compatible)',
              'No Pathloom markup or account required',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#7C9CBF]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <Link
            to="/docs/ai-setup"
            className="mt-8 inline-flex items-center justify-center rounded-md border border-[#3A3F47] bg-[#2C3036] px-4 py-2.5 text-[14px] font-medium text-[#E6E8EB] transition-colors hover:border-[#525965]"
          >
            Read AI setup docs
          </Link>
        </section>

        {/* Hosted AI credits */}
        <section className="flex flex-col rounded-xl border border-[#3A3F47] bg-[#25282D]/70 p-7">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#C9A66B]">
            Coming soon · Not available yet
          </div>
          <h2 className="mt-2 text-xl font-semibold text-[#E6E8EB]">Hosted AI Credits</h2>
          <div className="mt-4 text-3xl font-semibold text-[#9AA1AB]">TBD</div>
          <p className="mt-2 text-[14px] leading-relaxed text-[#9AA1AB]">
            Optional paid convenience for developers who prefer Pathloom-hosted AI explanations
            without managing local models or provider keys.
          </p>

          <ul className="mt-6 flex-1 space-y-3 text-[14px] text-[#9AA1AB]">
            {[
              'Hosted inference backend not yet implemented',
              'Pricing and credit allowances not finalized',
              'Billing, checkout, and account metering unavailable',
              'Not required to use local Pathloom features',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C9A66B]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            disabled
            className="mt-8 inline-flex cursor-not-allowed items-center justify-center rounded-md border border-[#3A3F47] bg-[#2C3036]/60 px-4 py-2.5 text-[14px] font-medium text-[#9AA1AB]"
          >
            Not available yet
          </button>
        </section>
      </div>
    </div>
  );
}
