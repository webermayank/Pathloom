import {
  Activity,
  Braces,
  FolderGit2,
  GitBranch,
  LayoutDashboard,
  Network,
  Search,
} from 'lucide-react';
import type { JSX } from 'react';
import type { NavSection, OverviewResponse } from '../types.js';

interface SidebarProps {
  readonly activeSection: NavSection;
  readonly onSelectSection: (section: NavSection) => void;
  readonly overview: OverviewResponse | null;
}

const NAV_ITEMS: ReadonlyArray<{
  readonly id: NavSection;
  readonly label: string;
  readonly icon: typeof Network;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'graph', label: 'Dependency Graph', icon: Network },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'symbols', label: 'Symbols', icon: Braces },
  { id: 'analysis', label: 'Graph Analysis', icon: Activity },
];

export function Sidebar({ activeSection, onSelectSection, overview }: SidebarProps): JSX.Element {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-[#3A3F47] bg-[#25282D] lg:w-64">
      <div className="flex items-center gap-3 border-b border-[#3A3F47] px-5 py-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#3A3F47] bg-[#2C3036] text-[#5FB3A1]">
          <GitBranch className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold tracking-tight text-[#E6E8EB]">Pathloom</div>
          <div className="text-[11px] text-[#9AA1AB]">Local Graph Explorer</div>
        </div>
      </div>

      {overview && (
        <div className="mx-4 mt-4 rounded-lg border border-[#3A3F47] bg-[#2C3036] px-3.5 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#E6E8EB]">
            <FolderGit2 className="h-4 w-4 shrink-0 text-[#7C9CBF]" />
            <span className="truncate">{overview.repositoryName}</span>
          </div>
          <div
            className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-[#9AA1AB]"
            title={overview.repositoryRoot}
          >
            {overview.repositoryRoot}
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-1 px-3 py-5">
        <div className="px-3 pb-2 text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
          Explore
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={[
                'relative flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-[14px] font-medium transition-colors',
                active
                  ? 'bg-[#2C3036] text-[#E6E8EB]'
                  : 'text-[#9AA1AB] hover:bg-[#2C3036]/60 hover:text-[#E6E8EB]',
              ].join(' ')}
            >
              {active && (
                <span className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-r bg-[#5FB3A1]" />
              )}
              <Icon
                className="h-[18px] w-[18px] shrink-0"
                style={{ color: active ? '#5FB3A1' : '#8A94A6' }}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {overview && (
        <div className="border-t border-[#3A3F47] px-5 py-4">
          <div className="mb-3 text-[11px] font-medium uppercase tracking-wider text-[#9AA1AB]">
            Index Summary
          </div>
          <div className="space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#9AA1AB]">
                <span className="h-2 w-2 rounded-full bg-[#7C9CBF]" />
                Files
              </span>
              <span className="font-mono text-[12px] tabular-nums text-[#E6E8EB]">
                {overview.stats.fileNodes.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#9AA1AB]">
                <span className="h-2 w-2 rounded-full bg-[#A896B8]" />
                Symbols
              </span>
              <span className="font-mono text-[12px] tabular-nums text-[#E6E8EB]">
                {overview.stats.symbolNodes.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#9AA1AB]">
                <span className="h-2 w-2 rounded-full bg-[#8DB38B]" />
                Resolved edges
              </span>
              <span className="font-mono text-[12px] tabular-nums text-[#E6E8EB]">
                {overview.stats.totalEdges.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#9AA1AB]">
                <span className="h-2 w-2 rounded-full bg-[#C9A66B]" />
                Syntactic only
              </span>
              <span className="font-mono text-[12px] tabular-nums text-[#E6E8EB]">
                {overview.stats.unresolvedRelationshipsCount.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
