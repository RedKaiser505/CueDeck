import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSampleLibrary } from '../data/sampleLibrary';
import type {
  ArtistRecord,
  BridgeState,
  ExecutionItemResult,
  LibraryFilterPreset,
  LibrarySnapshot,
  Playlist,
  SmartRule,
  SnapshotCheckpoint,
  StagedOperation,
  ToastItem,
  Track,
  ViewId,
} from '../types/ytm';
import { computeHealthAudit, uid, type HealthAuditSummary } from '../utils/analysis';
import { applyOperationsToSnapshot } from '../utils/applyQueue';
import { loadWorkspace, saveWorkspace } from '../utils/storage';

interface WorkspaceContextValue {
  // Navigation & UI
  activeView: ViewId;
  setActiveView: (v: ViewId, preset?: LibraryFilterPreset) => void;
  libraryPreset: LibraryFilterPreset | null;
  clearLibraryPreset: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  globalSearch: string;
  setGlobalSearch: (s: string) => void;
  inspectedTrackId: string | null;
  setInspectedTrackId: (id: string | null) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  importModalOpen: boolean;
  setImportModalOpen: React.Dispatch<React.SetStateAction<boolean>>;

  // Mode & Data
  workspaceMode: 'sandbox' | 'live' | 'imported';
  snapshot: LibrarySnapshot;
  tracks: Track[];
  trackMap: Map<string, Track>;
  playlists: Playlist[];
  artists: ArtistRecord[];
  smartRules: SmartRule[];
  audit: HealthAuditSummary;

  // Staged Queue
  queue: StagedOperation[];
  enabledQueueCount: number;
  stageOperation: (op: Omit<StagedOperation, 'id' | 'createdAt' | 'enabled'>) => void;
  stageOperationsBatch: (ops: Omit<StagedOperation, 'id' | 'createdAt' | 'enabled'>[], toastMessage?: string) => void;
  toggleQueueItem: (id: string) => void;
  toggleAllQueueItems: (enabled: boolean) => void;
  removeQueueItem: (id: string) => void;
  clearQueue: () => void;

  // Atomic Apply & Undo/Redo Checkpoints
  checkpoints: SnapshotCheckpoint[];
  canUndo: boolean;
  canRedo: boolean;
  applyQueueLocally: () => void;
  undo: () => void;
  redo: () => void;
  restoreCheckpoint: (checkpointId: string) => void;

  // Smart Rules & Direct Metadata Edits
  upsertSmartRule: (rule: SmartRule) => void;
  deleteSmartRule: (ruleId: string) => void;
  importSnapshotData: (incoming: LibrarySnapshot, mode: 'replace' | 'merge', label: string, sourceMode?: 'imported' | 'live') => void;
  resetToSampleLibrary: () => void;
  updateTrackAtvCandidate: (trackId: string, candidate: Track['atvCandidate']) => void;

  // Local Bridge (Real YTM Account Sync)
  bridge: BridgeState;
  setBridgeUrl: (url: string) => void;
  testBridgeConnection: (customUrl?: string) => Promise<boolean>;
  pullFromLiveAccount: () => Promise<boolean>;
  isPulling: boolean;
  executionResults: Record<string, ExecutionItemResult>;
  isExecuting: boolean;
  executeQueueOnBridge: (opts: { dryRun: boolean; delaySec: number; onlyOpIds?: string[] }) => Promise<void>;
  abortExecution: () => void;
  searchAtvViaBridge: (query: string) => Promise<Track['atvCandidate'] | null>;

