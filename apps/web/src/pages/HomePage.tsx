import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight } from 'lucide-react';
import { useRef, type JSX } from 'react';
import { HeroGraphEmblem } from '../components/HeroGraphEmblem.js';
import { IllustrativeGraph } from '../components/IllustrativeGraph.js';
import { PathloomThread, ThreadConnector } from '../components/PathloomThread.js';
import { Link } from '../router.js';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export function HomePage(): JSX.Element {
  const pageRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // 1. Hero: single restrained entrance composition
        gsap.from('.pl-hero-enter', {
          y: 18,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });

        // 2. Problem section: thin hairline rows draw inward instead of card fade-ups
        gsap.from('.pl-problem-row', {
          x: -14,
          opacity: 0,
          duration: 0.55,
          stagger: 0.1,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.pl-problem-list',
            start: 'top 80%',
            once: true,
          },
        });

        // 3. Graph explorer demo: one composed reveal moment
        gsap.from('.pl-graph-anchor', {
          y: 22,
          opacity: 0,
          duration: 0.7,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.pl-graph-anchor',
            start: 'top 82%',
            once: true,
          },
        });

        // 4. How Pathloom works: rail draws left-to-right, then milestone dots settle
        const railTl = gsap.timeline({
          scrollTrigger: {
            trigger: '.pl-steps-rail',
            start: 'top 82%',
            once: true,
          },
        });
        railTl
          .from('.pl-rail-line', {
            scaleX: 0,
            transformOrigin: 'left center',
            duration: 0.75,
            ease: 'power2.inOut',
            clearProps: 'transform',
          })
          .from(
            '.pl-rail-dot',
            {
              scale: 0,
              duration: 0.35,
              stagger: 0.12,
              ease: 'back.out(1.6)',
              clearProps: 'transform',
            },
            '-=0.45',
          );

        // 5. Final CTA: quiet concluding settle
        gsap.from('.pl-closing-cta', {
          opacity: 0,
          y: 12,
          duration: 0.6,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.pl-closing-cta',
            start: 'top 88%',
            once: true,
          },
        });
      });

      return () => mm.revert();
    },
    { scope: pageRef },
  );

  return (
    <div ref={pageRef} className="relative overflow-hidden bg-[var(--pl-canvas)]">
      <PathloomThread />

      {/* 1. Hero — two-line display headline + floating transparent SVG logo graph */}
      <section className="relative z-10 flex min-h-[calc(100vh-88px)] items-center">
        <div className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-14 px-5 py-16 sm:px-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.95fr)] lg:gap-10 lg:py-20">
          <div>
            <h1 className="pl-hero-enter text-[clamp(2.85rem,6.1vw,5.25rem)] font-bold leading-[1.03] tracking-[-0.04em] text-[var(--pl-text)]">
              <span className="lg:whitespace-nowrap">See how code</span>
              <br />
              <span className="text-[var(--pl-amber)]">connects.</span>
            </h1>

            <p className="pl-hero-enter mt-6 max-w-[44ch] text-[17px] leading-relaxed text-[var(--pl-text-muted)] sm:text-[19px]">
              Local-first code intelligence for TypeScript &amp; JavaScript.
            </p>

            <div className="pl-hero-enter mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                to="/docs/getting-started"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--pl-accent)] px-5 py-3 text-[15px] font-semibold text-[#07131A] transition-opacity duration-150 hover:opacity-90 active:scale-[0.98]"
              >
                Get started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/#graph-explorer"
                className="inline-flex items-center rounded-xl border border-[var(--pl-accent)]/45 bg-transparent px-5 py-3 text-[15px] font-medium text-[var(--pl-text)] transition-colors duration-150 hover:border-[var(--pl-accent)] hover:bg-[var(--pl-surface)]"
              >
                Explore graph
              </Link>
              <a
                href="https://www.npmjs.com/package/@pathloom/cli"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-2 font-mono text-[13px] text-[var(--pl-text-muted)] underline-offset-4 transition-colors duration-150 hover:text-[var(--pl-text)] hover:underline"
              >
                @pathloom/cli
              </a>
            </div>
          </div>

          <div className="pl-hero-enter w-full">
            <HeroGraphEmblem />
          </div>
        </div>
      </section>

      <ThreadConnector />

      {/* 2. The problem — asymmetric editorial split */}
      <section className="relative z-10 bg-transparent py-20 sm:py-24">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-16">
          <div>
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-[#EDEDEF] sm:text-4xl">
              Relationships scatter fast once a repo grows.
            </h2>
            <p className="mt-4 max-w-[46ch] text-[16px] leading-relaxed text-[#9299A3]">
              Understanding unfamiliar code means jumping across imports, re-exports, and callers
              just to answer basic questions before editing a single function.
            </p>
          </div>

          <div className="pl-problem-list divide-y divide-[#22252A] border-y border-[#22252A]">
            <div className="pl-problem-row py-6">
              <h3 className="text-[17px] font-medium text-[#EDEDEF]">
                Tracing callers across files by hand
              </h3>
              <p className="mt-2 max-w-[58ch] text-[15px] leading-relaxed text-[#9299A3]">
                Plain text search finds matching strings, not whether a symbol is actually imported,
                called, or re-exported from another module.
              </p>
            </div>
            <div className="pl-problem-row py-6">
              <h3 className="text-[17px] font-medium text-[#EDEDEF]">
                Hidden circular dependencies
              </h3>
              <p className="mt-2 max-w-[58ch] text-[15px] leading-relaxed text-[#9299A3]">
                Import cycles and tightly coupled modules grow quietly until a refactor or build
                order change breaks something unexpected.
              </p>
            </div>
            <div className="pl-problem-row py-6">
              <h3 className="text-[17px] font-medium text-[#EDEDEF]">
                Losing your place while inspecting
              </h3>
              <p className="mt-2 max-w-[58ch] text-[15px] leading-relaxed text-[#9299A3]">
                You need a function’s direct connections and real source lines in one view — without
                uploading your repository to a remote service.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Prominent graph visual anchor */}
      <section
        id="graph-explorer"
        className="relative z-10 border-y border-[#1A1D22] bg-[#0A0B0D]/72 py-20 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-[#EDEDEF] sm:text-4xl">
              Explore outward from any node.
            </h2>
            <p className="mt-3 max-w-[58ch] text-[16px] leading-relaxed text-[#9299A3]">
              Start from a focused overview, click a file or function to reveal connected
              relationships in place, inspect source lines, and step back whenever you need.
            </p>
          </div>

          <div className="pl-graph-anchor">
            <IllustrativeGraph />
          </div>

          <p className="mt-4 max-w-[74ch] text-[13px] leading-relaxed text-[#9299A3]">
            This preview is a simplified illustrative diagram of real modules inside the Pathloom
            repository. Run the dashboard command locally to launch the full React Flow graph
            explorer over your own indexed repository.
          </p>
        </div>
      </section>

      <ThreadConnector flip />

      {/* 4. How Pathloom works — linear rail sequence */}
      <section className="relative z-10 bg-transparent py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-[#EDEDEF] sm:text-4xl">
              How Pathloom works
            </h2>
            <p className="mt-3 text-[16px] leading-relaxed text-[#9299A3]">
              Three local steps turn a repository into a navigable structural model.
            </p>
          </div>

          <div className="pl-steps-rail relative mt-14 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
            <div
              aria-hidden="true"
              className="pl-rail-line absolute left-0 right-0 top-[7px] hidden h-px bg-gradient-to-r from-[#5FB3A1]/70 via-[#7C9CBF]/60 to-[#8DB38B]/70 md:block"
            />
            <div>
              <div className="pl-rail-dot relative mb-5 h-3.5 w-3.5 rounded-full border-2 border-[#000000] bg-[#5FB3A1]" />
              <h3 className="text-[18px] font-semibold text-[#EDEDEF]">Local indexing</h3>
              <p className="mt-2.5 max-w-[36ch] text-[15px] leading-relaxed text-[#9299A3]">
                Scan TypeScript, TSX, and JavaScript files respecting{' '}
                <code className="font-mono text-[13px] text-[#EDEDEF]">.gitignore</code>. Store
                SHA-256 hashes and metadata inside{' '}
                <code className="font-mono text-[13px] text-[#EDEDEF]">.pathloom/index.sqlite</code>
                .
              </p>
            </div>
            <div>
              <div className="pl-rail-dot relative mb-5 h-3.5 w-3.5 rounded-full border-2 border-[#000000] bg-[#7C9CBF]" />
              <h3 className="text-[18px] font-semibold text-[#EDEDEF]">Structural graph</h3>
              <p className="mt-2.5 max-w-[36ch] text-[15px] leading-relaxed text-[#9299A3]">
                Parse ASTs with Tree-sitter to extract symbols, imports, exports, calls, and
                inheritance. Keep unresolved syntactic references honest rather than inventing
                targets.
              </p>
            </div>
            <div>
              <div className="pl-rail-dot relative mb-5 h-3.5 w-3.5 rounded-full border-2 border-[#000000] bg-[#8DB38B]" />
              <h3 className="text-[18px] font-semibold text-[#EDEDEF]">Visual exploration</h3>
              <p className="mt-2.5 max-w-[36ch] text-[15px] leading-relaxed text-[#9299A3]">
                Search with SQLite FTS5, inspect dependency cycles from the CLI, or click through
                neighborhoods and source previews in the local dashboard.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Without AI vs optional AI */}
      <section className="relative z-10 border-t border-[#1A1D22] bg-[#0A0B0D]/72 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-[#EDEDEF] sm:text-4xl">
              Deterministic structure first. AI when you want it.
            </h2>
            <p className="mt-3 max-w-[58ch] text-[16px] leading-relaxed text-[#9299A3]">
              Pathloom complements editors and coding agents by giving you an inspectable map of
              your repository.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-10 border-t border-[#22252A] pt-10 md:grid-cols-2 md:gap-16">
            <div>
              <h3 className="text-[18px] font-semibold text-[#EDEDEF]">
                Works today without an LLM
              </h3>
              <ul className="mt-5 space-y-3 text-[15px] leading-relaxed text-[#9299A3]">
                <li>Repository scanning with nested .gitignore and credential exclusions</li>
                <li>Tree-sitter symbol, import, export, call, and heritage extraction</li>
                <li>Incremental SQLite indexing keyed by SHA-256 content hashes</li>
                <li>Dependency graph traversal, cycle detection, and shortest paths</li>
                <li>Offline SQLite FTS5 keyword search and local graph explorer UI</li>
              </ul>
            </div>
            <div className="border-t border-[#22252A] pt-10 md:border-l md:border-t-0 md:pl-16 md:pt-0">
              <h3 className="text-[18px] font-semibold text-[#EDEDEF]">What optional AI adds</h3>
              <ul className="mt-5 space-y-3 text-[15px] leading-relaxed text-[#9299A3]">
                <li>
                  Local Ollama embeddings and LanceDB semantic search{' '}
                  <span className="text-[#8DB38B]">(available today)</span>
                </li>
                <li>
                  Graph-aware code explanations using Ollama, Gemini, OpenAI, or OpenAI-compatible{' '}
                  <span className="text-[#8DB38B]">(available today)</span>
                </li>
                <li>
                  Hybrid FTS5 + vector search and repository Q&amp;A{' '}
                  <span className="text-[#C9A66B]">(planned)</span>
                </li>
                <li>
                  Optional hosted AI credits and accounts{' '}
                  <span className="text-[#C9A66B]">(coming soon)</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <ThreadConnector />

      {/* 6. Open editorial closing CTA */}
      <section className="relative z-10 bg-transparent py-24 sm:py-28">
        <div className="pl-closing-cta mx-auto max-w-6xl px-5 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-[#EDEDEF] sm:text-4xl">
              Start mapping your codebase locally.
            </h2>
            <p className="mt-4 max-w-[56ch] text-[16px] leading-relaxed text-[#9299A3]">
              Follow the setup guide to scan, index, and explore your first repository in a few
              minutes. No Pathloom account required.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/docs/getting-started"
                className="pl-glass-cta inline-flex items-center gap-2 rounded-xl px-5 py-3 text-[15px] font-medium text-[#F4F7F6] transition-all duration-150 active:scale-[0.98]"
              >
                Get started
                <ArrowRight className="h-4 w-4 text-[#A8EBDD]" />
              </Link>
              <Link
                to="/pricing"
                className="inline-flex items-center rounded-xl border border-[#2C3036] bg-[#0A0B0D] px-5 py-3 text-[15px] font-medium text-[#EDEDEF] transition-colors duration-150 hover:border-[#5FB3A1]/60"
              >
                View pricing
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
