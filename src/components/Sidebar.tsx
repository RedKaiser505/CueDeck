import {
  ArrowLeftRight,
  Disc3,
  FileDiff,
  Filter,
  HeartHandshake,
  LayoutDashboard,
  ListMusic,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Redo2,
  Trash2,
  Undo2,
  Upload,
  Users,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { ViewId } from '../types/ytm';

interface NavItem {
  id: ViewId;
  label: string;
  icon: ComponentType<{ className?: string }>;
  count?: number;
}

export function Sidebar() {
  const {
    activeView,
    setActiveView,
    sidebarCollapsed,
    setSidebarCollapsed,
    audit,
    playlists,
    smartRules,
    enabledQueueCount,
    workspaceMode,
    bridge,
    canUndo,
    canRedo,
    undo,
    redo,
    setImportModalOpen,
  } = useWorkspace();

  const mainNav: NavItem[] = [
    { id: 'overview', label: 'Health Audit', icon: LayoutDashboard },
    { id: 'sync', label: 'Account Sync', icon: PlugZap },
  ];

  const cleanNav: NavItem[] = [
    { id: 'library', label: 'Library Cleaner', icon: Trash2, count: audit.unavailableCount + audit.duplicateExtraCount },
    { id: 'omv-atv', label: 'Video to Audio', icon: ArrowLeftRight, count: audit.omvUpgradeCount },
    { id: 'likes', label: 'Likes Sync', icon: HeartHandshake, count: audit.nonMusicLikedCount },
    { id: 'artists', label: 'Artists & Tags', icon: Users, count: audit.fragmentedArtistCount },
  ];

  const organizeNav: NavItem[] = [
    { id: 'playlists', label: 'Playlist Studio', icon: ListMusic, count: playlists.length },
    { id: 'smart-rules', label: 'Smart Rules', icon: Filter, count: smartRules.length },
    { id: 'queue', label: 'Review & Push', icon: FileDiff, count: enabledQueueCount },
  ];

  const renderGroup = (title: string, items: NavItem[]) => (
    <div className="mb-5">
      {!sidebarCollapsed && (
        <div className="px-3 mb-1.5 text-[11px] font-medium tracking-wide text-[#667387]">
          {title}
        </div>
      )}
      <div className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              title={sidebarCollapsed ? item.label : undefined}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1C212C] text-[#F1F5F9]'
                  : 'text-[#94A0B4] hover:text-[#F1F5F9] hover:bg-[#171B24]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? (item.id === 'queue' && enabledQueueCount > 0 ? 'text-[#E5484D]' : 'text-[#F1F5F9]') : 'text-[#667387]'
                }`}
              />
              {!sidebarCollapsed && (
                <>
                  <span className="flex-1 text-left truncate">{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        item.id === 'queue' ? 'text-[#E5484D] font-semibold' : 'text-[#667387]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <aside
      className={`${
        sidebarCollapsed ? 'w-[64px]' : 'w-[248px]'
      } shrink-0 h-full bg-[#11141B] border-r border-[#232936] flex flex-col transition-[width] duration-150 select-none`}
    >
      {/* Brand header */}
      <div className="h-14 px-3.5 border-b border-[#232936] flex items-center justify-between gap-2">
        <button
          onClick={() => setActiveView('overview')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <span className="w-7 h-7 rounded-md bg-[#E5484D] flex items-center justify-center shrink-0">
            <Disc3 className="w-4 h-4 text-white" />
          </span>
          {!sidebarCollapsed && (
            <span className="font-display text-[15px] font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap">
              CueDeck
            </span>
          )}
        </button>
        <button
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="p-1.5 rounded-md text-[#667387] hover:text-[#F1F5F9] hover:bg-[#171B24] transition-colors shrink-0 cursor-pointer"
        >
          {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2 py-4">
        {renderGroup('Workspace', mainNav)}
        {renderGroup('Cleanup Tools', cleanNav)}
        {renderGroup('Organize & Apply', organizeNav)}
      </nav>

      {/* Bottom controls */}
      <div className="border-t border-[#232936] p-2.5 space-y-2">
        {!sidebarCollapsed && (
          <button
            onClick={() => setActiveView('sync')}
            className="w-full px-2.5 py-2 rounded-md bg-[#171B24] hover:bg-[#1C212C] transition-colors text-left cursor-pointer"
          >
            <div className="text-[11px] font-medium text-[#667387]">
              {bridge.status === 'connected'
                ? 'Live Bridge Connected'
                : workspaceMode === 'imported'
                ? 'Imported Library'
                : 'Sandbox Mode'}
            </div>
            <div className="text-[12px] text-[#F1F5F9] truncate mt-0.5">
              {bridge.status === 'connected'
                ? bridge.accountName || 'YouTube Music'
                : workspaceMode === 'imported'
                ? `${audit.totalTracks} tracks loaded`
                : 'Connect account to push'}
            </div>
          </button>
        )}

        <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'gap-1.5'}`}>
          <button
            onClick={() => setImportModalOpen(true)}
            title="Import Takeout or JSON"
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border border-[#232936] text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] hover:bg-[#171B24] transition-colors cursor-pointer whitespace-nowrap ${
              sidebarCollapsed ? 'w-full' : 'flex-1'
            }`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            {!sidebarCollapsed && <span>Import</span>}
          </button>
          <button
            onClick={undo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-md border border-[#232936] text-[#94A0B4] hover:text-[#F1F5F9] hover:bg-[#171B24] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="p-1.5 rounded-md border border-[#232936] text-[#94A0B4] hover:text-[#F1F5F9] hover:bg-[#171B24] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
