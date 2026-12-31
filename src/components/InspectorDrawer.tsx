import { ArrowLeftRight, Check, Copy, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatDuration, getAvailabilityLabel, getMediaTypeLabel } from '../utils/analysis';

export function InspectorDrawer() {
  const {
    inspectedTrackId,
    setInspectedTrackId,
    trackMap,
    playlists,
    stageOperation,
    pushToast,
  } = useWorkspace();

  const track = inspectedTrackId ? trackMap.get(inspectedTrackId) : null;
  const [tagInput, setTagInput] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setTagInput(track ? track.tags.join(', ') : '');
  }, [track]);

  if (!track) return null;

  const memberships = playlists.filter((p) => p.trackIds.includes(track.id));

  const handleSaveTags = () => {
    const parsed = Array.from(
      new Set(
        tagInput
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      )
    );
    stageOperation({
      category: 'update_tags',
      summary: `Update tags on "${track.title}"`,
      detail: `${parsed.length} tag(s)`,
      destructive: false,
      ytmSupported: 'local_only',
      affectedIds: [track.id],
      before: track.tags.join(', ') || 'None',
      after: parsed.join(', ') || 'None',
      payload: { tags: parsed },
    });
  };

  return (
    <aside className="w-[340px] shrink-0 h-full border-l border-[#232936] bg-[#11141B] flex flex-col overflow-hidden">
      <div className="h-14 px-4 border-b border-[#232936] flex items-center justify-between">
        <span className="text-[12px] font-semibold text-[#F1F5F9]">Track Inspector</span>
        <button
          onClick={() => setInspectedTrackId(null)}
          aria-label="Close inspector"
          className="p-1 rounded-sm text-[#667387] hover:text-[#F1F5F9] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#F1F5F9] leading-snug">{track.title}</h3>
          <p className="text-[13px] text-[#94A0B4] mt-1">{track.rawArtist}</p>
          <div className="flex items-center gap-2 mt-2">
            <span className="font-mono text-[11px] text-[#667387]">{track.id}</span>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(track.id);
                  setCopiedId(true);
                  pushToast('Copied videoId', 'success');
                  window.setTimeout(() => setCopiedId(false), 1500);
                } catch {
                  // Ignore clipboard failure
                }
              }}
              className="text-[#667387] hover:text-[#F1F5F9] cursor-pointer"
              aria-label="Copy video ID"
            >
              {copiedId ? <Check className="w-3 h-3 text-[#34D399]" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {/* Metadata table */}
        <div className="border border-[#232936] rounded-md divide-y divide-[#1A1F2B] text-[12px]">
          {[
            ['Canonical Artist', track.canonicalArtist],
            ['Album', track.album || '—'],
            ['Release Year', track.year > 0 ? String(track.year) : '—'],
            ['Duration', formatDuration(track.durationSec)],
            ['Media Type', getMediaTypeLabel(track.mediaType)],
            ['Availability', getAvailabilityLabel(track.availability)],
            ['Source', track.source.replace('_', ' ')],
            ['Liked Scopes', track.likedScopes.length > 0 ? track.likedScopes.map((s) => s.toUpperCase()).join(' + ') : 'None'],
            ['Play Count', String(track.playCount)],
            ['Added Date', track.addedAt],
          ].map(([k, v]) => (
            <div key={k} className="px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[#667387]">{k}</span>
              <span className="text-[#F1F5F9] font-mono text-[11px] tabular-nums truncate">{v}</span>
            </div>
          ))}
        </div>

        {/* ATV upgrade suggestion */}
        {track.atvCandidate && (
          <div className="border border-[#232936] rounded-md bg-[#171B24] p-3 space-y-2">
            <div className="text-[11px] font-medium text-[#34D399]">Audio-Only (ATV) Match Available</div>
            <div className="text-[12px] font-medium text-[#F1F5F9]">{track.atvCandidate.title}</div>
            <div className="text-[11px] text-[#94A0B4]">
              {track.atvCandidate.album} · {formatDuration(track.atvCandidate.durationSec)} · {track.atvCandidate.note}
            </div>
            <button
              onClick={() =>
                stageOperation({
                  category: 'swap_omv_to_atv',
                  summary: `Swap "${track.title}" → Audio-Only`,
                  detail: track.atvCandidate!.note,
                  destructive: true,
                  ytmSupported: 'full',
                  affectedIds: [track.id],
                  before: `OMV (${track.id})`,
                  after: `ATV (${track.atvCandidate!.id})`,
                  payload: { oldId: track.id, newId: track.atvCandidate!.id, removeOld: true },
                })
              }
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-sm bg-[#1C212C] hover:bg-[#34D399] hover:text-[#0B0D11] text-[12px] font-medium text-[#34D399] transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Stage Swap to Audio-Only</span>
            </button>
          </div>
        )}

        {/* Tags */}
        <div className="space-y-2">
          <label className="text-[11px] font-medium text-[#667387] block">Custom Library Tags (comma separated)</label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-sm bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9]"
            />
            <button
              onClick={handleSaveTags}
              className="px-2.5 py-1.5 rounded-sm border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[11px] font-medium text-[#F1F5F9] cursor-pointer"
            >
              Stage
            </button>
          </div>
        </div>

        {/* Playlist memberships */}
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-[#667387]">In Playlists ({memberships.length})</div>
          {memberships.length === 0 ? (
            <div className="text-[12px] text-[#667387]">Orphan track — not in any playlist.</div>
          ) : (
            <div className="space-y-1">
              {memberships.map((p) => (
                <div key={p.id} className="px-2.5 py-1.5 rounded-sm bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9] truncate">
                  {p.title}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer quick action */}
      <div className="p-4 border-t border-[#232936]">
        <button
          onClick={() => {
            stageOperation({
              category: track.source === 'upload' ? 'delete_upload' : 'delete_track',
              summary: `Remove "${track.title}"`,
              detail: track.rawArtist,
              destructive: true,
              ytmSupported: 'full',
              affectedIds: [track.id],
              before: `${track.source} · ${getMediaTypeLabel(track.mediaType)}`,
              after: 'Removed',
              payload: {
                entityIds: track.uploadEntityId ? [track.uploadEntityId] : [],
                feedbackTokens: track.feedbackToken ? [track.feedbackToken] : [],
              },
            });
          }}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-md border border-[#F87171]/40 text-[#F87171] hover:bg-[#F87171]/10 text-[12px] font-medium cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Stage Removal</span>
        </button>
      </div>
    </aside>
  );
}
