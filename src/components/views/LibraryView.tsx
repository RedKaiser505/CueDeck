import {
  ArrowLeftRight,
  ArrowUpDown,
  History,
  ListPlus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { AvailabilityStatus, MediaType, Track, TrackSource } from '../../types/ytm';
import {
  findDuplicateClusters,
  formatDuration,
  getAvailabilityLabel,
  getMediaTypeLabel,
  validateRegex,
  type DuplicateKeepRule,
} from '../../utils/analysis';

type SortCol = 'title' | 'artist' | 'album' | 'year' | 'duration' | 'playCount' | 'addedAt';

export function LibraryView() {
  const {
    tracks,
    playlists,
    libraryPreset,
    clearLibraryPreset,
    stageOperation,
    stageOperationsBatch,
    setInspectedTrackId,
    inspectedTrackId,
    pushToast,
  } = useWorkspace();

  const [tab, setTab] = useState<'all' | 'duplicates'>('all');
  const [sourceFilter, setSourceFilter] = useState<TrackSource | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<MediaType | 'all'>('all');
  const [availFilter, setAvailFilter] = useState<AvailabilityStatus | 'all'>('all');
  const [onlyOrphans, setOnlyOrphans] = useState(false);
  const [query, setQuery] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [sortCol, setSortCol] = useState<SortCol>('artist');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [keepRule, setKeepRule] = useState<DuplicateKeepRule>('prefer_atv');
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>('');
  const [focusIdx, setFocusIdx] = useState(0);
  const lastClickedIdx = useRef<number | null>(null);

  // Apply deep-link preset from Overview audit rows
  useEffect(() => {
    if (!libraryPreset) return;
    if (libraryPreset.tab) setTab(libraryPreset.tab);
    if (libraryPreset.source) setSourceFilter(libraryPreset.source);
    if (libraryPreset.mediaType) setTypeFilter(libraryPreset.mediaType);
    if (libraryPreset.availability) setAvailFilter(libraryPreset.availability);
    if (typeof libraryPreset.onlyOrphans === 'boolean') setOnlyOrphans(libraryPreset.onlyOrphans);
    if (libraryPreset.query !== undefined) setQuery(libraryPreset.query);
    clearLibraryPreset();
  }, [libraryPreset, clearLibraryPreset]);

  const userPlaylistMembership = useMemo(() => {
    const set = new Set<string>();
    playlists.forEach((p) => {
      if (p.kind !== 'auto') p.trackIds.forEach((id) => set.add(id));
    });
    return set;
  }, [playlists]);

  const regexStatus = useMemo(() => (useRegex ? validateRegex(query) : { valid: true }), [useRegex, query]);

  const filteredTracks = useMemo(() => {
    let re: RegExp | null = null;
    if (useRegex && query.trim() && regexStatus.valid) {
      re = new RegExp(query, 'i');
    }
    const q = query.trim().toLowerCase();

    const list = tracks.filter((t) => {
      if (sourceFilter !== 'all' && t.source !== sourceFilter) return false;
      if (typeFilter !== 'all' && t.mediaType !== typeFilter) return false;
      if (availFilter !== 'all') {
        if (availFilter === 'unavailable') {
          if (t.availability === 'available') return false;
        } else if (t.availability !== availFilter) {
          return false;
        }
      }
      if (onlyOrphans && !(t.source === 'library' && t.availability === 'available' && !userPlaylistMembership.has(t.id))) {
        return false;
      }
      if (q) {
        const hay = `${t.title} ${t.rawArtist} ${t.canonicalArtist} ${t.album} ${t.id} ${t.tags.join(' ')}`;
        if (re) {
          if (!re.test(hay)) return false;
        } else if (!hay.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });

    const factor = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortCol) {
        case 'title': cmp = a.title.localeCompare(b.title); break;
        case 'artist': cmp = a.canonicalArtist.localeCompare(b.canonicalArtist) || a.title.localeCompare(b.title); break;
        case 'album': cmp = a.album.localeCompare(b.album); break;
        case 'year': cmp = a.year - b.year; break;
        case 'duration': cmp = a.durationSec - b.durationSec; break;
        case 'playCount': cmp = a.playCount - b.playCount; break;
        case 'addedAt': cmp = a.addedAt.localeCompare(b.addedAt); break;
      }
      return cmp * factor;
    });
  }, [tracks, sourceFilter, typeFilter, availFilter, onlyOrphans, query, useRegex, regexStatus.valid, userPlaylistMembership, sortCol, sortDir]);

  const duplicateClusters = useMemo(() => findDuplicateClusters(tracks, keepRule), [tracks, keepRule]);

  // Keyboard navigation (J/K move, X select, S stage swap, D stage delete)
  useEffect(() => {
    if (tab !== 'all') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey) return;
      if (filteredTracks.length === 0) return;

      if (e.key.toLowerCase() === 'j') {
        setFocusIdx((i) => Math.min(filteredTracks.length - 1, i + 1));
      } else if (e.key.toLowerCase() === 'k') {
        setFocusIdx((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'x') {
        const t = filteredTracks[focusIdx];
        if (!t) return;
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(t.id)) next.delete(t.id);
          else next.add(t.id);
          return next;
        });
      } else if (e.key.toLowerCase() === 'd') {
        const ids = selectedIds.size > 0 ? Array.from(selectedIds) : [filteredTracks[focusIdx]?.id].filter(Boolean);
        if (ids.length > 0) {
          stageOperation({
            category: 'delete_track',
            summary: `Delete ${ids.length} selected item(s)`,
            detail: 'Removed from library & playlists via keyboard shortcut.',
            destructive: true,
            ytmSupported: 'full',
            affectedIds: ids,
            before: `${ids.length} item(s)`,
            after: 'Removed',
            payload: {},
          });
          setSelectedIds(new Set());
        }
      } else if (e.key.toLowerCase() === 's') {
        const t = filteredTracks[focusIdx];
        if (t?.atvCandidate) {
          stageOperation({
            category: 'swap_omv_to_atv',
            summary: `Swap "${t.title}" to Audio-Only`,
            detail: t.atvCandidate.note,
            destructive: false,
            ytmSupported: 'full',
            affectedIds: [t.id],
            before: `OMV (${t.id})`,
            after: `ATV (${t.atvCandidate.id})`,
            payload: { oldId: t.id, newId: t.atvCandidate.id, removeOld: true },
          });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, filteredTracks, focusIdx, selectedIds, stageOperation]);

  const handleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const toggleRowSelect = (idx: number, id: string, shiftKey: boolean) => {
    setFocusIdx(idx);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdx.current !== null) {
        const start = Math.min(lastClickedIdx.current, idx);
        const end = Math.max(lastClickedIdx.current, idx);
        for (let i = start; i <= end; i++) {
          const item = filteredTracks[i];
          if (item) next.add(item.id);
        }
      } else {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      return next;
    });
    lastClickedIdx.current = idx;
  };

  const allSelected = filteredTracks.length > 0 && filteredTracks.every((t) => selectedIds.has(t.id));

  const stageBulkDelete = () => {
    const ids = Array.from(selectedIds);
    const chosen = tracks.filter((t) => selectedIds.has(t.id));
    const allUploads = chosen.length > 0 && chosen.every((t) => t.source === 'upload');
    stageOperation({
      category: allUploads ? 'delete_upload' : 'delete_track',
      summary: `${allUploads ? 'Delete' : 'Remove'} ${ids.length} selected ${allUploads ? 'cloud upload(s)' : 'track(s)'}`,
      detail: 'Removes entries from library, uploads, and playlists.',
      destructive: true,
      ytmSupported: 'full',
      affectedIds: ids,
      before: `${ids.length} item(s) saved`,
      after: 'Removed',
      payload: {
        entityIds: chosen.map((t) => t.uploadEntityId).filter(Boolean),
        feedbackTokens: chosen.map((t) => t.feedbackToken).filter(Boolean),
      },
    });
    setSelectedIds(new Set());
  };

  const stageAddToPlaylist = () => {
    const pid = targetPlaylistId || playlists.find((p) => p.kind === 'user')?.id;
    const pl = playlists.find((p) => p.id === pid);
    if (!pl) {
      pushToast('Create a user playlist first', 'warning');
      return;
    }
    const ids = Array.from(selectedIds);
    stageOperation({
      category: 'add_to_playlist',
      summary: `Add ${ids.length} track(s) to "${pl.title}"`,
      detail: 'Appends unique tracks without creating duplicates.',
      destructive: false,
      ytmSupported: 'full',
      affectedIds: ids,
      before: `${pl.trackIds.length} tracks`,
      after: `Up to ${pl.trackIds.length + ids.length} tracks`,
      payload: { playlistId: pl.id, trackIds: ids },
    });
    setSelectedIds(new Set());
  };

  const stageAllUploadsDelete = () => {
    const uploads = tracks.filter((t) => t.source === 'upload');
    if (uploads.length === 0) return;
    stageOperation({
      category: 'delete_upload',
      summary: `Delete all ${uploads.length} cloud uploads`,
      detail: 'Matches ytm_deleter delete-uploads command.',
      destructive: true,
      ytmSupported: 'full',
      affectedIds: uploads.map((t) => t.id),
      before: `${uploads.length} uploaded songs`,
      after: '0 uploads',
      payload: { entityIds: uploads.map((t) => t.uploadEntityId).filter(Boolean) },
    });
  };

  const stageClearHistory = () => {
    const hist = tracks.filter((t) => t.source === 'history');
    if (hist.length === 0) return;
    stageOperation({
      category: 'clear_history',
      summary: `Clear ${hist.length} listening history items`,
      detail: 'Calls ytmusicapi remove_history_items.',
      destructive: true,
      ytmSupported: 'full',
      affectedIds: hist.map((t) => t.id),
      before: `${hist.length} history entries`,
      after: 'Cleared',
      payload: { feedbackTokens: hist.map((t) => t.feedbackToken).filter(Boolean) },
    });
  };

  const stageAllDupes = () => {
    const ops = duplicateClusters.map((c) => ({
      category: 'delete_track' as const,
      summary: `Remove ${c.removeIds.length} duplicate(s) of "${c.normalizedTitle}"`,
      detail: `${c.canonicalArtist} · Rule: ${keepRule.replace('_', ' ')}`,
      destructive: true,
      ytmSupported: 'full' as const,
      affectedIds: c.removeIds,
      before: `${c.tracks.length} copies`,
      after: '1 copy retained',
      payload: { keepId: c.keepId },
    }));
    stageOperationsBatch(ops, `Staged removal for ${ops.reduce((a, o) => a + o.affectedIds.length, 0)} duplicates`);
  };

  const clearFilters = () => {
    setSourceFilter('all');
    setTypeFilter('all');
    setAvailFilter('all');
    setOnlyOrphans(false);
    setQuery('');
  };

  const mediaTone = (t: Track['mediaType']) =>
    t === 'atv' ? 'text-[#34D399]' : t === 'omv' ? 'text-[#F59E0B]' : t === 'upload' ? 'text-[#60A5FA]' : t === 'non_music' ? 'text-[#F87171]' : 'text-[#A5B4FC]';

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="px-6 py-3.5 border-b border-[#232936] bg-[#0B0D11] space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#232936] rounded-md">
            <button
              onClick={() => setTab('all')}
              className={`px-3 py-1.5 rounded-sm text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'all' ? 'bg-[#1C212C] text-[#F1F5F9]' : 'text-[#94A0B4] hover:text-[#F1F5F9]'
              }`}
            >
              All Items <span className="font-mono text-[#667387] ml-1 tabular-nums">{tracks.length}</span>
            </button>
            <button
              onClick={() => setTab('duplicates')}
              className={`px-3 py-1.5 rounded-sm text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'duplicates' ? 'bg-[#1C212C] text-[#F1F5F9]' : 'text-[#94A0B4] hover:text-[#F1F5F9]'
              }`}
            >
              Duplicate Clusters <span className="font-mono text-[#F59E0B] ml-1 tabular-nums">{duplicateClusters.length}</span>
            </button>
          </div>

          {/* ytm_deleter bulk actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={stageAllUploadsDelete}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#232936] bg-[#11141B] hover:bg-[#171B24] text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete All Uploads</span>
            </button>
            <button
              onClick={stageClearHistory}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#232936] bg-[#11141B] hover:bg-[#171B24] text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          </div>
        </div>

        {tab === 'all' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-[360px]">
              <Search className="w-3.5 h-3.5 text-[#667387] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={useRegex ? 'Regex e.g. \\(live\\)|lyrics' : 'Filter title, artist, album, or videoId'}
                className={`w-full pl-8 pr-16 py-1.5 rounded-md bg-[#11141B] border text-[12px] text-[#F1F5F9] placeholder-[#667387] ${
                  useRegex && !regexStatus.valid ? 'border-[#F87171]' : 'border-[#232936]'
                } ${useRegex ? 'font-mono' : ''}`}
              />
              <button
                onClick={() => setUseRegex((r) => !r)}
                title="Toggle regular expression search"
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-sm font-mono text-[10px] cursor-pointer ${
                  useRegex ? 'bg-[#E5484D] text-white' : 'text-[#667387] hover:text-[#F1F5F9]'
                }`}
              >
                .*
              </button>
            </div>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as TrackSource | 'all')}
              className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
            >
              <option value="all">All Sources</option>
              <option value="library">Library</option>
              <option value="upload">Uploads</option>
              <option value="liked">Liked Only</option>
              <option value="history">History</option>
              <option value="playlist_only">Playlist Only</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as MediaType | 'all')}
              className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
            >
              <option value="all">All Types</option>
              <option value="atv">Audio-Only (ATV)</option>
              <option value="omv">Music Video (OMV)</option>
              <option value="ugc">UGC / Lyric</option>
              <option value="upload">Upload</option>
              <option value="non_music">Non-Music</option>
            </select>

            <select
              value={availFilter}
              onChange={(e) => setAvailFilter(e.target.value as AvailabilityStatus | 'all')}
              className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#232936] text-[12px] text-[#F1F5F9]"
            >
              <option value="all">Any Availability</option>
              <option value="available">Available</option>
              <option value="unavailable">All Broken / Unavailable</option>
              <option value="region_locked">Region Locked</option>
              <option value="private">Private</option>
            </select>

            <button
              onClick={() => setOnlyOrphans((o) => !o)}
              className={`px-2.5 py-1.5 rounded-md border text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                onlyOrphans
                  ? 'border-[#E5484D] bg-[#E5484D]/15 text-[#F1F5F9]'
                  : 'border-[#232936] bg-[#11141B] text-[#94A0B4] hover:text-[#F1F5F9]'
              }`}
            >
              Orphans Only
            </button>

            {(sourceFilter !== 'all' || typeFilter !== 'all' || availFilter !== 'all' || onlyOrphans || query) && (
              <button
                onClick={clearFilters}
                className="flex items-center gap-1 px-2 py-1.5 text-[12px] text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </button>
            )}

            <span className="ml-auto font-mono text-[11px] text-[#667387] tabular-nums whitespace-nowrap">
              {filteredTracks.length} shown · J/K nav · X select · D delete
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-[#94A0B4]">Keep rule:</span>
              {(
                [
                  { id: 'prefer_atv', label: 'Prefer Audio-Only' },
                  { id: 'best_metadata', label: 'Best Metadata' },
                  { id: 'oldest_saved', label: 'Oldest Saved' },
                  { id: 'most_played', label: 'Most Played' },
                ] as { id: DuplicateKeepRule; label: string }[]
              ).map((r) => (
                <button
                  key={r.id}
                  onClick={() => setKeepRule(r.id)}
                  className={`px-2.5 py-1 rounded-md border text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                    keepRule === r.id
                      ? 'border-[#2F3748] bg-[#1C212C] text-[#F1F5F9]'
                      : 'border-[#232936] bg-[#11141B] text-[#94A0B4] hover:text-[#F1F5F9]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              onClick={stageAllDupes}
              disabled={duplicateClusters.length === 0}
              className="px-3.5 py-1.5 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              Stage All Redundant Copies ({duplicateClusters.reduce((a, c) => a + c.removeIds.length, 0)})
            </button>
          </div>
        )}

        {useRegex && !regexStatus.valid && (
          <div className="text-[11px] font-mono text-[#F87171]">Regex error: {regexStatus.error}</div>
        )}
      </div>

      {/* Main Content */}
      {tab === 'all' ? (
        <div className="flex-1 overflow-auto relative">
          {filteredTracks.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-[14px] font-medium text-[#F1F5F9]">No matching items</div>
              <p className="text-[12px] text-[#667387] mt-1">Try adjusting your filters or search query.</p>
              <button
                onClick={clearFilters}
                className="mt-4 px-3.5 py-1.5 rounded-md bg-[#171B24] border border-[#232936] text-[12px] font-medium text-[#F1F5F9] cursor-pointer"
              >
                Clear All Filters
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#11141B] border-b border-[#232936] z-10">
                <tr className="text-[11px] font-medium text-[#667387]">
                  <th className="py-2.5 pl-6 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelectedIds(allSelected ? new Set() : new Set(filteredTracks.map((t) => t.id)))
                      }
                      aria-label="Select all visible tracks"
                      className="accent-[#E5484D] cursor-pointer"
                    />
                  </th>
                  {(
                    [
                      ['title', 'Title'],
                      ['artist', 'Artist'],
                      ['album', 'Album'],
                    ] as [SortCol, string][]
                  ).map(([col, label]) => (
                    <th key={col} className="py-2.5 px-3">
                      <button
                        onClick={() => handleSort(col)}
                        className="flex items-center gap-1 hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                      >
                        <span>{label}</span>
                        {sortCol === col && <ArrowUpDown className="w-3 h-3" />}
                      </button>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 whitespace-nowrap">Type / Status</th>
                  <th className="py-2.5 px-3 text-right">
                    <button onClick={() => handleSort('year')} className="hover:text-[#F1F5F9] cursor-pointer">
                      Year
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button onClick={() => handleSort('duration')} className="hover:text-[#F1F5F9] cursor-pointer">
                      Time
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button onClick={() => handleSort('playCount')} className="hover:text-[#F1F5F9] cursor-pointer">
                      Plays
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F2B] text-[13px]">
                {filteredTracks.map((t, idx) => {
                  const selected = selectedIds.has(t.id);
                  const focused = idx === focusIdx;
                  const inspected = inspectedTrackId === t.id;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => {
                        setFocusIdx(idx);
                        setInspectedTrackId(t.id);
                      }}
                      className={`h-[40px] cursor-pointer transition-colors ${
                        inspected
                          ? 'bg-[#1C212C]'
                          : selected
                          ? 'bg-[#E5484D]/10'
                          : focused
                          ? 'bg-[#171B24]/80'
                          : 'hover:bg-[#171B24]'
                      }`}
                    >
                      <td
                        className="pl-6 pr-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRowSelect(idx, t.id, e.shiftKey);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => {}}
                          aria-label={`Select ${t.title}`}
                          className="accent-[#E5484D] cursor-pointer"
                        />
                      </td>
                      <td className="px-3 max-w-[290px]">
                        <div className="truncate font-medium text-[#F1F5F9]">{t.title}</div>
                      </td>
                      <td className="px-3 max-w-[200px]">
                        <div className="truncate text-[#94A0B4]">{t.rawArtist}</div>
                      </td>
                      <td className="px-3 max-w-[170px]">
                        <div className="truncate text-[#667387]">{t.album || '—'}</div>
                      </td>
                      <td className="px-3 whitespace-nowrap text-[12px]">
                        <span className={mediaTone(t.mediaType)}>{getMediaTypeLabel(t.mediaType)}</span>
                        {t.availability !== 'available' && (
                          <>
                            <span className="text-[#353F52] mx-1.5">·</span>
                            <span className="text-[#F87171]">{getAvailabilityLabel(t.availability)}</span>
                          </>
                        )}
                      </td>
                      <td className="px-3 text-right font-mono text-[12px] text-[#94A0B4] tabular-nums">
                        {t.year > 0 ? t.year : '—'}
                      </td>
                      <td className="px-3 text-right font-mono text-[12px] text-[#94A0B4] tabular-nums">
                        {formatDuration(t.durationSec)}
                      </td>
                      <td className="px-3 text-right font-mono text-[12px] text-[#667387] tabular-nums">
                        {t.playCount}
                      </td>
                      <td
                        className="pl-3 pr-6 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {t.atvCandidate && (
                            <button
                              onClick={() =>
                                stageOperation({
                                  category: 'swap_omv_to_atv',
                                  summary: `Swap "${t.title}" to Audio-Only`,
                                  detail: t.atvCandidate!.note,
                                  destructive: false,
                                  ytmSupported: 'full',
                                  affectedIds: [t.id],
                                  before: `OMV (${t.id})`,
                                  after: `ATV (${t.atvCandidate!.id})`,
                                  payload: { oldId: t.id, newId: t.atvCandidate!.id, removeOld: true },
                                })
                              }
                              title="Stage swap to Audio-Only"
                              className="p-1 rounded-sm text-[#34D399] hover:bg-[#34D399]/15 cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() =>
                              stageOperation({
                                category: t.source === 'upload' ? 'delete_upload' : 'delete_track',
                                summary: `Remove "${t.title}"`,
                                detail: t.rawArtist,
                                destructive: true,
                                ytmSupported: 'full',
                                affectedIds: [t.id],
                                before: `${t.source} · ${getMediaTypeLabel(t.mediaType)}`,
                                after: 'Removed',
                                payload: {
                                  entityIds: t.uploadEntityId ? [t.uploadEntityId] : [],
                                  feedbackTokens: t.feedbackToken ? [t.feedbackToken] : [],
                                },
                              })
                            }
                            title="Stage removal"
                            className="p-1 rounded-sm text-[#667387] hover:text-[#F87171] hover:bg-[#F87171]/15 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {/* Contextual bulk action bar */}
          {selectedIds.size > 0 && (
            <div className="sticky bottom-4 mx-auto w-fit px-4 py-2.5 rounded-lg bg-[#171B24] border border-[#2F3748] shadow-xl flex flex-wrap items-center gap-3 z-20">
              <span className="font-mono text-[12px] font-semibold text-[#F1F5F9] tabular-nums">
                {selectedIds.size} selected
              </span>
              <span className="h-4 w-px bg-[#2F3748]" aria-hidden="true" />
              <div className="flex items-center gap-1.5">
                <select
                  value={targetPlaylistId}
                  onChange={(e) => setTargetPlaylistId(e.target.value)}
                  className="px-2 py-1 rounded-sm bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9]"
                >
                  {playlists
                    .filter((p) => p.kind !== 'auto')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
                <button
                  onClick={stageAddToPlaylist}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-sm bg-[#1C212C] hover:bg-[#252B39] text-[12px] font-medium text-[#F1F5F9] cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  <span>Add to Playlist</span>
                </button>
              </div>
              <button
                onClick={stageBulkDelete}
                className="flex items-center gap-1 px-3 py-1 rounded-sm bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Stage Removal</span>
              </button>
              <button
                onClick={() => setSelectedIds(new Set())}
                className="text-[12px] text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Duplicate clusters view */
        <div className="flex-1 overflow-auto p-6 space-y-4">
          {duplicateClusters.length === 0 ? (
            <div className="p-12 text-center border border-[#232936] rounded-lg bg-[#11141B]">
              <div className="text-[14px] font-medium text-[#34D399]">No duplicate clusters detected</div>
              <p className="text-[12px] text-[#667387] mt-1">All normalized artist + title pairs appear unique.</p>
            </div>
          ) : (
            duplicateClusters.map((cluster) => (
              <div key={cluster.key} className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="text-[13px] font-semibold text-[#F1F5F9] capitalize">{cluster.normalizedTitle}</span>
                    <span className="text-[#353F52] mx-2">·</span>
                    <span className="text-[12px] text-[#94A0B4]">{cluster.canonicalArtist}</span>
                    <span className="text-[#353F52] mx-2">·</span>
                    <span className="font-mono text-[11px] text-[#F59E0B] tabular-nums">{cluster.tracks.length} copies</span>
                  </div>
                  <button
                    onClick={() =>
                      stageOperation({
                        category: 'delete_track',
                        summary: `Remove ${cluster.removeIds.length} duplicate(s) of "${cluster.normalizedTitle}"`,
                        detail: `${cluster.canonicalArtist} · keeping ${cluster.keepId}`,
                        destructive: true,
                        ytmSupported: 'full',
                        affectedIds: cluster.removeIds,
                        before: `${cluster.tracks.length} copies`,
                        after: '1 copy kept',
                        payload: { keepId: cluster.keepId },
                      })
                    }
                    className="px-3 py-1 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                  >
                    Stage Remove {cluster.removeIds.length}
                  </button>
                </div>
                <div className="divide-y divide-[#1A1F2B]">
                  {cluster.tracks.map((t) => {
                    const isKeep = t.id === cluster.keepId;
                    return (
                      <div key={t.id} className="px-4 py-2.5 flex items-center justify-between gap-4 text-[12px]">
                        <div className="min-w-0 flex items-center gap-3">
                          <span
                            className={`font-mono text-[11px] font-semibold w-14 shrink-0 ${
                              isKeep ? 'text-[#34D399]' : 'text-[#F87171]'
                            }`}
                          >
                            {isKeep ? 'KEEP' : 'REMOVE'}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[#F1F5F9] truncate">{t.title}</div>
                            <div className="text-[11px] text-[#667387] truncate">
                              {t.rawArtist} · {t.album || 'No album'} · {getMediaTypeLabel(t.mediaType)} · {t.addedAt}
                            </div>
                          </div>
                        </div>
                        <div className="font-mono text-[12px] text-[#94A0B4] tabular-nums shrink-0">
                          {formatDuration(t.durationSec)} · {t.playCount} plays
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
