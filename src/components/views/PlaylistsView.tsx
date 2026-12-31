import {
  ArrowDownUp,
  CopyCheck,
  GitCompare,
  Layers,
  Merge,
  Plus,
  Scissors,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  artistSpacedShuffle,
  diffPlaylists,
  formatDuration,
  getMediaTypeLabel,
  normalizeTitleForMatch,
  sortPlaylistTracks,
  splitPlaylistPreview,
  type PlaylistSortKey,
  type SplitMode,
} from '../../utils/analysis';

type StudioTab = 'editor' | 'diff' | 'split' | 'merge';

export function PlaylistsView() {
  const { playlists, tracks, trackMap, stageOperation, pushToast, setInspectedTrackId } = useWorkspace();
  const [studioTab, setStudioTab] = useState<StudioTab>('editor');
  const [selectedId, setSelectedId] = useState<string>(playlists[1]?.id || playlists[0]?.id || '');
  const [sortKey, setSortKey] = useState<PlaylistSortKey>('artist_album');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Diff state
  const [diffAId, setDiffAId] = useState<string>(playlists[1]?.id || playlists[0]?.id || '');
  const [diffBId, setDiffBId] = useState<string>(playlists[5]?.id || playlists[2]?.id || playlists[0]?.id || '');

  // Split state
  const [splitMode, setSplitMode] = useState<SplitMode>('decade');
  const [chunkSize, setChunkSize] = useState(5);

  // Merge state
  const [mergeSelected, setMergeSelected] = useState<Set<string>>(
    new Set(playlists.slice(1, 3).map((p) => p.id))
  );
  const [mergeTitle, setMergeTitle] = useState('Master Combined Library');
  const [dedupeOnMerge, setDedupeOnMerge] = useState(true);

  // New playlist inline
  const [newPlTitle, setNewPlTitle] = useState('');

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedId) || playlists[0] || null,
    [playlists, selectedId]
  );

  const activeTracks = useMemo(
    () => (activePlaylist ? activePlaylist.trackIds.map((id) => trackMap.get(id)).filter((t): t is NonNullable<typeof t> => Boolean(t)) : []),
    [activePlaylist, trackMap]
  );

  const diffResult = useMemo(() => {
    const a = playlists.find((p) => p.id === diffAId);
    const b = playlists.find((p) => p.id === diffBId);
    if (!a || !b) return null;
    return { a, b, ...diffPlaylists(a, b) };
  }, [playlists, diffAId, diffBId]);

  const splitGroups = useMemo(() => {
    if (!activePlaylist) return [];
    return splitPlaylistPreview(activePlaylist, trackMap, splitMode, chunkSize);
  }, [activePlaylist, trackMap, splitMode, chunkSize]);

  const mergedTrackIds = useMemo(() => {
    const combined: string[] = [];
    playlists.forEach((p) => {
      if (mergeSelected.has(p.id)) combined.push(...p.trackIds);
    });
    return dedupeOnMerge ? Array.from(new Set(combined)) : combined;
  }, [playlists, mergeSelected, dedupeOnMerge]);

  const handleStageSort = () => {
    if (!activePlaylist) return;
    const orderedIds = sortPlaylistTracks(activePlaylist.trackIds, trackMap, sortKey, sortDir);
    stageOperation({
      category: 'reorder_playlist',
      summary: `Sort "${activePlaylist.title}" by ${sortKey.replace('_', ' ')} (${sortDir})`,
      detail: `Deterministically reorders ${orderedIds.length} tracks.`,
      destructive: false,
      ytmSupported: 'partial',
      affectedIds: [activePlaylist.id],
      before: `Current order (${orderedIds.length} items)`,
      after: `Sorted ${sortKey} (${sortDir})`,
      payload: { playlistId: activePlaylist.id, orderedIds },
    });
  };

  const handleArtistShuffle = () => {
    if (!activePlaylist) return;
    const orderedIds = artistSpacedShuffle(activePlaylist.trackIds, trackMap);
    stageOperation({
      category: 'reorder_playlist',
      summary: `Artist-spaced shuffle "${activePlaylist.title}"`,
      detail: 'Spreads identical artists apart so no artist plays back-to-back.',
      destructive: false,
      ytmSupported: 'partial',
      affectedIds: [activePlaylist.id],
      before: 'Original sequence',
      after: 'Artist-spaced order',
      payload: { playlistId: activePlaylist.id, orderedIds },
    });
  };

  const handleStageDedupePlaylist = () => {
    if (!activePlaylist) return;
    const seenKeys = new Set<string>();
    const removeIds: string[] = [];
    for (const id of activePlaylist.trackIds) {
      const t = trackMap.get(id);
      const key = t ? `${t.canonicalArtist.toLowerCase()}::${normalizeTitleForMatch(t.title)}` : id;
      if (seenKeys.has(key)) {
        removeIds.push(id);
      } else {
        seenKeys.add(key);
      }
    }
    if (removeIds.length === 0) {
      pushToast(`"${activePlaylist.title}" has no duplicate tracks`, 'success');
      return;
    }
    stageOperation({
      category: 'dedupe_playlist',
      summary: `Remove ${removeIds.length} duplicate(s) from "${activePlaylist.title}"`,
      detail: 'Keeps first occurrence by normalized artist + title.',
      destructive: true,
      ytmSupported: 'partial',
      affectedIds: removeIds,
      before: `${activePlaylist.trackIds.length} tracks`,
      after: `${activePlaylist.trackIds.length - removeIds.length} unique tracks`,
      payload: { playlistId: activePlaylist.id, removeIds },
    });
  };

  const handleCreatePlaylist = () => {
    const title = newPlTitle.trim();
    if (!title) return;
    stageOperation({
      category: 'create_playlist',
      summary: `Create playlist "${title}"`,
      detail: 'Empty private playlist ready for curation.',
      destructive: false,
      ytmSupported: 'full',
      affectedIds: [],
      before: 'Does not exist',
      after: `Playlist "${title}"`,
      payload: { title, description: 'Created in CueDeck', visibility: 'private', trackIds: [] },
    });
    setNewPlTitle('');
  };

  const handleCombineAllLibrary = (source: 'library' | 'upload') => {
    const ids = tracks.filter((t) => t.source === source && t.availability === 'available').map((t) => t.id);
    const title = source === 'upload' ? 'All Cloud Uploads (Master)' : 'All Library Songs (Master)';
    stageOperation({
      category: 'create_playlist',
      summary: `Mirror ${ids.length} ${source} items → "${title}"`,
      detail: 'Classic ytm_deleter master playlist builder.',
      destructive: false,
      ytmSupported: 'full',
      affectedIds: ids,
      before: 'Scattered items',
      after: `Master playlist (${ids.length} tracks)`,
      payload: { title, description: `Combined from ${source} via CueDeck`, visibility: 'private', trackIds: ids },
    });
  };

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Left Playlist Rail */}
      <div className="lg:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232936] bg-[#11141B] flex flex-col max-h-[38vh] lg:max-h-full">
        <div className="p-3.5 border-b border-[#232936] space-y-2.5">
          <div className="text-[12px] font-semibold text-[#F1F5F9]">Playlists ({playlists.length})</div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newPlTitle}
              onChange={(e) => setNewPlTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreatePlaylist()}
              placeholder="New playlist name"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9] placeholder-[#667387]"
            />
            <button
              onClick={handleCreatePlaylist}
              disabled={!newPlTitle.trim()}
              aria-label="Create playlist"
              className="p-1.5 rounded-md bg-[#171B24] hover:bg-[#E5484D] border border-[#232936] text-[#F1F5F9] cursor-pointer disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1F2B]">
          {playlists.map((p) => {
            const active = p.id === activePlaylist?.id;
            return (
              <button
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={`w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active ? 'bg-[#1C212C]' : 'hover:bg-[#171B24]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#F1F5F9] truncate">{p.title}</span>
                  <span className="font-mono text-[11px] text-[#667387] tabular-nums shrink-0">{p.trackIds.length}</span>
                </div>
                <div className="text-[11px] text-[#667387] mt-0.5 capitalize">
                  {p.visibility} · {p.kind.replace('_', ' ')}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Studio Workspace */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Mode Tabs */}
        <div className="px-6 py-3 border-b border-[#232936] flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[#0B0D11]">
          <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#232936] rounded-md">
            {(
              [
                { id: 'editor', label: 'Editor & Sort', icon: ArrowDownUp },
                { id: 'diff', label: 'Diff & Compare', icon: GitCompare },
                { id: 'split', label: 'Split & Partition', icon: Scissors },
                { id: 'merge', label: 'Merge & Combine', icon: Merge },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setStudioTab(t.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                    studioTab === t.id ? 'bg-[#1C212C] text-[#F1F5F9]' : 'text-[#94A0B4] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {activePlaylist && studioTab === 'editor' && (
            <button
              onClick={() =>
                stageOperation({
                  category: 'delete_playlist',
                  summary: `Delete playlist "${activePlaylist.title}"`,
                  detail: 'Removes the playlist itself (tracks remain in library).',
                  destructive: true,
                  ytmSupported: 'full',
                  affectedIds: [activePlaylist.id],
                  before: `Playlist (${activePlaylist.trackIds.length} tracks)`,
                  after: 'Deleted',
                  payload: { playlistId: activePlaylist.id },
                })
              }
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#232936] text-[12px] text-[#F87171] hover:bg-[#F87171]/10 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Playlist</span>
            </button>
          )}
        </div>

        {/* Tab body */}
        <div className="flex-1 overflow-auto p-6 space-y-5">
          {studioTab === 'editor' && activePlaylist && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-[20px] font-semibold text-[#F1F5F9]">{activePlaylist.title}</h2>
                  <p className="text-[12px] text-[#94A0B4] mt-0.5">
                    {activePlaylist.description || 'No description'} ·{' '}
                    <span className="font-mono tabular-nums">{activeTracks.length} tracks</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as PlaylistSortKey)}
                    className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
                  >
                    <option value="artist_album">Artist → Year → Album</option>
                    <option value="title">Title (A–Z)</option>
                    <option value="year">Release Year</option>
                    <option value="duration">Duration</option>
                    <option value="playCount">Play Count</option>
                    <option value="addedAt">Date Added</option>
                    <option value="type_audio_first">Audio-Only (ATV) First</option>
                  </select>
                  <button
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] font-mono text-[11px] text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer uppercase"
                  >
                    {sortDir}
                  </button>
                  <button
                    onClick={handleStageSort}
                    className="px-3 py-1.5 rounded-md bg-[#171B24] hover:bg-[#1C212C] border border-[#2F3748] text-[12px] font-medium text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                  >
                    Stage Sort
                  </button>
                  <button
                    onClick={handleArtistShuffle}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#171B24] hover:bg-[#1C212C] border border-[#232936] text-[12px] font-medium text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Smart Shuffle</span>
                  </button>
                  <button
                    onClick={handleStageDedupePlaylist}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <CopyCheck className="w-3.5 h-3.5" />
                    <span>Dedupe</span>
                  </button>
                </div>
              </div>

              <div className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="border-b border-[#232936] text-[11px] font-medium text-[#667387]">
                    <tr>
                      <th className="py-2.5 pl-4 w-10">#</th>
                      <th className="py-2.5 px-3">Title</th>
                      <th className="py-2.5 px-3">Artist</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3 text-right">Duration</th>
                      <th className="py-2.5 pr-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1F2B] text-[13px]">
                    {activeTracks.map((t, i) => (
                      <tr
                        key={`${t.id}_${i}`}
                        onClick={() => setInspectedTrackId(t.id)}
                        className="h-[38px] hover:bg-[#171B24] cursor-pointer"
                      >
                        <td className="pl-4 font-mono text-[11px] text-[#667387] tabular-nums">{i + 1}</td>
                        <td className="px-3 font-medium text-[#F1F5F9] max-w-[280px] truncate">{t.title}</td>
                        <td className="px-3 text-[#94A0B4] max-w-[180px] truncate">{t.canonicalArtist}</td>
                        <td className="px-3 text-[12px] text-[#94A0B4] whitespace-nowrap">{getMediaTypeLabel(t.mediaType)}</td>
                        <td className="px-3 text-right font-mono text-[12px] text-[#94A0B4] tabular-nums">
                          {formatDuration(t.durationSec)}
                        </td>
                        <td
                          className="pr-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() =>
                              stageOperation({
                                category: 'remove_from_playlist',
                                summary: `Remove "${t.title}" from "${activePlaylist.title}"`,
                                detail: 'Keeps song in library, removes playlist entry.',
                                destructive: true,
                                ytmSupported: 'partial',
                                affectedIds: [t.id],
                                before: `In "${activePlaylist.title}"`,
                                after: 'Removed from playlist',
                                payload: { playlistId: activePlaylist.id, trackIds: [t.id] },
                              })
                            }
                            className="text-[11px] text-[#667387] hover:text-[#F87171] cursor-pointer"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {studioTab === 'diff' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-[#94A0B4]">Playlist A:</span>
                  <select
                    value={diffAId}
                    onChange={(e) => setDiffAId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
                  >
                    {playlists.map((p) => (
                      <option key={p.id} value={p.id}>{p.title} ({p.trackIds.length})</option>
                    ))}
                  </select>
                </div>
                <span className="text-[#353F52]">vs</span>
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-[#94A0B4]">Playlist B:</span>
                  <select
                    value={diffBId}
                    onChange={(e) => setDiffBId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
                  >
                    {playlists.map((p) => (
                      <option key={p.id} value={p.id}>{p.title} ({p.trackIds.length})</option>
                    ))}
                  </select>
                </div>
              </div>

              {diffResult && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {[
                    {
                      title: `Only in ${diffResult.a.title}`,
                      ids: diffResult.onlyA,
                      tone: 'text-[#34D399]',
                      btnLabel: `Copy ${diffResult.onlyA.length} to B`,
                      onCopy: () =>
                        stageOperation({
                          category: 'add_to_playlist',
                          summary: `Copy ${diffResult.onlyA.length} unique tracks A → B`,
                          detail: `${diffResult.a.title} → ${diffResult.b.title}`,
                          destructive: false,
                          ytmSupported: 'full',
                          affectedIds: diffResult.onlyA,
                          before: `${diffResult.b.trackIds.length} tracks in B`,
                          after: `${diffResult.b.trackIds.length + diffResult.onlyA.length} tracks in B`,
                          payload: { playlistId: diffResult.b.id, trackIds: diffResult.onlyA },
                        }),
                    },
                    {
                      title: 'Shared in Both',
                      ids: diffResult.shared,
                      tone: 'text-[#60A5FA]',
                    },
                    {
                      title: `Only in ${diffResult.b.title}`,
                      ids: diffResult.onlyB,
                      tone: 'text-[#F59E0B]',
                      btnLabel: `Copy ${diffResult.onlyB.length} to A`,
                      onCopy: () =>
                        stageOperation({
                          category: 'add_to_playlist',
                          summary: `Copy ${diffResult.onlyB.length} unique tracks B → A`,
                          detail: `${diffResult.b.title} → ${diffResult.a.title}`,
                          destructive: false,
                          ytmSupported: 'full',
                          affectedIds: diffResult.onlyB,
                          before: `${diffResult.a.trackIds.length} tracks in A`,
                          after: `${diffResult.a.trackIds.length + diffResult.onlyB.length} tracks in A`,
                          payload: { playlistId: diffResult.a.id, trackIds: diffResult.onlyB },
                        }),
                    },
                  ].map((col) => (
                    <div key={col.title} className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden flex flex-col max-h-[500px]">
                      <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`text-[12px] font-semibold truncate ${col.tone}`}>{col.title}</div>
                          <div className="font-mono text-[11px] text-[#667387] tabular-nums">{col.ids.length} track(s)</div>
                        </div>
                        {col.onCopy && col.ids.length > 0 && (
                          <button
                            onClick={col.onCopy}
                            className="px-2 py-1 rounded-sm bg-[#171B24] border border-[#232936] text-[11px] text-[#F1F5F9] hover:bg-[#1C212C] cursor-pointer whitespace-nowrap"
                          >
                            {col.btnLabel}
                          </button>
                        )}
                      </div>
                      <div className="flex-1 overflow-y-auto divide-y divide-[#1A1F2B]">
                        {col.ids.length === 0 ? (
                          <div className="p-4 text-[12px] text-[#667387]">None</div>
                        ) : (
                          col.ids.map((id) => {
                            const t = trackMap.get(id);
                            return (
                              <div key={id} className="px-4 py-2 text-[12px]">
                                <div className="text-[#F1F5F9] truncate">{t?.title || id}</div>
                                <div className="text-[11px] text-[#667387] truncate">{t?.canonicalArtist || ''}</div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {studioTab === 'split' && activePlaylist && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#F1F5F9]">Split "{activePlaylist.title}"</h3>
                  <p className="text-[12px] text-[#94A0B4] mt-0.5">Partition one oversized playlist into focused sub-playlists.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={splitMode}
                    onChange={(e) => setSplitMode(e.target.value as SplitMode)}
                    className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
                  >
                    <option value="decade">By Release Decade</option>
                    <option value="mediaType">By Media Type (ATV / OMV / UGC)</option>
                    <option value="primaryTag">By Primary Tag</option>
                    <option value="chunk">By Fixed Chunk Size</option>
                  </select>
                  {splitMode === 'chunk' && (
                    <input
                      type="number"
                      min={2}
                      max={100}
                      value={chunkSize}
                      onChange={(e) => setChunkSize(Number(e.target.value) || 5)}
                      className="w-20 px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] font-mono text-[12px] text-[#F1F5F9]"
                    />
                  )}
                  <button
                    onClick={() =>
                      stageOperation({
                        category: 'split_playlist',
                        summary: `Split "${activePlaylist.title}" into ${splitGroups.length} playlists`,
                        detail: `Mode: ${splitMode}`,
                        destructive: false,
                        ytmSupported: 'full',
                        affectedIds: [activePlaylist.id],
                        before: `1 playlist (${activePlaylist.trackIds.length} tracks)`,
                        after: `${splitGroups.length} playlists`,
                        payload: { sourceTitle: activePlaylist.title, groups: splitGroups },
                      })
                    }
                    className="px-3.5 py-1.5 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    Stage Split ({splitGroups.length} Playlists)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {splitGroups.map((g) => (
                  <div key={g.name} className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[#232936] flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#F1F5F9] truncate">{g.name}</span>
                      <span className="font-mono text-[11px] text-[#667387] tabular-nums">{g.trackIds.length}</span>
                    </div>
                    <div className="divide-y divide-[#1A1F2B] max-h-[180px] overflow-y-auto">
                      {g.trackIds.map((id) => {
                        const t = trackMap.get(id);
                        return (
                          <div key={id} className="px-4 py-1.5 text-[12px] text-[#94A0B4] truncate">
                            {t?.title || id}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {studioTab === 'merge' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-[#232936] rounded-lg bg-[#11141B] p-5 space-y-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F1F5F9]">Merge Multiple Playlists</h3>
                  <p className="text-[12px] text-[#94A0B4] mt-0.5">Select playlists to fuse into a single clean master list.</p>
                </div>
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
                  {playlists.map((p) => (
                    <label
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-[#171B24] cursor-pointer text-[13px]"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={mergeSelected.has(p.id)}
                          onChange={() =>
                            setMergeSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(p.id)) next.delete(p.id);
                              else next.add(p.id);
                              return next;
                            })
                          }
                          className="accent-[#E5484D]"
                        />
                        <span className="text-[#F1F5F9] truncate">{p.title}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#667387] tabular-nums">{p.trackIds.length}</span>
                    </label>
                  ))}
                </div>
                <div className="space-y-3 pt-2 border-t border-[#232936]">
                  <input
                    type="text"
                    value={mergeTitle}
                    onChange={(e) => setMergeTitle(e.target.value)}
                    placeholder="Merged playlist title"
                    className="w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232936] text-[13px] text-[#F1F5F9]"
                  />
                  <label className="flex items-center gap-2 text-[12px] text-[#94A0B4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dedupeOnMerge}
                      onChange={(e) => setDedupeOnMerge(e.target.checked)}
                      className="accent-[#E5484D]"
                    />
                    <span>Deduplicate overlapping track IDs</span>
                  </label>
                  <button
                    onClick={() =>
                      stageOperation({
                        category: 'merge_playlists',
                        summary: `Merge ${mergeSelected.size} playlists → "${mergeTitle}"`,
                        detail: `${mergedTrackIds.length} resulting tracks`,
                        destructive: false,
                        ytmSupported: 'full',
                        affectedIds: mergedTrackIds,
                        before: `${mergeSelected.size} source playlists`,
                        after: `1 playlist (${mergedTrackIds.length} tracks)`,
                        payload: {
                          title: mergeTitle || 'Merged Playlist',
                          description: 'Combined via CueDeck Playlist Studio.',
                          visibility: 'private',
                          trackIds: mergedTrackIds,
                        },
                      })
                    }
                    disabled={mergeSelected.size < 2}
                    className="w-full py-2 px-4 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-40"
                  >
                    Stage Merged Playlist ({mergedTrackIds.length} tracks)
                  </button>
                </div>
              </div>

              {/* ytm_deleter combine presets */}
              <div className="border border-[#232936] rounded-lg bg-[#11141B] p-5 space-y-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F1F5F9]">ytm_deleter Master Combine Builders</h3>
                  <p className="text-[12px] text-[#94A0B4] mt-0.5">
                    Create a single backup playlist containing your entire saved library or cloud uploads before bulk deletions.
                  </p>
                </div>
                <div className="space-y-2.5">
                  <button
                    onClick={() => handleCombineAllLibrary('library')}
                    className="w-full p-4 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] flex items-center justify-between text-left cursor-pointer"
                  >
                    <div>
                      <div className="text-[13px] font-semibold text-[#F1F5F9]">Combine All Library Songs</div>
                      <div className="text-[11px] text-[#667387] mt-0.5">
                        Mirrors {tracks.filter((t) => t.source === 'library' && t.availability === 'available').length} available library tracks
                      </div>
                    </div>
                    <Layers className="w-4 h-4 text-[#34D399]" />
                  </button>
                  <button
                    onClick={() => handleCombineAllLibrary('upload')}
                    className="w-full p-4 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] flex items-center justify-between text-left cursor-pointer"
                  >
                    <div>
                      <div className="text-[13px] font-semibold text-[#F1F5F9]">Combine All Cloud Uploads</div>
                      <div className="text-[11px] text-[#667387] mt-0.5">
                        Mirrors {tracks.filter((t) => t.source === 'upload').length} uploaded tracks before wiping uploads
                      </div>
                    </div>
                    <Layers className="w-4 h-4 text-[#60A5FA]" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
