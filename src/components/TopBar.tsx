import { ArrowUpRight, Command, Search } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { ViewId } from '../types/ytm';

const VIEW_TITLES: Record<ViewId, { section: string; title: string }> = {
  overview: { section: 'Workspace', title: 'Health Audit' },
  sync: { section: 'Workspace', title: 'Account Sync' },
  library: { section: 'Cleanup', title: 'Library & Bulk Cleaner' },
  'omv-atv': { section: 'Cleanup', title: 'Video to Audio Matcher' },
  likes: { section: 'Cleanup', title: 'YouTube vs. Music Likes' },
  artists: { section: 'Cleanup', title: 'Artists & Taxonomy' },
  playlists: { section: 'Organize', title: 'Playlist Studio' },
  'smart-rules': { section: 'Organize', title: 'Smart Rules' },
  queue: { section: 'Apply', title: 'Review Diff & Push' },
};

export function TopBar() {
  const {
    activeView,
    setActiveView,
    enabledQueueCount,
    setCommandPaletteOpen,
    bridge,
    workspaceMode,
  } = useWorkspace();

  const meta = VIEW_TITLES[activeView];

  return (
    <header className="h-14 px-6 border-b border-[#232936] bg-[#0B0D11] flex items-center justify-between gap-6 shrink-0">
      {/* Zone 1: Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0 whitespace-nowrap">
        <span className="text-[13px] text-[#667387]">{meta.section}</span>
        <span className="text-[#353F52]" aria-hidden="true">/</span>
        <h1 className="font-display text-[15px] font-semibold tracking-tight text-[#F1F5F9] truncate">
          {meta.title}
        </h1>
      </div>

      {/* Zone 2: Command palette trigger */}
      <button
        onClick={() => setCommandPaletteOpen(true)}
        className="hidden md:flex items-center gap-2.5 w-[320px] px-3 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[13px] text-[#667387] hover:text-[#94A0B4] hover:border-[#2F3748] transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Search className="w-3.5 h-3.5 shrink-0" />
        <span className="flex-1 text-left truncate">Search tracks, playlists, or commands</span>
        <span className="flex items-center gap-0.5 font-mono text-[11px] text-[#667387]">
          <Command className="w-3 h-3" />K
        </span>
      </button>

      {/* Zone 3: Sync shortcut + Primary action */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={() => setActiveView('sync')}
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>
            {bridge.status === 'connected'
              ? 'Live Account'
              : workspaceMode === 'imported'
              ? 'Imported Data'
              : 'Sandbox'}
          </span>
          <span aria-hidden="true" className="text-[#353F52]">·</span>
          <span className={bridge.status === 'connected' ? 'text-[#34D399]' : 'text-[#F59E0B]'}>
            {bridge.status === 'connected' ? 'Ready' : 'Connect'}
          </span>
        </button>

        <button
          onClick={() => setActiveView('queue')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            enabledQueueCount > 0
              ? 'bg-[#E5484D] hover:bg-[#F2555A] text-white'
              : 'bg-[#171B24] hover:bg-[#1C212C] text-[#F1F5F9] border border-[#232936]'
          }`}
        >
          <span>Review &amp; Push</span>
          <span className="font-mono tabular-nums opacity-90">({enabledQueueCount})</span>
          {enabledQueueCount > 0 && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
        </button>
      </div>
    </header>
  );
}
