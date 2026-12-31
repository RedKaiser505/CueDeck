import {
  ArrowRight,
  Download,
  History,
  PlugZap,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { findDuplicateClusters, findOmvAtvPairs } from '../../utils/analysis';

export function OverviewView() {
  const {
    audit,
    tracks,
    playlists,
    workspaceMode,
    bridge,
    setActiveView,
    setImportModalOpen,
    stageOperation,
    stageOperationsBatch,
    checkpoints,
    restoreCheckpoint,
    resetToSampleLibrary,
    enabledQueueCount,
  } = useWorkspace();

  const total = Math.max(1, audit.totalTracks);
  const composition = [
    { label: 'Audio-Only (ATV)', count: audit.atvCount, color: 'bg-[#34D399]', textColor: 'text-[#34D399]' },
    { label: 'Music Videos (OMV)', count: audit.omvCount, color: 'bg-[#F59E0B]', textColor: 'text-[#F59E0B]' },
    { label: 'UGC / Lyric / Live', count: audit.ugcCount, color: 'bg-[#818CF8]', textColor: 'text-[#A5B4FC]' },
    { label: 'Cloud Uploads', count: audit.uploadCount, color: 'bg-[#60A5FA]', textColor: 'text-[#60A5FA]' },
    { label: 'Non-Music Likes', count: audit.nonMusicCount, color: 'bg-[#F87171]', textColor: 'text-[#F87171]' },
  ];

  const auditRows = [
    {
      title: 'Unavailable, deleted & region-locked items',
      detail: 'Broken entries cluttering playlists and Liked Music.',
      count: audit.unavailableCount,
      tone: audit.unavailableCount > 0 ? 'text-[#F87171]' : 'text-[#34D399]',
      action: () => setActiveView('library', { tab: 'all', availability: 'unavailable' }),
      actionLabel: 'Inspect dead tracks',
    },
    {
      title: 'Duplicate songs across versions & uploads',
      detail: `${audit.duplicateClusters} matched clusters after stripping (Official Video), [Lyrics], and remaster noise.`,
      count: audit.duplicateExtraCount,
      tone: audit.duplicateExtraCount > 0 ? 'text-[#F59E0B]' : 'text-[#34D399]',
      action: () => setActiveView('library', { tab: 'duplicates' }),
      actionLabel: 'Resolve duplicates',
    },
    {
      title: 'Music videos with Audio-Only (ATV) upgrades',
      detail: 'Trim theatrical intros and normalize loudness by swapping OMVs to studio album masters.',
      count: audit.omvUpgradeCount,
      tone: audit.omvUpgradeCount > 0 ? 'text-[#F59E0B]' : 'text-[#34D399]',
      action: () => setActiveView('omv-atv'),
      actionLabel: 'Match OMV → ATV',
    },
    {
      title: 'Non-music YouTube likes polluting Liked Music',
      detail: 'Podcasts, tutorials, reviews, and gaming videos pulled in from regular YouTube thumbs-up.',
      count: audit.nonMusicLikedCount,
      tone: audit.nonMusicLikedCount > 0 ? 'text-[#F87171]' : 'text-[#34D399]',
      action: () => setActiveView('likes'),
      actionLabel: 'Untangle likes',
    },
    {
      title: 'Fragmented artist labels',
      detail: 'Entries split across "- Topic", "VEVO", or featuring suffixes.',
      count: audit.fragmentedArtistCount,
      tone: audit.fragmentedArtistCount > 0 ? 'text-[#60A5FA]' : 'text-[#34D399]',
      action: () => setActiveView('artists'),
      actionLabel: 'Normalize artists',
    },
    {
      title: 'Unorganized library orphans',
      detail: 'Available songs saved to your library that do not belong to any user playlist.',
      count: audit.orphanLibraryCount,
      tone: audit.orphanLibraryCount > 0 ? 'text-[#94A3B8]' : 'text-[#34D399]',
      action: () => setActiveView('library', { tab: 'all', onlyOrphans: true }),
      actionLabel: 'Browse orphans',
    },
  ];

  const handleStageUnavailable = () => {
    const dead = tracks.filter((t) => t.availability !== 'available');
    if (dead.length === 0) return;
    stageOperation({
      category: 'delete_track',
      summary: `Remove ${dead.length} unavailable / deleted tracks`,
      detail: 'Clears dead, private, and region-locked tracks from library and playlists.',
      destructive: true,
      ytmSupported: 'full',
      affectedIds: dead.map((t) => t.id),
      before: `${dead.length} broken entries present`,
      after: '0 unavailable entries',
      payload: { feedbackTokens: dead.map((t) => t.feedbackToken).filter(Boolean) },
    });
  };

  const handleStageAllDupes = () => {
    const clusters = findDuplicateClusters(tracks, 'prefer_atv');
    const ops = clusters.map((c) => ({
      category: 'delete_track' as const,
      summary: `Remove ${c.removeIds.length} duplicate(s) of "${c.normalizedTitle}"`,
      detail: `Keeping best match for ${c.canonicalArtist} (preferring ATV).`,
      destructive: true,
      ytmSupported: 'full' as const,
      affectedIds: c.removeIds,
      before: `${c.tracks.length} copies`,
      after: '1 canonical copy kept',
      payload: { keepId: c.keepId },
    }));
    stageOperationsBatch(ops, `Staged ${ops.length} duplicate cleanup rules`);
  };

  const handleStageExactOmv = () => {
    const pairs = findOmvAtvPairs(tracks).filter((t) => t.atvCandidate?.confidence === 'exact');
    const ops = pairs.map((t) => ({
      category: 'swap_omv_to_atv' as const,
      summary: `Swap "${t.title}" to Audio-Only`,
      detail: `${t.canonicalArtist} · ${t.atvCandidate!.note}`,
      destructive: false,
      ytmSupported: 'full' as const,
      affectedIds: [t.id],
      before: `OMV (${t.id})`,
      after: `ATV (${t.atvCandidate!.id})`,
      payload: { oldId: t.id, newId: t.atvCandidate!.id, removeOld: true },
    }));
    stageOperationsBatch(ops, `Staged ${ops.length} exact OMV → ATV swaps`);
  };

  const handleStageHistoryWipe = () => {
    const hist = tracks.filter((t) => t.source === 'history');
    if (hist.length === 0) return;
    stageOperation({
      category: 'clear_history',
      summary: `Wipe ${hist.length} listening history items`,
      detail: 'Equivalent to ytm_deleter history cleanup via remove_history_items.',
      destructive: true,
      ytmSupported: 'full',
      affectedIds: hist.map((t) => t.id),
      before: `${hist.length} history records`,
      after: 'History cleared',
      payload: { feedbackTokens: hist.map((t) => t.feedbackToken).filter(Boolean) },
    });
  };

  return (
    <div className="p-6 max-w-[1360px] mx-auto space-y-6">
      {/* Live vs Sandbox context banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#232936]">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#F1F5F9]">
            Library Health &amp; Cleanup Overview
          </h2>
          <p className="text-[13px] text-[#94A0B4] mt-1">
            {bridge.status === 'connected'
              ? `Connected live to ${bridge.accountName || 'YouTube Music'} · Ready to pull and push real account updates.`
              : workspaceMode === 'imported'
              ? 'Working on your imported library snapshot. Connect the local bridge anytime to push edits directly to YouTube Music.'
              : 'Viewing sample sandbox library with typical YouTube Music clutter. Connect your real account to clean it directly.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setImportModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#232936] bg-[#11141B] hover:bg-[#171B24] text-[12px] font-medium text-[#F1F5F9] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Takeout</span>
          </button>
          <button
            onClick={() => setActiveView('sync')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>{bridge.status === 'connected' ? 'Manage Live Sync' : 'Connect Real Account'}</span>
          </button>
        </div>
      </div>

      {/* Concise KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 border border-[#232936] rounded-lg bg-[#11141B] divide-y md:divide-y-0 md:divide-x divide-[#232936]">
        {[
          { label: 'Total Items', value: audit.totalTracks },
          { label: 'Playlists', value: playlists.length },
          { label: 'Audio-Only (ATV)', value: audit.atvCount },
          { label: 'OMV Upgrades', value: audit.omvUpgradeCount },
          { label: 'Cloud Uploads', value: audit.uploadCount },
          { label: 'Staged Changes', value: enabledQueueCount, highlight: enabledQueueCount > 0 },
        ].map((stat) => (
          <div key={stat.label} className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-[#667387] whitespace-nowrap">{stat.label}</div>
            <div
              className={`font-mono text-[22px] font-semibold tabular-nums mt-1 ${
                stat.highlight ? 'text-[#E5484D]' : 'text-[#F1F5F9]'
              }`}
            >
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Library Composition bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Media Composition</h3>
          <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#94A0B4]">
            {composition.map((seg) => (
              <span key={seg.label} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className={`w-2 h-2 rounded-xs ${seg.color}`} aria-hidden="true" />
                <span>{seg.label}</span>
                <span className="font-mono tabular-nums text-[#F1F5F9]">{seg.count}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="h-2.5 w-full rounded-sm overflow-hidden bg-[#171B24] flex">
          {composition.map((seg) => {
            const pct = (seg.count / total) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={seg.label}
                style={{ width: `${pct}%` }}
                className={`${seg.color} transition-all duration-300`}
                title={`${seg.label}: ${seg.count} (${pct.toFixed(1)}%)`}
              />
            );
          })}
        </div>
      </div>

      {/* Main split: Actionable Health Audit + Quick Staging Presets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Actionable Audit Findings</h3>
            <span className="text-[12px] text-[#667387]">Click any row to open fixer</span>
          </div>
          <div className="divide-y divide-[#232936]">
            {auditRows.map((row) => (
              <button
                key={row.title}
                onClick={row.action}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[#171B24] transition-colors text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9] truncate">{row.title}</div>
                  <div className="text-[12px] text-[#667387] mt-0.5 truncate">{row.detail}</div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className={`font-mono text-[16px] font-semibold tabular-nums ${row.tone}`}>
                    {row.count}
                  </span>
                  <span className="hidden sm:flex items-center gap-1 text-[12px] font-medium text-[#94A0B4] whitespace-nowrap">
                    {row.actionLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <div className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#232936]">
              <h3 className="text-[13px] font-semibold text-[#F1F5F9]">One-Click Stage Presets</h3>
            </div>
            <div className="divide-y divide-[#232936]">
              <button
                onClick={handleStageUnavailable}
                disabled={audit.unavailableCount === 0}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#171B24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9]">Purge dead &amp; region-locked</div>
                  <div className="text-[11px] text-[#667387]">Stage removal across all playlists</div>
                </div>
                <Trash2 className="w-4 h-4 text-[#F87171] shrink-0" />
              </button>
              <button
                onClick={handleStageAllDupes}
                disabled={audit.duplicateExtraCount === 0}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#171B24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9]">Dedupe keeping Audio-Only</div>
                  <div className="text-[11px] text-[#667387]">Stage {audit.duplicateExtraCount} redundant copies</div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#94A0B4] shrink-0" />
              </button>
              <button
                onClick={handleStageExactOmv}
                disabled={audit.omvUpgradeCount === 0}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#171B24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9]">Upgrade exact OMV → ATV</div>
                  <div className="text-[11px] text-[#667387]">High-confidence studio masters only</div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#34D399] shrink-0" />
              </button>
              <button
                onClick={handleStageHistoryWipe}
                disabled={audit.historyCount === 0}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#171B24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9]">Wipe listening history</div>
                  <div className="text-[11px] text-[#667387]">ytm_deleter history reset ({audit.historyCount})</div>
                </div>
                <History className="w-4 h-4 text-[#94A0B4] shrink-0" />
              </button>
            </div>
          </div>

          <div className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between">
              <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Recent Checkpoints</h3>
              <button
                onClick={resetToSampleLibrary}
                className="flex items-center gap-1 text-[11px] text-[#667387] hover:text-[#F1F5F9] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <div className="divide-y divide-[#232936] max-h-[210px] overflow-y-auto">
              {[...checkpoints].reverse().slice(0, 5).map((chk, idx) => (
                <div key={chk.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#F1F5F9] truncate">{chk.label}</div>
                    <div className="font-mono text-[11px] text-[#667387] tabular-nums">
                      {chk.data.tracks.length} tracks · {new Date(chk.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  {idx > 0 && (
                    <button
                      onClick={() => restoreCheckpoint(chk.id)}
                      className="text-[11px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] shrink-0 cursor-pointer"
                    >
                      Restore
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => setActiveView('queue')}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md border border-[#232936] bg-[#11141B] hover:bg-[#171B24] text-[12px] font-medium text-[#F1F5F9] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Open Diff Queue &amp; Scripts ({enabledQueueCount})</span>
          </button>
        </section>
      </div>
    </div>
  );
}
