import { Check, Copy, Download, PlugZap, RefreshCw, Terminal, Upload } from 'lucide-react';
import { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  downloadTextFile,
  generateApplyPythonScript,
  generateBridgePythonScript,
  generateLibraryCsv,
  generateManifestJson,
  generatePullPythonScript,
  generateYtmDeleterCommands,
} from '../../utils/syncGenerators';

export function AccountSyncView() {
  const {
    bridge,
    setBridgeUrl,
    testBridgeConnection,
    pullFromLiveAccount,
    isPulling,
    queue,
    tracks,
    playlists,
    enabledQueueCount,
    setActiveView,
    setImportModalOpen,
    pushToast,
  } = useWorkspace();

  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(key);
      pushToast('Copied command to clipboard', 'success');
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      pushToast('Could not copy automatically — select text manually', 'warning');
    }
  };

  const capabilityRows = [
    { op: 'Remove library songs', api: 'edit_song_library_status', support: 'Full Live Write', tone: 'text-[#34D399]', note: 'Uses feedbackTokens from live pull.' },
    { op: 'Delete cloud uploads', api: 'delete_upload_entity', support: 'Full Live Write', tone: 'text-[#34D399]', note: 'Matches ytm_deleter delete-uploads.' },
    { op: 'Wipe listening history', api: 'remove_history_items', support: 'Full Live Write', tone: 'text-[#34D399]', note: 'Clears individual or bulk history tokens.' },
    { op: 'Swap OMV → Audio-Only', api: 'search + rate_song', support: 'Full Live Write', tone: 'text-[#34D399]', note: 'Likes canonical ATV and optionally unlikes OMV.' },
    { op: 'Create, delete & append playlists', api: 'create/delete/add_playlist_items', support: 'Full Live Write', tone: 'text-[#34D399]', note: 'Covers splits, merges, and smart rules.' },
    { op: 'Follow / unfollow artists', api: 'subscribe / unsubscribe_artists', support: 'Full Live Write', tone: 'text-[#34D399]', note: 'Applies to artists with channelId.' },
    { op: 'Separate YT vs. YTM likes', api: 'rate_song("INDIFFERENT")', support: 'Partial (Platform)', tone: 'text-[#F59E0B]', note: 'Shared YouTube thumbs-up pool — archive non-music likes to a playlist first.' },
    { op: 'Artist alias renaming & custom tags', api: 'Local workspace metadata', support: 'CueDeck Only', tone: 'text-[#94A0B4]', note: 'YouTube Music does not let users rename artist catalog labels.' },
  ];

  const installCmd = 'pip install ytmusicapi && ytmusicapi browser';
  const runCmd = 'python cuedeck_bridge.py';

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-6">
      {/* Header status */}
      <div className="border border-[#232936] rounded-lg bg-[#11141B] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[12px] font-medium">
            <span className={bridge.status === 'connected' ? 'text-[#34D399]' : bridge.status === 'error' ? 'text-[#F87171]' : 'text-[#F59E0B]'}>
              {bridge.status === 'connected'
                ? 'Bridge Connected'
                : bridge.status === 'checking'
                ? 'Checking local bridge…'
                : bridge.status === 'error'
                ? 'Bridge Unreachable'
                : 'Not Connected'}
            </span>
            {bridge.accountName && (
              <>
                <span className="text-[#353F52]" aria-hidden="true">·</span>
                <span className="text-[#F1F5F9]">{bridge.accountName}</span>
              </>
            )}
            {bridge.ytmusicapiVersion && (
              <>
                <span className="text-[#353F52]" aria-hidden="true">·</span>
                <span className="font-mono text-[#667387]">ytmusicapi {bridge.ytmusicapiVersion}</span>
              </>
            )}
          </div>
          <h2 className="font-display text-[20px] font-semibold text-[#F1F5F9]">
            Connect Your Real YouTube Music Account
          </h2>
          <p className="text-[13px] text-[#94A0B4] max-w-2xl">
            Run <span className="font-mono text-[#F1F5F9]">cuedeck_bridge.py</span> locally so CueDeck can pull your actual library and push every approved change straight to YouTube Music—keeping your <span className="font-mono text-[#F1F5F9]">browser.json</span> credentials strictly on your computer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={bridge.url}
            onChange={(e) => setBridgeUrl(e.target.value)}
            aria-label="Local bridge URL"
            className="px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232936] font-mono text-[12px] text-[#F1F5F9] w-[220px]"
          />
          <button
            onClick={() => testBridgeConnection()}
            disabled={bridge.status === 'checking'}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>{bridge.status === 'checking' ? 'Testing…' : 'Test Connection'}</span>
          </button>
          <button
            onClick={pullFromLiveAccount}
            disabled={bridge.status !== 'connected' || isPulling}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPulling ? 'animate-spin' : ''}`} />
            <span>{isPulling ? 'Pulling Library…' : 'Pull Live Library'}</span>
          </button>
        </div>
        {bridge.error && (
          <div className="w-full text-[12px] text-[#F87171] pt-1">
            {bridge.error}
          </div>
        )}
      </div>

      {/* 3-step setup guide */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="border border-[#232936] rounded-lg bg-[#11141B] p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono text-[#667387]">01. Auth Setup</div>
            <h3 className="text-[14px] font-semibold text-[#F1F5F9] mt-1">Install ytmusicapi &amp; create browser.json</h3>
            <p className="text-[12px] text-[#94A0B4] mt-1.5">
              Same official browser-header auth used by <span className="font-mono">ytmusic-deleter</span>. Credentials stay local.
            </p>
          </div>
          <div className="flex items-center gap-2 bg-[#0B0D11] border border-[#232936] rounded-md px-3 py-2">
            <code className="font-mono text-[11px] text-[#F1F5F9] flex-1 truncate">{installCmd}</code>
            <button
              onClick={() => copyText('install', installCmd)}
              aria-label="Copy install command"
              className="text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer shrink-0"
            >
              {copiedCmd === 'install' ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="border border-[#232936] rounded-lg bg-[#11141B] p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono text-[#667387]">02. Companion Bridge</div>
            <h3 className="text-[14px] font-semibold text-[#F1F5F9] mt-1">Download &amp; start cuedeck_bridge.py</h3>
            <p className="text-[12px] text-[#94A0B4] mt-1.5">
              Drop it beside <span className="font-mono">browser.json</span>. Exposes <span className="font-mono">/pull</span>, <span className="font-mono">/search-atv</span>, and <span className="font-mono">/execute</span> on localhost.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                downloadTextFile('cuedeck_bridge.py', generateBridgePythonScript(), 'text/x-python');
                pushToast('Downloaded cuedeck_bridge.py', 'success');
              }}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#171B24] hover:bg-[#1C212C] border border-[#232936] text-[12px] font-medium text-[#F1F5F9] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Bridge</span>
            </button>
            <button
              onClick={() => copyText('run', runCmd)}
              className="flex items-center gap-1.5 py-2 px-3 rounded-md bg-[#0B0D11] border border-[#232936] font-mono text-[11px] text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
            >
              {copiedCmd === 'run' ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Terminal className="w-3.5 h-3.5" />}
              <span>Copy Run</span>
            </button>
          </div>
        </div>

        <div className="border border-[#232936] rounded-lg bg-[#11141B] p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono text-[#667387]">03. Push &amp; Verify</div>
            <h3 className="text-[14px] font-semibold text-[#F1F5F9] mt-1">Review diffs and apply live</h3>
            <p className="text-[12px] text-[#94A0B4] mt-1.5">
              Run a safe dry-run first, push changes straight to your account, then re-pull to confirm the clutter is gone.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveView('queue')}
              className="flex-1 py-2 px-3 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer"
            >
              Open Queue ({enabledQueueCount})
            </button>
            <button
              onClick={() => setImportModalOpen(true)}
              className="flex items-center gap-1.5 py-2 px-3 rounded-md border border-[#232936] bg-[#171B24] hover:bg-[#1C212C] text-[12px] font-medium text-[#F1F5F9] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Takeout</span>
            </button>
          </div>
        </div>
      </div>

      {/* Offline / CLI fallback exports */}
      <section className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#232936] flex items-center justify-between">
          <div>
            <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Standalone CLI Scripts &amp; Backups</h3>
            <p className="text-[12px] text-[#667387]">Apply edits from a terminal without keeping the local bridge running.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#232936]">
          <button
            onClick={() => {
              downloadTextFile('apply_ytm_plan.py', generateApplyPythonScript(queue), 'text/x-python');
              pushToast('Downloaded apply_ytm_plan.py (--dry-run default)', 'success');
            }}
            className="p-4 text-left hover:bg-[#171B24] transition-colors cursor-pointer"
          >
            <div className="font-mono text-[12px] text-[#F1F5F9]">apply_ytm_plan.py</div>
            <div className="text-[11px] text-[#667387] mt-1">
              Runs {enabledQueueCount} queued ops with --dry-run / --apply
            </div>
          </button>
          <button
            onClick={() => {
              downloadTextFile('cuedeck_pull.py', generatePullPythonScript(), 'text/x-python');
              pushToast('Downloaded cuedeck_pull.py', 'success');
            }}
            className="p-4 text-left hover:bg-[#171B24] transition-colors cursor-pointer"
          >
            <div className="font-mono text-[12px] text-[#F1F5F9]">cuedeck_pull.py</div>
            <div className="text-[11px] text-[#667387] mt-1">Dumps real YTM library to importable JSON</div>
          </button>
          <button
            onClick={() => {
              downloadTextFile('ytm_deleter_commands.sh', generateYtmDeleterCommands(queue), 'text/x-sh');
              pushToast('Downloaded ytm_deleter_commands.sh', 'success');
            }}
            className="p-4 text-left hover:bg-[#171B24] transition-colors cursor-pointer"
          >
            <div className="font-mono text-[12px] text-[#F1F5F9]">ytm_deleter_commands.sh</div>
            <div className="text-[11px] text-[#667387] mt-1">Equivalent CLI bulk commands</div>
          </button>
          <button
            onClick={() => {
              downloadTextFile('cuedeck_manifest.json', generateManifestJson(queue, tracks, playlists), 'application/json');
              downloadTextFile('cuedeck_library.csv', generateLibraryCsv(tracks), 'text/csv');
              pushToast('Downloaded JSON manifest + CSV backup', 'success');
            }}
            className="p-4 text-left hover:bg-[#171B24] transition-colors cursor-pointer"
          >
            <div className="font-mono text-[12px] text-[#F1F5F9]">JSON &amp; CSV Backup</div>
            <div className="text-[11px] text-[#667387] mt-1">Full snapshot of {tracks.length} tracks &amp; {playlists.length} playlists</div>
          </button>
        </div>
      </section>

      {/* Capability matrix */}
      <section className="border border-[#232936] rounded-lg bg-[#11141B] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#232936]">
          <h3 className="text-[13px] font-semibold text-[#F1F5F9]">Live Account Write Capability Matrix</h3>
          <p className="text-[12px] text-[#667387]">Exact mapping between CueDeck operations and YouTube Music endpoints.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#232936] text-[11px] font-medium text-[#667387]">
                <th className="py-2.5 px-4">Operation</th>
                <th className="py-2.5 px-4">ytmusicapi Endpoint</th>
                <th className="py-2.5 px-4">Support</th>
                <th className="py-2.5 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232936] text-[12px]">
              {capabilityRows.map((r) => (
                <tr key={r.op} className="hover:bg-[#171B24]">
                  <td className="py-2.5 px-4 font-medium text-[#F1F5F9] whitespace-nowrap">{r.op}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-[#94A0B4] whitespace-nowrap">{r.api}</td>
                  <td className={`py-2.5 px-4 font-medium whitespace-nowrap ${r.tone}`}>{r.support}</td>
                  <td className="py-2.5 px-4 text-[#94A0B4]">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
