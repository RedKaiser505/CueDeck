import { Check, Merge, Search, UserMinus, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { clusterArtists, formatDuration } from '../../utils/analysis';

export function ArtistsView() {
  const { tracks, artists, stageOperation, stageOperationsBatch, setInspectedTrackId } = useWorkspace();
  const [filterMode, setFilterMode] = useState<'all' | 'fragmented' | 'unfollowed'>('all');
  const [query, setQuery] = useState('');
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [bulkTag, setBulkTag] = useState('');

  const clusters = useMemo(() => clusterArtists(tracks, artists), [tracks, artists]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clusters.filter((c) => {
      if (filterMode === 'fragmented' && !c.fragmented) return false;
      if (filterMode === 'unfollowed' && c.followed) return false;
      if (q && !c.canonicalName.toLowerCase().includes(q) && !c.rawVariants.some((v) => v.name.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });
  }, [clusters, filterMode, query]);

  const activeCluster = useMemo(
    () => filtered.find((c) => c.canonicalName === selectedArtistName) || filtered[0] || null,
    [filtered, selectedArtistName]
  );

  const activeTracks = useMemo(() => {
    if (!activeCluster) return [];
    const set = new Set(activeCluster.trackIds);
    return tracks.filter((t) => set.has(t.id));
  }, [activeCluster, tracks]);

  const stageMergeAllFragmented = () => {
    const fragmented = clusters.filter((c) => c.fragmented);
    const ops = fragmented.map((c) => ({
      category: 'merge_artist' as const,
      summary: `Normalize "${c.canonicalName}" (${c.rawVariants.length} label variant${c.rawVariants.length === 1 ? '' : 's'})`,
      detail: c.rawVariants.map((v) => v.name).join(', '),
      destructive: false,
      ytmSupported: 'local_only' as const,
      affectedIds: c.trackIds,
      before: c.rawVariants.map((v) => v.name).join(' · '),
      after: c.canonicalName,
      payload: { canonicalName: c.canonicalName, rawVariants: c.rawVariants.map((v) => v.name) },
    }));
    stageOperationsBatch(ops, `Staged normalization for ${ops.length} fragmented artists`);
  };

  const handleApplyTag = () => {
    const tag = bulkTag.trim().toLowerCase();
    if (!tag || !activeCluster) return;
    const ops = activeTracks.map((t) => {
      const nextTags = Array.from(new Set([...t.tags, tag]));
      return {
        category: 'update_tags' as const,
        summary: `Tag "${t.title}" with #${tag}`,
        detail: activeCluster.canonicalName,
        destructive: false,
        ytmSupported: 'local_only' as const,
        affectedIds: [t.id],
        before: t.tags.join(', ') || 'No tags',
        after: nextTags.join(', '),
        payload: { tags: nextTags },
      };
    });
    stageOperationsBatch(ops, `Staged #${tag} tag for ${activeCluster.canonicalName}`);
    setBulkTag('');
  };

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Left column: Artist list */}
      <div className="lg:w-[440px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232936] bg-[#11141B] flex flex-col max-h-[45vh] lg:max-h-full">
        <div className="p-4 border-b border-[#232936] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#F1F5F9]">Artists ({filtered.length})</h2>
            <button
              onClick={stageMergeAllFragmented}
              disabled={!clusters.some((c) => c.fragmented)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[11px] font-semibold text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Merge className="w-3 h-3" />
              <span>Normalize All</span>
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#667387] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search artist or alias (- Topic, VEVO)"
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9] placeholder-[#667387]"
            />
          </div>
          <div className="flex items-center gap-1">
            {(['all', 'fragmented', 'unfollowed'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setFilterMode(m)}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-medium capitalize cursor-pointer ${
                  filterMode === m ? 'bg-[#1C212C] text-[#F1F5F9]' : 'text-[#94A0B4] hover:text-[#F1F5F9]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1F2B]">
          {filtered.map((c) => {
            const active = activeCluster?.canonicalName === c.canonicalName;
            return (
              <button
                key={c.canonicalName}
                onClick={() => setSelectedArtistName(c.canonicalName)}
                className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                  active ? 'bg-[#1C212C]' : 'hover:bg-[#171B24]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#F1F5F9] truncate">{c.canonicalName}</span>
                  <span className="font-mono text-[11px] text-[#667387] tabular-nums shrink-0">
                    {c.trackIds.length} tracks
                  </span>
                </div>
                <div className="text-[11px] mt-0.5 flex items-center gap-1.5 truncate">
                  {c.fragmented ? (
                    <span className="text-[#F59E0B]">{c.rawVariants.length} label variant(s)</span>
                  ) : (
                    <span className="text-[#34D399]">Normalized</span>
                  )}
                  <span className="text-[#353F52]">·</span>
                  <span className={c.followed ? 'text-[#94A0B4]' : 'text-[#667387]'}>
                    {c.followed ? 'Subscribed' : 'Not subscribed'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right column: Artist detail & cleanup */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {!activeCluster ? (
          <div className="p-12 text-center text-[13px] text-[#667387]">Select an artist to inspect aliases and tracks.</div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#232936]">
              <div>
                <h2 className="font-display text-[22px] font-semibold text-[#F1F5F9]">{activeCluster.canonicalName}</h2>
                <p className="text-[12px] text-[#94A0B4] mt-1">
                  {activeCluster.trackIds.length} library items · {activeCluster.followed ? 'Subscribed on YouTube Music' : 'Not subscribed'}
                  {activeCluster.artistRecord?.channelId && (
                    <span className="font-mono text-[#667387] ml-2">{activeCluster.artistRecord.channelId}</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() =>
                    stageOperation({
                      category: 'toggle_artist_follow',
                      summary: `${activeCluster.followed ? 'Unsubscribe from' : 'Subscribe to'} ${activeCluster.canonicalName}`,
                      detail: activeCluster.artistRecord?.channelId
                        ? 'Synced via ytmusicapi subscribe/unsubscribe_artists.'
                        : 'Missing channelId — pull live library to resolve.',
                      destructive: activeCluster.followed,
                      ytmSupported: activeCluster.artistRecord?.channelId ? 'full' : 'partial',
                      affectedIds: [activeCluster.artistRecord?.id || activeCluster.canonicalName],
                      before: activeCluster.followed ? 'Subscribed' : 'Not subscribed',
                      after: activeCluster.followed ? 'Unsubscribed' : 'Subscribed',
                      payload: {
                        artistName: activeCluster.canonicalName,
                        channelId: activeCluster.artistRecord?.channelId,
                        followed: !activeCluster.followed,
                      },
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                >
                  {activeCluster.followed ? <UserMinus className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  <span>{activeCluster.followed ? 'Stage Unsubscribe' : 'Stage Subscribe'}</span>
                </button>
                {activeCluster.fragmented && (
                  <button
                    onClick={() =>
                      stageOperation({
                        category: 'merge_artist',
                        summary: `Normalize "${activeCluster.canonicalName}" aliases`,
                        detail: `Collapses ${activeCluster.rawVariants.map((v) => v.name).join(', ')}`,
                        destructive: false,
                        ytmSupported: 'local_only',
                        affectedIds: activeCluster.trackIds,
                        before: `${activeCluster.rawVariants.length} variants`,
                        after: activeCluster.canonicalName,
                        payload: {
                          canonicalName: activeCluster.canonicalName,
                          rawVariants: activeCluster.rawVariants.map((v) => v.name),
                        },
                      })
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <Merge className="w-3.5 h-3.5" />
                    <span>Stage Alias Merge</span>
                  </button>
                )}
              </div>
            </div>

            {/* Alias breakdown */}
            <section className="space-y-2.5">
              <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Detected Raw Artist Labels</h3>
              <div className="border border-[#232936] rounded-lg bg-[#11141B] divide-y divide-[#1A1F2B]">
                {activeCluster.rawVariants.map((v) => (
                  <div key={v.name} className="px-4 py-2.5 flex items-center justify-between text-[12px]">
                    <span className={v.name === activeCluster.canonicalName ? 'text-[#34D399]' : 'text-[#F59E0B]'}>
                      {v.name}
                    </span>
                    <span className="font-mono text-[#667387] tabular-nums">{v.count} track(s)</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Batch tag adder */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={bulkTag}
                onChange={(e) => setBulkTag(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleApplyTag()}
                placeholder="Add library tag to all tracks by this artist (e.g. synthpop)"
                className="flex-1 min-w-[240px] max-w-[380px] px-3 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9] placeholder-[#667387]"
              />
              <button
                onClick={handleApplyTag}
                disabled={!bulkTag.trim()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Stage Bulk Tag</span>
              </button>
            </div>

            {/* Artist tracks */}
            <section className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#232936] text-[12px] font-semibold text-[#F1F5F9]">
                Tracks in Workspace
              </div>
              <div className="divide-y divide-[#1A1F2B]">
                {activeTracks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setInspectedTrackId(t.id)}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[#171B24] text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] text-[#F1F5F9] truncate">{t.title}</div>
                      <div className="text-[11px] text-[#667387] truncate">
                        {t.album || 'Single'} · {t.year || '—'} · {t.mediaType.toUpperCase()}
                        {t.tags.length > 0 && ` · ${t.tags.join(', ')}`}
                      </div>
                    </div>
                    <span className="font-mono text-[12px] text-[#94A0B4] tabular-nums shrink-0">
                      {formatDuration(t.durationSec)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
