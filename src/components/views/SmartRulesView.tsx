import { ListPlus, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { PredicateField, PredicateOperator, SmartPredicate, SmartRule } from '../../types/ytm';
import { evaluateSmartRule, formatDuration, getMediaTypeLabel, uid, validateRegex } from '../../utils/analysis';

const FIELD_OPTIONS: { value: PredicateField; label: string }[] = [
  { value: 'mediaType', label: 'Media Type' },
  { value: 'source', label: 'Source' },
  { value: 'availability', label: 'Availability' },
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
  { value: 'year', label: 'Release Year' },
  { value: 'durationSec', label: 'Duration (sec)' },
  { value: 'playCount', label: 'Play Count' },
  { value: 'tag', label: 'Tag' },
  { value: 'explicit', label: 'Explicit' },
  { value: 'inPlaylist', label: 'In Playlist' },
];

const OPERATOR_OPTIONS: { value: PredicateOperator; label: string }[] = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'not equals' },
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'does not contain' },
  { value: 'regex', label: 'matches regex' },
  { value: 'gt', label: 'greater than' },
  { value: 'lt', label: 'less than' },
  { value: 'is_true', label: 'is true' },
  { value: 'is_false', label: 'is false' },
];

export function SmartRulesView() {
  const { smartRules, tracks, playlists, upsertSmartRule, deleteSmartRule, stageOperation, setInspectedTrackId } = useWorkspace();
  const [selectedRuleId, setSelectedRuleId] = useState<string>(smartRules[0]?.id || '');
  const [draft, setDraft] = useState<SmartRule>(() => smartRules[0] || {
    id: uid('rule'),
    name: 'New Smart Playlist',
    description: '',
    match: 'all',
    predicates: [{ id: uid('p'), field: 'mediaType', operator: 'equals', value: 'atv' }],
  });

  const selectRule = (r: SmartRule) => {
    setSelectedRuleId(r.id);
    setDraft({ ...r, predicates: r.predicates.map((p) => ({ ...p })) });
  };

  const createBlankRule = () => {
    const r: SmartRule = {
      id: uid('rule'),
      name: 'Untitled Smart Rule',
      description: 'Dynamic rule filter',
      match: 'all',
      predicates: [{ id: uid('p'), field: 'mediaType', operator: 'equals', value: 'atv' }],
    };
    setSelectedRuleId(r.id);
    setDraft(r);
  };

  const matches = useMemo(() => evaluateSmartRule(draft, tracks, playlists), [draft, tracks, playlists]);

  const updatePredicate = (id: string, patch: Partial<SmartPredicate>) => {
    setDraft((prev) => ({
      ...prev,
      predicates: prev.predicates.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const handleMaterialize = () => {
    stageOperation({
      category: 'materialize_smart_rule',
      summary: `Materialize smart rule "${draft.name}" (${matches.length} tracks)`,
      detail: 'Creates a real YouTube Music playlist snapshot from live rule matches.',
      destructive: false,
      ytmSupported: 'full',
      affectedIds: matches.map((t) => t.id),
      before: 'Dynamic rule only',
      after: `Playlist "${draft.name}" (${matches.length} tracks)`,
      payload: {
        title: draft.name,
        description: draft.description || 'Generated from CueDeck smart rule.',
        visibility: 'private',
        trackIds: matches.map((t) => t.id),
        linkedRuleId: draft.id,
      },
    });
  };

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Left saved rules */}
      <div className="lg:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232936] bg-[#11141B] flex flex-col max-h-[36vh] lg:max-h-full">
        <div className="p-3.5 border-b border-[#232936] flex items-center justify-between">
          <span className="text-[12px] font-semibold text-[#F1F5F9]">Saved Rules ({smartRules.length})</span>
          <button
            onClick={createBlankRule}
            className="flex items-center gap-1 px-2 py-1 rounded-sm bg-[#171B24] hover:bg-[#1C212C] border border-[#232936] text-[11px] font-medium text-[#F1F5F9] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1F2B]">
          {smartRules.map((r) => {
            const count = evaluateSmartRule(r, tracks, playlists).length;
            const active = selectedRuleId === r.id;
            return (
              <button
                key={r.id}
                onClick={() => selectRule(r)}
                className={`w-full px-3.5 py-2.5 text-left cursor-pointer transition-colors ${
                  active ? 'bg-[#1C212C]' : 'hover:bg-[#171B24]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#F1F5F9] truncate">{r.name}</span>
                  <span className="font-mono text-[11px] text-[#34D399] tabular-nums">{count}</span>
                </div>
                <div className="text-[11px] text-[#667387] truncate mt-0.5">{r.description || `${r.predicates.length} condition(s)`}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right rule editor + live preview */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="border border-[#232936] rounded-lg bg-[#11141B] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex-1 min-w-[240px] space-y-2">
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                className="w-full px-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#232936] font-display text-[16px] font-semibold text-[#F1F5F9]"
              />
              <input
                type="text"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="Rule description"
                className="w-full px-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#232936] text-[12px] text-[#94A0B4]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => upsertSmartRule(draft)}
                className="px-3 py-1.5 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer"
              >
                Save Rule
              </button>
              <button
                onClick={handleMaterialize}
                disabled={matches.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <ListPlus className="w-3.5 h-3.5" />
                <span>Stage as Playlist ({matches.length})</span>
              </button>
              {smartRules.some((r) => r.id === draft.id) && (
                <button
                  onClick={() => {
                    deleteSmartRule(draft.id);
                    const next = smartRules.find((r) => r.id !== draft.id);
                    if (next) selectRule(next);
                  }}
                  aria-label="Delete rule"
                  className="p-1.5 rounded-md border border-[#232936] text-[#667387] hover:text-[#F87171] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[12px] text-[#94A0B4] pt-2 border-t border-[#232936]">
            <span>Match</span>
            <select
              value={draft.match}
              onChange={(e) => setDraft((d) => ({ ...d, match: e.target.value as 'all' | 'any' }))}
              className="px-2 py-1 rounded-sm bg-[#0B0D11] border border-[#232936] text-[#F1F5F9]"
            >
              <option value="all">ALL conditions (AND)</option>
              <option value="any">ANY condition (OR)</option>
            </select>
          </div>

          <div className="space-y-2">
            {draft.predicates.map((p) => {
              const rx = p.operator === 'regex' ? validateRegex(p.value) : { valid: true };
              const needsValue = p.operator !== 'is_true' && p.operator !== 'is_false';
              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={p.field}
                      onChange={(e) => updatePredicate(p.id, { field: e.target.value as PredicateField })}
                      className="px-2.5 py-1.5 rounded-md bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9]"
                    >
                      {FIELD_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>{f.label}</option>
                      ))}
                    </select>
                    <select
                      value={p.operator}
                      onChange={(e) => updatePredicate(p.id, { operator: e.target.value as PredicateOperator })}
                      className="px-2.5 py-1.5 rounded-md bg-[#0B0D11] border border-[#232936] text-[12px] text-[#F1F5F9]"
                    >
                      {OPERATOR_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    {needsValue && (
                      <input
                        type="text"
                        value={p.value}
                        onChange={(e) => updatePredicate(p.id, { value: e.target.value })}
                        placeholder="Value"
                        className={`flex-1 min-w-[160px] px-2.5 py-1.5 rounded-md bg-[#0B0D11] border text-[12px] text-[#F1F5F9] ${
                          p.operator === 'regex' ? 'font-mono' : ''
                        } ${!rx.valid ? 'border-[#F87171]' : 'border-[#232936]'}`}
                      />
                    )}
                    <button
                      onClick={() =>
                        setDraft((d) => ({ ...d, predicates: d.predicates.filter((x) => x.id !== p.id) }))
                      }
                      aria-label="Remove condition"
                      className="p-1.5 text-[#667387] hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {!rx.valid && <div className="font-mono text-[11px] text-[#F87171]">Invalid regex: {rx.error}</div>}
                </div>
              );
            })}
            <button
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  predicates: [...d.predicates, { id: uid('p'), field: 'title', operator: 'contains', value: '' }],
                }))
              }
              className="flex items-center gap-1.5 text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add condition</span>
            </button>
          </div>
        </div>

        {/* Live matches */}
        <section className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Live Preview Matches</h3>
            <span className="font-mono text-[12px] text-[#34D399] tabular-nums">{matches.length} items</span>
          </div>
          {matches.length === 0 ? (
            <div className="p-8 text-center text-[12px] text-[#667387]">No tracks satisfy this rule right now.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="border-b border-[#232936] text-[11px] font-medium text-[#667387]">
                <tr>
                  <th className="py-2 px-4">Title</th>
                  <th className="py-2 px-4">Artist</th>
                  <th className="py-2 px-4">Type</th>
                  <th className="py-2 px-4 text-right">Year</th>
                  <th className="py-2 px-4 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F2B] text-[12px]">
                {matches.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setInspectedTrackId(t.id)}
                    className="h-[36px] hover:bg-[#171B24] cursor-pointer"
                  >
                    <td className="px-4 font-medium text-[#F1F5F9] max-w-[280px] truncate">{t.title}</td>
                    <td className="px-4 text-[#94A0B4] max-w-[180px] truncate">{t.canonicalArtist}</td>
                    <td className="px-4 text-[#94A0B4] whitespace-nowrap">{getMediaTypeLabel(t.mediaType)}</td>
                    <td className="px-4 text-right font-mono text-[#667387] tabular-nums">{t.year || '—'}</td>
                    <td className="px-4 text-right font-mono text-[#94A0B4] tabular-nums">{formatDuration(t.durationSec)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