  // Toasts
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone'], undoAvailable?: boolean) => void;
  dismissToast: (id: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const initialLoaded = useMemo(() => loadWorkspace(), []);
  const initialSnapshot = useMemo<LibrarySnapshot>(
    () => initialLoaded?.snapshot ?? createSampleLibrary(),
    [initialLoaded]
  );

  const [workspaceMode, setWorkspaceMode] = useState<'sandbox' | 'live' | 'imported'>(
    initialLoaded?.workspaceMode ?? 'sandbox'
  );
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>(initialSnapshot);
  const [queue, setQueue] = useState<StagedOperation[]>(initialLoaded?.queue ?? []);
  const [past, setPast] = useState<SnapshotCheckpoint[]>([
    {
      id: uid('chk'),
      label: initialLoaded ? 'Session loaded' : 'Initial sandbox snapshot',
      timestamp: new Date().toISOString(),
      data: initialSnapshot,
    },
  ]);
  const [future, setFuture] = useState<SnapshotCheckpoint[]>([]);

  const [activeView, setActiveViewState] = useState<ViewId>('overview');
  const [libraryPreset, setLibraryPreset] = useState<LibraryFilterPreset | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [inspectedTrackId, setInspectedTrackId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Bridge state
  const [bridge, setBridge] = useState<BridgeState>({
    url: initialLoaded?.bridgeUrl || 'http://127.0.0.1:8765',
    status: 'disconnected',
  });
  const [isPulling, setIsPulling] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionResults, setExecutionResults] = useState<Record<string, ExecutionItemResult>>({});
  const abortRef = useRef(false);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'neutral', undoAvailable = false) => {
    const id = uid('tst');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone, undoAvailable }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist workspace safely
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspace({ snapshot, queue, workspaceMode, bridgeUrl: bridge.url });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [snapshot, queue, workspaceMode, bridge.url]);

  const commitSnapshot = useCallback((next: LibrarySnapshot, label: string) => {
    setPast((prev) => [
      ...prev.slice(-19),
      { id: uid('chk'), label, timestamp: new Date().toISOString(), data: next },
    ]);
    setFuture([]);
    setSnapshot(next);
  }, []);

  const undo = useCallback(() => {
    setPast((prev) => {
      if (prev.length <= 1) return prev;
      const current = prev[prev.length - 1];
      const previous = prev[prev.length - 2];
      setFuture((f) => [current, ...f]);
      setSnapshot(previous.data);
      pushToast(`Undid: ${current.label}`, 'neutral');
      return prev.slice(0, -1);
    });
  }, [pushToast]);

  const redo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const [restored, ...rest] = prev;
      setPast((p) => [...p, restored]);
      setSnapshot(restored.data);
      pushToast(`Redid: ${restored.label}`, 'neutral');
      return rest;
    });
  }, [pushToast]);

  const restoreCheckpoint = useCallback(
    (checkpointId: string) => {
      const target = past.find((c) => c.id === checkpointId);
      if (!target) return;
      commitSnapshot(target.data, `Restored "${target.label}"`);
      pushToast(`Restored snapshot: ${target.label}`, 'success');
    },
    [past, commitSnapshot, pushToast]
  );

  // Global keyboard shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
        return;
      }
      if (!inInput && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const setActiveView = useCallback((v: ViewId, preset?: LibraryFilterPreset) => {
    setActiveViewState(v);
    if (preset) {
      setLibraryPreset(preset);
    } else if (v !== 'library') {
      setLibraryPreset(null);
    }
  }, []);

  const clearLibraryPreset = useCallback(() => setLibraryPreset(null), []);

  const stageOperation = useCallback(
    (op: Omit<StagedOperation, 'id' | 'createdAt' | 'enabled'>) => {
      const entry: StagedOperation = {
        ...op,
        id: uid('op'),
        createdAt: new Date().toISOString(),
        enabled: true,
      };
      setQueue((prev) => [...prev, entry]);
      pushToast(`Staged: ${op.summary}`, op.destructive ? 'warning' : 'success');
    },
    [pushToast]
  );

  const stageOperationsBatch = useCallback(
    (ops: Omit<StagedOperation, 'id' | 'createdAt' | 'enabled'>[], toastMessage?: string) => {
      if (ops.length === 0) return;
      const entries: StagedOperation[] = ops.map((op) => ({
        ...op,
        id: uid('op'),
        createdAt: new Date().toISOString(),
        enabled: true,
      }));
      setQueue((prev) => [...prev, ...entries]);
      pushToast(toastMessage || `Staged ${entries.length} operations to dry-run queue`, 'success');
    },
    [pushToast]
  );

  const toggleQueueItem = useCallback((id: string) => {
    setQueue((prev) => prev.map((o) => (o.id === id ? { ...o, enabled: !o.enabled } : o)));
  }, []);

  const toggleAllQueueItems = useCallback((enabled: boolean) => {
    setQueue((prev) => prev.map((o) => ({ ...o, enabled })));
  }, []);

  const removeQueueItem = useCallback((id: string) => {
    setQueue((prev) => prev.filter((o) => o.id !== id));
    setExecutionResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const clearQueue = useCallback(() => {
    setQueue([]);
    setExecutionResults({});
    pushToast('Cleared staged queue', 'neutral');
  }, [pushToast]);

  const applyQueueLocally = useCallback(() => {
    const enabled = queue.filter((o) => o.enabled);
    if (enabled.length === 0) return;
    const next = applyOperationsToSnapshot(snapshot, enabled);
    commitSnapshot(next, `Applied ${enabled.length} staged operation${enabled.length === 1 ? '' : 's'}`);
    setQueue((prev) => prev.filter((o) => !o.enabled));
    setExecutionResults({});
    pushToast(
      `Applied ${enabled.length} change${enabled.length === 1 ? '' : 's'} to workspace`,
      'success',
      true
    );
  }, [queue, snapshot, commitSnapshot, pushToast]);

  const upsertSmartRule = useCallback(
    (rule: SmartRule) => {
      const nextRules = snapshot.smartRules.some((r) => r.id === rule.id)
        ? snapshot.smartRules.map((r) => (r.id === rule.id ? rule : r))
        : [...snapshot.smartRules, rule];
      commitSnapshot({ ...snapshot, smartRules: nextRules }, `Saved smart rule "${rule.name}"`);
      pushToast(`Saved smart rule "${rule.name}"`, 'success');
    },
    [snapshot, commitSnapshot, pushToast]
  );

  const deleteSmartRule = useCallback(
    (ruleId: string) => {
      const target = snapshot.smartRules.find((r) => r.id === ruleId);
      const nextRules = snapshot.smartRules.filter((r) => r.id !== ruleId);
      commitSnapshot({ ...snapshot, smartRules: nextRules }, `Deleted smart rule "${target?.name || ruleId}"`);
      pushToast(`Deleted smart rule`, 'neutral', true);
    },
    [snapshot, commitSnapshot, pushToast]
  );

  const importSnapshotData = useCallback(
    (
      incoming: LibrarySnapshot,
      mode: 'replace' | 'merge',
      label: string,
      sourceMode: 'imported' | 'live' = 'imported'
    ) => {
      if (mode === 'replace') {
        const mergedRules = incoming.smartRules.length > 0 ? incoming.smartRules : snapshot.smartRules;
        commitSnapshot({ ...incoming, smartRules: mergedRules }, label);
        setQueue([]);
        setExecutionResults({});
      } else {
        const existingTrackIds = new Set(snapshot.tracks.map((t) => t.id));
        const newTracks = incoming.tracks.filter((t) => !existingTrackIds.has(t.id));
        const existingPlIds = new Set(snapshot.playlists.map((p) => p.id));
        const newPlaylists = incoming.playlists.filter((p) => !existingPlIds.has(p.id));
        const existingArtistNames = new Set(snapshot.artists.map((a) => a.name.toLowerCase()));
        const newArtists = incoming.artists.filter((a) => !existingArtistNames.has(a.name.toLowerCase()));
        commitSnapshot(
          {
            tracks: [...snapshot.tracks, ...newTracks],
            playlists: [...snapshot.playlists, ...newPlaylists],
            artists: [...snapshot.artists, ...newArtists],
            smartRules: snapshot.smartRules,
          },
          label
        );
      }
      setWorkspaceMode(sourceMode);
      pushToast(`${label} (${incoming.tracks.length} tracks)`, 'success', true);
    },
    [snapshot, commitSnapshot, pushToast]
  );

  const resetToSampleLibrary = useCallback(() => {
    const fresh = createSampleLibrary();
    commitSnapshot(fresh, 'Reset to sandbox sample library');
    setWorkspaceMode('sandbox');
    setQueue([]);
    setExecutionResults({});
    pushToast('Reset workspace to sample library', 'neutral', true);
  }, [commitSnapshot, pushToast]);

  const updateTrackAtvCandidate = useCallback(
    (trackId: string, candidate: Track['atvCandidate']) => {
      setSnapshot((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, atvCandidate: candidate } : t)),
      }));
    },
    []
  );

  const setBridgeUrl = useCallback((url: string) => {
    setBridge((prev) => ({ ...prev, url }));
  }, []);

  const testBridgeConnection = useCallback(
    async (customUrl?: string): Promise<boolean> => {
      const targetUrl = (customUrl || bridge.url).replace(/\/+$/, '');
      setBridge((prev) => ({ ...prev, url: targetUrl, status: 'checking', error: undefined }));
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3500);
        const res = await fetch(`${targetUrl}/health`, { signal: controller.signal });
        window.clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data.ok) throw new Error('Bridge returned unhealthy status.');
        setBridge({
          url: targetUrl,
          status: 'connected',
          accountName: data.accountName || 'YouTube Music Account',
          accountHandle: data.accountHandle || '',
          ytmusicapiVersion: data.ytmusicapiVersion || 'installed',
        });
        pushToast(`Connected to ${data.accountName || 'YouTube Music'} via local bridge`, 'success');
        return true;
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'AbortError'
            ? 'Connection timed out — make sure cuedeck_bridge.py is running locally.'
            : 'Could not reach local bridge. Start cuedeck_bridge.py on 127.0.0.1:8765 and try again.';
        setBridge((prev) => ({ ...prev, status: 'error', error: msg }));
        return false;
      }
    },
    [bridge.url, pushToast]
  );

  const pullFromLiveAccount = useCallback(async (): Promise<boolean> => {
    const targetUrl = bridge.url.replace(/\/+$/, '');
    setIsPulling(true);
    try {
      const res = await fetch(`${targetUrl}/pull`);
      if (!res.ok) throw new Error(`Bridge returned HTTP ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(String(data.error));
      importSnapshotData(
        {
          tracks: data.tracks || [],
          playlists: data.playlists || [],
          artists: data.artists || [],
          smartRules: snapshot.smartRules,
        },
        'replace',
        'Synced live library from YouTube Music',
        'live'
      );
      setBridge((prev) => ({ ...prev, status: 'connected', lastSyncedAt: new Date().toISOString(), error: undefined }));
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pull library';
      pushToast(`Live sync failed: ${msg}`, 'danger');
      return false;
    } finally {
      setIsPulling(false);
    }
  }, [bridge.url, importSnapshotData, snapshot.smartRules, pushToast]);

  const searchAtvViaBridge = useCallback(
    async (query: string): Promise<Track['atvCandidate'] | null> => {
      if (bridge.status !== 'connected') {
        pushToast('Connect local bridge to search live YouTube Music ATV tracks', 'warning');
        return null;
      }
      try {
        const res = await fetch(`${bridge.url.replace(/\/+$/, '')}/search-atv?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        const top = data.results?.[0];
        if (!top?.videoId) return null;
        return {
          id: top.videoId,
          title: top.title || query,
          artist: top.artists?.[0]?.name || 'Unknown Artist',
          album: top.album?.name || '',
          year: Number(top.year || 0),
          durationSec: Number(top.duration_seconds || 0),
          confidence: 'high',
          note: 'Live ytmusicapi song match',
        };
      } catch {
        pushToast('Live ATV search failed', 'danger');
        return null;
      }
    },
    [bridge, pushToast]
  );

  const executeQueueOnBridge = useCallback(
    async ({ dryRun, delaySec, onlyOpIds }: { dryRun: boolean; delaySec: number; onlyOpIds?: string[] }) => {
      const targetUrl = bridge.url.replace(/\/+$/, '');
      const targets = queue.filter((o) => o.enabled && (!onlyOpIds || onlyOpIds.includes(o.id)));
      if (targets.length === 0) return;

      abortRef.current = false;
      setIsExecuting(true);
      const initial: Record<string, ExecutionItemResult> = {};
      targets.forEach((op) => {
        initial[op.id] = { opId: op.id, status: 'pending' };
      });
      setExecutionResults((prev) => ({ ...prev, ...initial }));

      let doneCount = 0;
      let failedCount = 0;
      const succeededOps: StagedOperation[] = [];

      for (const op of targets) {
        if (abortRef.current) {
          setExecutionResults((prev) => ({
            ...prev,
            [op.id]: { opId: op.id, status: 'skipped', message: 'Aborted by user' },
          }));
          continue;
        }
        setExecutionResults((prev) => ({
          ...prev,
          [op.id]: { opId: op.id, status: 'running' },
        }));

        try {
          const res = await fetch(`${targetUrl}/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ operation: op, dryRun, delaySec }),
          });
          const data = await res.json();
          const status: ExecutionItemResult['status'] =
            data.status === 'done' ? 'done' : data.status === 'skipped' ? 'skipped' : 'failed';
          setExecutionResults((prev) => ({
            ...prev,
            [op.id]: { opId: op.id, status, message: data.message, ranAt: new Date().toISOString() },
          }));
          if (status === 'done') {
            doneCount++;
            succeededOps.push(op);
          } else if (status === 'failed') {
            failedCount++;
          }
        } catch (err) {
          failedCount++;
          setExecutionResults((prev) => ({
            ...prev,
            [op.id]: {
              opId: op.id,
              status: 'failed',
              message: err instanceof Error ? err.message : 'Network error talking to local bridge',
              ranAt: new Date().toISOString(),
            },
          }));
        }
      }

      setIsExecuting(false);
      if (!dryRun && succeededOps.length > 0) {
        const nextSnap = applyOperationsToSnapshot(snapshot, succeededOps);
        commitSnapshot(nextSnap, `Pushed ${succeededOps.length} change(s) to YouTube Music`);
        const doneIds = new Set(succeededOps.map((o) => o.id));
        setQueue((prev) => prev.filter((o) => !doneIds.has(o.id)));
      }
      pushToast(
        dryRun
          ? `Dry run finished: ${doneCount} verified, ${failedCount} failed`
          : `Live push finished: ${doneCount} updated, ${failedCount} failed`,
        failedCount > 0 ? 'warning' : 'success'
      );
    },
    [bridge.url, queue, snapshot, commitSnapshot, pushToast]
  );

  const abortExecution = useCallback(() => {
    abortRef.current = true;
  }, []);

  const trackMap = useMemo(() => new Map(snapshot.tracks.map((t) => [t.id, t])), [snapshot.tracks]);
  const audit = useMemo(
    () => computeHealthAudit(snapshot.tracks, snapshot.playlists, snapshot.artists),
    [snapshot.tracks, snapshot.playlists, snapshot.artists]
  );
  const enabledQueueCount = useMemo(() => queue.filter((o) => o.enabled).length, [queue]);

  const value: WorkspaceContextValue = {
    activeView,
    setActiveView,
    libraryPreset,
    clearLibraryPreset,
    sidebarCollapsed,
    setSidebarCollapsed,
    globalSearch,
    setGlobalSearch,
    inspectedTrackId,
    setInspectedTrackId,
    commandPaletteOpen,
    setCommandPaletteOpen,
    importModalOpen,
    setImportModalOpen,
    workspaceMode,
    snapshot,
    tracks: snapshot.tracks,
    trackMap,
    playlists: snapshot.playlists,
    artists: snapshot.artists,
    smartRules: snapshot.smartRules,
    audit,
    queue,
    enabledQueueCount,
    stageOperation,
    stageOperationsBatch,
    toggleQueueItem,
    toggleAllQueueItems,
    removeQueueItem,
    clearQueue,
    checkpoints: past,
    canUndo: past.length > 1,
    canRedo: future.length > 0,
    applyQueueLocally,
    undo,
    redo,
    restoreCheckpoint,
    upsertSmartRule,
    deleteSmartRule,
    importSnapshotData,
    resetToSampleLibrary,
    updateTrackAtvCandidate,
    bridge,
    setBridgeUrl,
    testBridgeConnection,
    pullFromLiveAccount,
    isPulling,
    executionResults,
    isExecuting,
    executeQueueOnBridge,
    abortExecution,
    searchAtvViaBridge,
    toasts,
    pushToast,
    dismissToast,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
