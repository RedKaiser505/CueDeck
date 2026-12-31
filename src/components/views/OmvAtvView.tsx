import { ArrowRight, CheckCircle2, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { findOmvAtvPairs, formatDelta, formatDuration } from '../../utils/analysis';

export function OmvAtvView() {
  const {
    tracks,
    stageOperation,
    stageOperationsBatch,
    bridge,
    searchAtvViaBridge,
    updateTrackAtvCandidate,
    pushToast,
  } = useWorkspace();

  const [confidenceFilter, setConfidenceFilter] = useState<'all' | 'exact' | 'high' | 'review'>('all');
  const [removeOldVideo, setRemoveOldVideo] = useState(true);
  const [searchingId, setSearchingId] = useState<string | null>(null);

  const pairs = useMemo(() => findOmvAtvPairs(tracks), [tracks]);
  const unmatchedVideos = useMemo(
    () => tracks.filter((t) => (t.mediaType === 'omv' || t.mediaType === 'ugc') && !t.atvCandidate && t.availability === 'available'),
    [tracks]
  );

  const filtered = useMemo(
    () => pairs.filter((t) => confidenceFilter === 'all' || t.atvCandidate?.confidence === confidenceFilter),
    [pairs, confidenceFilter]
  );

  const totalIntroSaved = useMemo(
    () =>
      pairs.reduce((acc, t) => {
        const diff = t.durationSec - (t.atvCandidate?.durationSec || t.durationSec);
        return diff > 0 ? acc + diff : acc;
      }, 0),
    [pairs]
  );

  const stageSwap = (t: (typeof pairs)[number]) => {
    const c = t.atvCandidate!;
    stageOperation({
      category: 'swap_omv_to_atv',
      summary: `Swap "${t.title}" → Audio-Only`,
      detail: `${c.artist} · ${c.note}${removeOldVideo ? ' · Removes old video entry' : ''}`,
      destructive: removeOldVideo,
      ytmSupported: 'full',
      affectedIds: [t.id],
      before: `${t.mediaType.toUpperCase()} ${t.id} (${formatDuration(t.durationSec)})`,
      after: `ATV ${c.id} (${formatDuration(c.durationSec)})`,
      payload: { oldId: t.id, newId: c.id, removeOld: removeOldVideo },
    });
  };

  const stageBatch = () => {
    const ops = filtered.map((t) => {
      const c = t.atvCandidate!;
      return {
        category: 'swap_omv_to_atv' as const,
        summary: `Swap "${t.title}" → Audio-Only`,
        detail: `${c.artist} · ${c.note}`,
        destructive: removeOldVideo,
        ytmSupported: 'full' as const,
        affectedIds: [t.id],
        before: `${t.mediaType.toUpperCase()} (${formatDuration(t.durationSec)})`,
        after: `ATV (${formatDuration(c.durationSec)})`,
        payload: { oldId: t.id, newId: c.id, removeOld: removeOldVideo },
      };
    });
    stageOperationsBatch(ops, `Staged ${ops.length} video-to-audio swaps`);
  };

  const handleLiveLookup = async (trackId: string, q: string) => {
    setSearchingId(trackId);
    const match = await searchAtvViaBridge(q);
    setSearchingId(null);
    if (match) {
      updateTrackAtvCandidate(trackId, match);
      pushToast(`Found live ATV match: ${match.title}`, 'success');
    } else if (bridge.status === 'connected') {
      pushToast('No matching audio-only song found', 'warning');
    }
  };

  return (
    <div className="p-6 max-w-[1320px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#232936]">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#F1F5F9]">
            Music Video to Audio-Only (OMV → ATV)
          </h2>
          <p className="text-[13px] text-[#94A0B4] mt-1">
            Replace official music videos, lyric uploads, and theatrical intros with clean studio album audio tracks while preserving playlist order.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="font-mono text-[12px] text-[#94A0B4] tabular-nums">
            {pairs.length} matches · <span className="text-[#34D399]">{formatDuration(totalIntroSaved)}</span> intro bloat trimmed
          </div>
          <button
            onClick={stageBatch}
            disabled={filtered.length === 0}
            className="px-3.5 py-2 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            Stage All Visible Swaps ({filtered.length})
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#232936] rounded-md">
          {(['all', 'exact', 'high', 'review'] as const).map((c) => (
            <button
              key={c}
              onClick={() => setConfidenceFilter(c)}
              className={`px-3 py-1 rounded-sm text-[12px] font-medium capitalize cursor-pointer whitespace-nowrap ${
                confidenceFilter === c ? 'bg-[#1C212C] text-[#F1F5F9]' : 'text-[#94A0B4] hover:text-[#F1F5F9]'
              }`}
            >
              {c === 'all' ? 'All Matches' : `${c} Match`}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-[12px] text-[#94A0B4] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={removeOldVideo}
            onChange={(e) => setRemoveOldVideo(e.target.checked)}
            className="accent-[#E5484D]"
          />
          <span>Also remove / unlike original video version after swap</span>
        </label>
      </div>

      {/* Match comparison table */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center border border-[#232936] rounded-lg bg-[#11141B]">
          <CheckCircle2 className="w-6 h-6 text-[#34D399] mx-auto mb-2" />
          <div className="text-[14px] font-medium text-[#F1F5F9]">No pending OMV → ATV swaps in this filter</div>
          <p className="text-[12px] text-[#667387] mt-1">All matched videos have been upgraded or filtered out.</p>
        </div>
      ) : (
        <div className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden divide-y divide-[#232936]">
          <div className="hidden lg:grid grid-cols-12 px-4 py-2.5 text-[11px] font-medium text-[#667387] bg-[#0F1218]">
            <div className="col-span-5">Current Video Track (OMV / UGC)</div>
            <div className="col-span-1 text-center">Delta</div>
            <div className="col-span-4">Proposed Audio-Only Master (ATV)</div>
            <div className="col-span-2 text-right">Action</div>
          </div>

          {filtered.map((t) => {
            const c = t.atvCandidate!;
            const delta = c.durationSec - t.durationSec;
            return (
              <div
                key={t.id}
                className="grid grid-cols-1 lg:grid-cols-12 gap-3 px-4 py-3.5 items-center hover:bg-[#171B24] transition-colors"
              >
                {/* Current OMV */}
                <div className="lg:col-span-5 min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9] truncate">{t.title}</div>
                  <div className="text-[12px] text-[#667387] mt-0.5 truncate">
                    <span className="text-[#F59E0B]">{t.mediaType.toUpperCase()}</span>
                    <span className="mx-1.5">·</span>
                    <span>{t.rawArtist}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">{formatDuration(t.durationSec)}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono">{t.id}</span>
                  </div>
                </div>

                {/* Delta */}
                <div className="lg:col-span-1 flex lg:flex-col items-center lg:justify-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5 text-[#667387]" />
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      delta < -5 ? 'text-[#34D399]' : delta > 10 ? 'text-[#60A5FA]' : 'text-[#94A0B4]'
                    }`}
                  >
                    {formatDelta(delta)}
                  </span>
                </div>

                {/* Proposed ATV */}
                <div className="lg:col-span-4 min-w-0">
                  <div className="text-[13px] font-medium text-[#F1F5F9] truncate">{c.title}</div>
                  <div className="text-[12px] text-[#667387] mt-0.5 truncate">
                    <span className="text-[#34D399]">ATV</span>
                    <span className="mx-1.5">·</span>
                    <span>{c.album || 'Single'} ({c.year || '—'})</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">{formatDuration(c.durationSec)}</span>
                  </div>
                  <div className="text-[11px] text-[#94A0B4] mt-0.5 truncate">
                    {c.confidence === 'exact' ? 'Exact match' : 'High confidence'} · {c.note}
                  </div>
                </div>

                {/* Action */}
                <div className="lg:col-span-2 flex items-center lg:justify-end">
                  <button
                    onClick={() => stageSwap(t)}
                    className="px-3 py-1.5 rounded-md border border-[#2F3748] bg-[#1C212C] hover:bg-[#E5484D] hover:border-[#E5484D] hover:text-white text-[12px] font-medium text-[#F1F5F9] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Stage Swap
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Unmatched UGC/OMV live lookup section */}
      {unmatchedVideos.length > 0 && (
        <section className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between gap-4">
            <div>
              <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Unmatched Videos &amp; UGC</h3>
              <p className="text-[12px] text-[#667387]">
                {bridge.status === 'connected'
                  ? 'Query live YouTube Music catalog via bridge to find audio-only versions.'
                  : 'Connect your local bridge in Account Sync to search live ytmusicapi song matches.'}
              </p>
            </div>
          </div>
          <div className="divide-y divide-[#1A1F2B]">
            {unmatchedVideos.slice(0, 6).map((t) => (
              <div key={t.id} className="px-4 py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13px] text-[#F1F5F9] truncate">{t.title}</div>
                  <div className="text-[11px] text-[#667387]">
                    {t.rawArtist} · {t.mediaType.toUpperCase()} · {formatDuration(t.durationSec)}
                  </div>
                </div>
                <button
                  onClick={() => handleLiveLookup(t.id, `${t.canonicalArtist} ${t.title}`)}
                  disabled={searchingId === t.id}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{searchingId === t.id ? 'Searching…' : 'Lookup ATV'}</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
