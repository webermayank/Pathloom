import { AlertTriangle, ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import type { JSX } from 'react';
import { DOC_PAGES, findDocPage, type DocPageData, type DocStatus } from '../docs/docsData.js';
import { Link } from '../router.js';

const GROUPS: readonly DocPageData['group'][] = [
  'Start',
  'Using Pathloom',
  'Reference',
  'Contributors',
];

function StatusBadge({ status }: { readonly status: DocStatus }): JSX.Element {
  const colorClass =
    status === 'Implemented'
      ? 'border-[#8DB38B]/40 bg-[#8DB38B]/10 text-[#8DB38B]'
      : status === 'Optional'
        ? 'border-[#7C9CBF]/40 bg-[#7C9CBF]/10 text-[#7C9CBF]'
        : 'border-[#C9A66B]/40 bg-[#C9A66B]/10 text-[#C9A66B]';

  return (
    <span className={`rounded border px-2 py-0.5 text-[11px] font-medium ${colorClass}`}>
      {status}
    </span>
  );
}

export function DocsPage({ slug }: { readonly slug?: string }): JSX.Element {
  const activePage = slug ? findDocPage(slug) : undefined;

  if (slug && !activePage) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-20 text-center sm:px-6">
        <h1 className="text-2xl font-semibold text-[#EDEDEF]">Documentation page not found</h1>
        <p className="mt-2 text-[15px] text-[#9299A3]">
          We could not find a guide for <code className="font-mono text-[#EDEDEF]">{slug}</code>.
        </p>
        <Link
          to="/docs"
          className="mt-6 inline-flex items-center gap-2 rounded-md border border-[#5FB3A1] bg-[#5FB3A1]/15 px-4 py-2 text-[14px] font-medium text-[#EDEDEF]"
        >
          Back to Docs
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 py-12 sm:px-6 md:grid-cols-[240px_1fr]">
      <aside aria-label="Documentation navigation" className="md:sticky md:top-24 md:self-start">
        <div className="mb-4 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#9299A3]">
          <BookOpen className="h-3.5 w-3.5 text-[#5FB3A1]" />
          Documentation
        </div>
        <nav className="space-y-5">
          <div>
            <Link
              to="/docs"
              className={[
                'block rounded-md px-3 py-1.5 text-[14px] font-medium transition-colors',
                !activePage
                  ? 'border-l-2 border-[#5FB3A1] bg-[#111316] text-[#EDEDEF]'
                  : 'text-[#9299A3] hover:bg-[#111316]/70 hover:text-[#EDEDEF]',
              ].join(' ')}
            >
              Docs Home
            </Link>
          </div>
          {GROUPS.map((group) => {
            const pages = DOC_PAGES.filter((p) => p.group === group);
            if (pages.length === 0) return null;
            return (
              <div key={group}>
                <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-[#6E7582]">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {pages.map((page) => {
                    const active = activePage?.slug === page.slug;
                    return (
                      <Link
                        key={page.slug}
                        to={`/docs/${page.slug}`}
                        className={[
                          'block rounded-md px-3 py-1.5 text-[14px] font-medium transition-colors',
                          active
                            ? 'border-l-2 border-[#5FB3A1] bg-[#111316] text-[#EDEDEF]'
                            : 'text-[#9299A3] hover:bg-[#111316]/70 hover:text-[#EDEDEF]',
                        ].join(' ')}
                      >
                        {page.title}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <article className="min-w-0">
        {!activePage ? <DocsIndex /> : <DocArticle page={activePage} />}
      </article>
    </div>
  );
}

function DocsIndex(): JSX.Element {
  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-[#EDEDEF]">Pathloom Docs</h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-[#9299A3]">
          End-user guides for installing and running Pathloom on your own repository. Monorepo
          development commands live separately under{' '}
          <Link to="/docs/contributing" className="text-[#5FB3A1] hover:underline">
            Contributing
          </Link>
          .
        </p>
      </div>

      {GROUPS.map((group) => {
        const pages = DOC_PAGES.filter((p) => p.group === group);
        return (
          <section key={group}>
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-[#9299A3]">
              {group}
            </h2>
            <div className="divide-y divide-[#22252A] border-y border-[#22252A]">
              {pages.map((page) => (
                <Link
                  key={page.slug}
                  to={`/docs/${page.slug}`}
                  className="group flex items-start justify-between gap-4 py-4 transition-colors hover:bg-[#0A0B0D]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[16px] font-semibold text-[#EDEDEF] group-hover:text-[#5FB3A1]">
                        {page.title}
                      </span>
                      {page.status && <StatusBadge status={page.status} />}
                    </div>
                    <p className="mt-1 text-[14px] leading-relaxed text-[#9299A3]">
                      {page.summary}
                    </p>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#6E7582] group-hover:text-[#5FB3A1]" />
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function DocArticle({ page }: { readonly page: DocPageData }): JSX.Element {
  const index = DOC_PAGES.findIndex((p) => p.slug === page.slug);
  const nextPage = index >= 0 ? DOC_PAGES[index + 1] : undefined;

  return (
    <div className="space-y-9">
      <div className="border-b border-[#22252A] pb-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl font-semibold tracking-tight text-[#EDEDEF]">{page.title}</h1>
          {page.status && <StatusBadge status={page.status} />}
        </div>
        <p className="mt-3 max-w-[68ch] text-[16px] leading-relaxed text-[#9299A3]">
          {page.summary}
        </p>
      </div>

      {page.sections.map((section) => (
        <section key={section.heading} className="space-y-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold text-[#EDEDEF]">{section.heading}</h2>
            {section.badge && <StatusBadge status={section.badge} />}
          </div>
          {section.warning && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#C9A66B]/45 bg-[#C9A66B]/10 px-4 py-3 text-[14px] leading-relaxed text-[#F2E6CE]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C9A66B]" />
              <span>{section.warning}</span>
            </div>
          )}
          {section.body?.map((paragraph, i) => (
            <p key={i} className="max-w-[70ch] text-[15px] leading-relaxed text-[#D7DBE0]">
              {paragraph}
            </p>
          ))}
          {section.bullets && (
            <ul className="max-w-[70ch] list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-[#D7DBE0]">
              {section.bullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {section.table && (
            <div className="overflow-x-auto rounded-lg border border-[#22252A] bg-[#0A0B0D]">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead className="border-b border-[#22252A] bg-[#111316] text-[11px] font-semibold uppercase tracking-wider text-[#9299A3]">
                  <tr>
                    {section.table.headers.map((header) => (
                      <th key={header} className="px-4 py-3">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2126]">
                  {section.table.rows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="align-top">
                      {row.map((cell, cellIdx) => (
                        <td
                          key={cellIdx}
                          className={[
                            'px-4 py-3 leading-relaxed',
                            cellIdx === 0
                              ? 'font-mono text-[12px] text-[#EDEDEF]'
                              : 'text-[#C6CCD4]',
                          ].join(' ')}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {section.code && (
            <pre className="overflow-x-auto rounded-lg border border-[#22252A] bg-[#0A0B0D] p-4 font-mono text-[13px] leading-relaxed text-[#EDEDEF]">
              <code>{section.code}</code>
            </pre>
          )}
          {section.note && (
            <div className="rounded-lg border border-[#5FB3A1]/30 bg-[#5FB3A1]/8 px-4 py-3 text-[14px] leading-relaxed text-[#D7DBE0]">
              {section.note}
            </div>
          )}
        </section>
      ))}

      {nextPage && (
        <div className="border-t border-[#22252A] pt-6">
          <Link
            to={`/docs/${nextPage.slug}`}
            className="inline-flex items-center gap-2 rounded-md border border-[#2C3036] bg-[#0A0B0D] px-4 py-2.5 text-[14px] font-medium text-[#EDEDEF] transition-colors hover:border-[#5FB3A1]"
          >
            Next: {nextPage.title}
            <ArrowRight className="h-4 w-4 text-[#5FB3A1]" />
          </Link>
        </div>
      )}
    </div>
  );
}
