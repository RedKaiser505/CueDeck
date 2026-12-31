import type { LibrarySnapshot, StagedOperation } from '../types/ytm';

const STORAGE_KEY = 'cuedeck_workspace_v1';

export interface PersistedPayload {
  snapshot: LibrarySnapshot;
  queue: StagedOperation[];
  workspaceMode: 'sandbox' | 'live' | 'imported';
  bridgeUrl: string;
}

export function loadWorkspace(): PersistedPayload | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedPayload;
    if (!parsed?.snapshot?.tracks || !Array.isArray(parsed.snapshot.tracks)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveWorkspace(payload: PersistedPayload): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Gracefully skip if browser storage quota is exceeded
  }
}

export function clearWorkspaceStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
