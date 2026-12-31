import { ArrowRight, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { downloadTextFile, generateApplyPythonScript } from '../utils/syncGenerators';

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette() {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    setActiveView,
    tracks,
    setInspectedTrackId,
    setImportModalOpen,
    undo,
    redo,
    canUndo,
    canRedo,
    queue,
    pushToast,
    stageOperation,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [commandPaletteOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    const close = () => setCommandPaletteOpen(false);
    const items: PaletteAction[] = [
      { id: 'v_ov', group: 'Navigate', label: 'Health Audit & Overview', run: () => { setActiveView('overview'); close(); } },
      { id: 'v_sy', group: 'Navigate', label: 'Account Sync (Local Bridge)', run: () => { setActiveView('sync'); close(); } },
      { id: 'v_li', group: 'Navigate', label: 'Library & Bulk Cleaner', run: () => { setActiveView('library'); close(); } },
      { id: 'v_du', group: 'Navigate', label: 'Duplicate Clusters', run: () => { setActiveView('library', { tab: 'duplicates' }); close(); } },
      { id: 'v_oa', group: 'Navigate', label: 'Video to Audio (OMV → ATV) Matcher', run: () => { setActiveView('omv-atv'); close(); } },
      { id: 'v_lk', group: 'Navigate', label: 'YouTube vs. Music Likes Sync', run: () => { setActiveView('likes'); close(); } },
      { id: 'v_ar', group: 'Navigate', label: 'Artists & Taxonomy', run: () => { setActiveView('artists'); close(); } },
      { id: 'v_pl', group: 'Navigate', label: 'Playlist Studio (Sort, Diff, Split, Merge)', run: () => { setActiveView('playlists'); close(); } },
      { id: 'v_sr', group: 'Navigate', label: 'Smart Rules & Builder', run: () => { setActiveView('smart-rules'); close(); } },
      { id: 'v_qu', group: 'Navigate', label: 'Review Diff Queue & Push', run: () => { setActiveView('queue'); close(); } },
      { id: 'a_imp', group: 'Actions', label: 'Import Google Takeout CSV / JSON', run: () => { setImportModalOpen(true); close(); } },
      {
        id: 'a_py',
        group: 'Actions',
        label: 'Download apply_ytm_plan.py',
        run: () => {
          downloadTextFile('apply_ytm_plan.py', generateApplyPythonScript(queue), 'text/x-python');
          pushToast('Downloaded apply_ytm_plan.py', 'success');
          close();
        },
      },
      {
        id: 'a_dead',
        group: 'Actions',
        label: 'Stage all unavailable / deleted tracks for removal',
        run: () => {
          const dead = tracks.filter((t) => t.availability !== 'available');
          if (dead.length > 0) {
            stageOperation({
              category: 'delete_track',
              summary: `Remove ${dead.length} unavailable / deleted tracks`,
              detail: 'Quick command from palette',
              destructive: true,
              ytmSupported: 'full',
              affectedIds: dead.map((t) => t.id),
              before: `${dead.length} broken entries`,
              after: 'Removed',
              payload: {},
            });
          } else {
            pushToast('No unavailable tracks found', 'success');
          }
          close();
        },
      },
    ];
    if (canUndo) items.push({ id: 'a_undo', group: 'History', label: 'Undo last change', hint: 'Ctrl+Z', run: () => { undo(); close(); } });
    if (canRedo) items.push({ id: 'a_redo', group: 'History', label: 'Redo change', hint: 'Ctrl+Shift+Z', run: () => { redo(); close(); } });

    const q = query.trim().toLowerCase();
    const matchedActions = q
      ? items.filter((a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q))
      : items;

    const matchedTracks: PaletteAction[] = q
      ? tracks
          .filter((t) => t.title.toLowerCase().includes(q) || t.canonicalArtist.toLowerCase().includes(q))
          .slice(0, 6)
          .map((t) => ({
            id: `t_${t.id}`,
            group: 'Tracks',
            label: `${t.title}`,
            hint: t.canonicalArtist,
            run: () => {
              setInspectedTrackId(t.id);
              close();
            },
          }))
      : [];

    return [...matchedActions, ...matchedTracks];
  }, [query, setCommandPaletteOpen, setActiveView, setImportModalOpen, queue, pushToast, tracks, stageOperation, canUndo, canRedo, undo, redo, setInspectedTrackId]);

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-start justify-center pt-[12vh] px-4"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        className="w-full max-w-[580px] border border-[#2F3748] rounded-lg bg-[#11141B] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#232936] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#667387] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCommandPaletteOpen(false);
              if (e.key === 'Enter' && actions[0]) actions[0].run();
            }}
            placeholder="Jump to view, run command, or find a track…"
            className="w-full bg-transparent text-[14px] text-[#F1F5F9] placeholder-[#667387] outline-none"
          />
          <span className="font-mono text-[10px] text-[#667387]">ESC</span>
        </div>

        <div className="max-h-[360px] overflow-y-auto divide-y divide-[#1A1F2B]">
          {actions.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-[#667387]">No matching commands or tracks.</div>
          ) : (
            actions.map((a) => (
              <button
                key={a.id}
                onClick={a.run}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[#171B24] text-left cursor-pointer"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="text-[11px] font-mono text-[#667387] w-16 shrink-0">{a.group}</span>
                  <span className="text-[13px] text-[#F1F5F9] truncate">{a.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {a.hint && <span className="text-[11px] font-mono text-[#667387]">{a.hint}</span>}
                  <ArrowRight className="w-3.5 h-3.5 text-[#667387]" />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
