import {
  ArrowRight,
  CheckCircle2,
  Download,
  Play,
  RefreshCw,
  Square,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  downloadTextFile,
  generateApplyPythonScript,
  generateManifestJson,
  generateYtmDeleterCommands,
} from '../../utils/syncGenerators';
import { ConfirmModal } from '../ConfirmModal';

export function QueueView() {
  const {
    queue,
    enabledQueueCount,
    toggleQueueItem,
    toggleAllQueueItems,
    removeQueueItem,
    clearQueue,
    applyQueueLocally,
    bridge,
    setActiveView,
    executionResults,
    isExecuting,
    executeQueueOnBridge,
    abortExecution,
    pullFromLiveAccount,
    tracks,
    playlists,
    pushToast,
  } = useWorkspace();

  const [delaySec, setDelaySec] = useState(0.4);
  const [confirmLiveOpen, setConfirmLiveOpen] = useState(false);

  const failedIds = Object.values(executionResults)
    .filter((r) => r.status === 'failed')
    .map((r) => r.opId);

  const destructiveCount = queue.filter((o) => o.enabled && o.destructive).length;

  const statusLabel = (id: string) => {
    const res = executionResults[id];
    if (!res) return null;
    if (res.status === 'running') return <span className="font-mono text-[11px] text-[#60A5FA]">Running…</span>;
    if (res.status === 'done') return <span className="flex items-center gap-1 font-mono text-[11px] text-[#34D399]"><CheckCircle2 className="w-3.5 h-3.5" />Done</span>;
    if (res.status === 'failed') return <span className="flex items-center gap-1 font-mono text-[11px] text-[#F87171]"><XCircle className="w-3.5 h-3.5" />Failed</span>;
    if (res.status === 'skipped') return <span className="font-mono text-[11px] text-[#94A0B4]">Skipped</span>;
    return <span className="font-mono text-[11px] text-[#667387]">Pending</span>;
  };

  return (
    <div className="p-6 max-w-[1320px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#232936]">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#F1F5F9]">
            Staged Diff Queue &amp; Live Account Push
          </h2>
          <p className="text-[13px] text-[#94A0B4] mt-1">
            Inspect every before/after change before applying. Push directly to YouTube Music via the local bridge, apply locally with Undo, or export runnable scripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {queue.length > 0 && (
            <button
              onClick={clearQueue}
              disabled={isExecuting}
              className="px-3 py-2 rounded-md border border-[#232936] bg-[#11141B] hover:bg-[#171B24] text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer disabled:opacity-40"
            >
              Clear Queue
            </button>
          )}
          <button
            onClick={() => {
              downloadTextFile('apply_ytm_plan.py', generateApplyPythonScript(queue, delaySec), 'text/x-python');
              pushToast('Downloaded apply_ytm_plan.py', 'success');
            }}
            disabled={enabledQueueCount === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#232936] bg-[#11141B] hover:bg-[#171B24] text-[12px] font-medium text-[#F1F5F9] cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Python Script</span>
          </button>
          <button
            onClick={applyQueueLocally}
            disabled={enabledQueueCount === 0 || isExecuting}
            className="px-3 py-2 rounded-md border border-[#2F3748] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            Apply to Workspace
          </button>
          {bridge.status === 'connected' ? (
            <button
              onClick={() => setConfirmLiveOpen(true)}
              disabled={enabledQueueCount === 0 || isExecuting}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Push {enabledQueueCount} to Live YTM</span>
            </button>
          ) : (
            <button
              onClick={() => setActiveView('sync')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Connect Bridge to Push</span>
            </button>
          )}
        </div>
      </div>

      {/* Live execution controls bar */}
      <div className="border border-[#232936] rounded-lg bg-[#11141B] px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-[12px]">
          <label className="flex items-center gap-2 text-[#94A0B4] cursor-pointer">
            <input
              type="checkbox"
              checked={queue.length > 0 && queue.every((o) => o.enabled)}
              onChange={(e) => toggleAllQueueItems(e.target.checked)}
              className="accent-[#E5484D]"
            />
            <span className="font-mono tabular-nums text-[#F1F5F9]">
              {enabledQueueCount} / {queue.length} enabled
            </span>
          </label>
          <span className="h-4 w-px bg-[#232936]" aria-hidden="true" />
          <label className="flex items-center gap-2 text-[#94A0B4]">
            <span>Pacing delay</span>
            <input
              type="number"
              min={0}
              max={5}
              step={0.1}
              value={delaySec}
              onChange={(e) => setDelaySec(Math.max(0, Number(e.target.value) || 0))}
              className="w-16 px-2 py-1 rounded-sm bg-[#0B0D11] border border-[#232936] font-mono text-[11px] text-[#F1F5F9]"
            />
            <span className="font-mono text-[11px] text-[#667387]">sec/op</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bridge.status === 'connected' && !isExecuting && (
            <>
              <button
                onClick={() => executeQueueOnBridge({ dryRun: true, delaySec: 0 })}
                disabled={enabledQueueCount === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Dry-Run on Bridge</span>
              </button>
              {failedIds.length > 0 && (
                <button
                  onClick={() => executeQueueOnBridge({ dryRun: false, delaySec, onlyOpIds: failedIds })}
                  className="px-3 py-1.5 rounded-md border border-[#F87171]/40 text-[12px] font-medium text-[#F87171] hover:bg-[#F87171]/10 cursor-pointer"
                >
                  Retry Failed ({failedIds.length})
                </button>
              )}
              <button
                onClick={pullFromLiveAccount}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-sync &amp; Verify</span>
              </button>
            </>
          )}
          {isExecuting && (
            <button
              onClick={abortExecution}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F87171]/20 border border-[#F87171]/40 text-[12px] font-medium text-[#F87171] cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Abort</span>
            </button>
          )}
        </div>
      </div>

      {/* Queue list */}
      {queue.length === 0 ? (
        <div className="border border-[#232936] rounded-lg bg-[#11141B] p-12 text-center space-y-2">
          <div className="text-[14px] font-medium text-[#F1F5F9]">Your staged queue is empty</div>
          <p className="text-[12px] text-[#667387]">
            Use Library Cleaner, Video to Audio, Likes Sync, Artists, or Playlist Studio to stage edits safely before applying.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2">
            <button
              onClick={() => setActiveView('overview')}
              className="px-3.5 py-1.5 rounded-md bg-[#171B24] border border-[#232936] text-[12px] font-medium text-[#F1F5F9] cursor-pointer"
            >
              Go to Health Audit
            </button>
          </div>
        </div>
      ) : (
        <div className="border border-[#232936] rounded-lg bg-[#11141B] divide-y divide-[#1A1F2B] overflow-hidden">
          {queue.map((op) => {
            const res = executionResults[op.id];
            return (
              <div
                key={op.id}
                className={`px-4 py-3.5 flex flex-col lg:flex-row lg:items-center gap-3 transition-colors ${
                  op.enabled ? 'hover:bg-[#171B24]' : 'opacity-50'
                }`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={op.enabled}
                    onChange={() => toggleQueueItem(op.id)}
                    className="accent-[#E5484D] mt-1 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-[#F1F5F9]">{op.summary}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          op.ytmSupported === 'full'
                            ? 'text-[#34D399]'
                            : op.ytmSupported === 'partial'
                            ? 'text-[#F59E0B]'
                            : 'text-[#667387]'
                        }`}
                      >
                        {op.ytmSupported === 'full' ? 'LIVE WRITE' : op.ytmSupported === 'partial' ? 'PARTIAL' : 'LOCAL META'}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#667387] mt-0.5 truncate">{op.detail}</div>
                    {res?.message && (
                      <div className="font-mono text-[11px] text-[#94A0B4] mt-1">{res.message}</div>
                    )}
                  </div>
                </div>

                {/* Before / After diff */}
                <div className="flex items-center gap-2 font-mono text-[11px] shrink-0 lg:w-[320px] justify-start lg:justify-end">
                  <span className="text-[#94A0B4] truncate max-w-[130px]" title={op.before}>{op.before}</span>
                  <ArrowRight className="w-3 h-3 text-[#667387] shrink-0" />
                  <span className={op.destructive ? 'text-[#F87171] truncate max-w-[130px]' : 'text-[#34D399] truncate max-w-[130px]'} title={op.after}>
                    {op.after}
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0 justify-end">
                  {statusLabel(op.id)}
                  <button
                    onClick={() => removeQueueItem(op.id)}
                    aria-label="Remove from queue"
                    className="p-1 text-[#667387] hover:text-[#F87171] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Extra export strip */}
      <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#94A0B4] pt-2">
        <span>Other exports:</span>
        <button
          onClick={() => {
            downloadTextFile('ytm_deleter_commands.sh', generateYtmDeleterCommands(queue), 'text/x-sh');
            pushToast('Downloaded ytm_deleter_commands.sh', 'success');
          }}
          className="hover:text-[#F1F5F9] underline underline-offset-4 cursor-pointer"
        >
          ytm_deleter_commands.sh
        </button>
        <button
          onClick={() => {
            downloadTextFile('cuedeck_manifest.json', generateManifestJson(queue, tracks, playlists), 'application/json');
            pushToast('Downloaded cuedeck_manifest.json', 'success');
          }}
          className="hover:text-[#F1F5F9] underline underline-offset-4 cursor-pointer"
        >
          JSON Change Manifest
        </button>
      </div>

      <ConfirmModal
        open={confirmLiveOpen}
        title={`Push ${enabledQueueCount} change(s) to live YouTube Music?`}
        description={`This will execute ${enabledQueueCount} enabled operation(s) directly against ${bridge.accountName || 'your YouTube Music account'} via the local bridge (${destructiveCount} marked destructive). Tip: run Dry-Run first if you haven't already.`}
        confirmLabel="Push Changes Live"
        destructive={destructiveCount > 0}
        onCancel={() => setConfirmLiveOpen(false)}
        onConfirm={() => {
          setConfirmLiveOpen(false);
          executeQueueOnBridge({ dryRun: false, delaySec });
        }}
      />
    </div>
  );
}
