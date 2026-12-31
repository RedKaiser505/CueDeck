import type { ArtistRecord, Playlist, SmartPredicate, SmartRule, Track } from '../types/ytm';

export function uid(prefix = 'op'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDelta(diffSeconds: number): string {
  const abs = Math.abs(diffSeconds);
  if (abs === 0) return '0:00';
  const mins = Math.floor(abs / 60);
  const secs = Math.floor(abs % 60);
  const sign = diffSeconds > 0 ? '+' : '−';
  return `${sign}${mins}:${String(secs).padStart(2, '0')}`;
}

export function normalizeTitleForMatch(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*\(.*?(official|video|audio|remaster|lyric|live|acoustic|flac|cd rip|slowed|reverb|feat\.?|ft\.?|home demo).*?\)\s*/gi, ' ')
    .replace(/\s*\[.*?(official|video|audio|remaster|lyric|live|acoustic|flac|cd rip|slowed|reverb).*?\]\s*/gi, ' ')
    .replace(/\b(official video|official music video|official audio|lyrics? video|remastered|feat\.?|ft\.?)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArtistForMatch(artist: string): string {
  return artist
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+(feat\.|ft\.|featuring|x|with)\s+.+$/i, '')
    .replace(/,\s*(?!The Creator).+$/i, '')
    .trim();
}

export type DuplicateKeepRule = 'prefer_atv' | 'best_metadata' | 'oldest_saved' | 'most_played';

export interface DuplicateCluster {
  key: string;
  normalizedTitle: string;
  canonicalArtist: string;
  tracks: Track[];
  keepId: string;
  removeIds: string[];
}

const mediaRank: Record<Track['mediaType'], number> = {
  atv: 4,
  omv: 3,
  upload: 2,
  ugc: 1,
  non_music: 0,
};

function scoreTrackForKeep(track: Track, rule: DuplicateKeepRule): number {
  const availableBonus = track.availability === 'available' ? 1000 : 0;
  if (rule === 'prefer_atv') {
    return availableBonus + mediaRank[track.mediaType] * 100 + (track.album ? 20 : 0) + track.playCount * 0.1;
  }
  if (rule === 'best_metadata') {
    const meta = (track.album ? 30 : 0) + (track.year > 0 ? 20 : 0) + (track.tags.length * 5) + mediaRank[track.mediaType] * 15;
    return availableBonus + meta;
  }
  if (rule === 'oldest_saved') {
    const ts = Date.parse(track.addedAt || '2099-01-01');
    return availableBonus + (1e15 - ts) / 1e10;
  }
  return availableBonus + track.playCount * 10 + mediaRank[track.mediaType];
}

export function findDuplicateClusters(tracks: Track[], rule: DuplicateKeepRule = 'prefer_atv'): DuplicateCluster[] {
  const map = new Map<string, Track[]>();
  for (const t of tracks) {
    if (t.availability !== 'available' || t.mediaType === 'non_music') continue;
    const normTitle = normalizeTitleForMatch(t.title);
    const normArtist = normalizeArtistForMatch(t.canonicalArtist || t.rawArtist).toLowerCase();
    if (!normTitle || normTitle.length < 3 || normArtist === 'unknown artist') continue;
    const key = `${normArtist}::${normTitle}`;
    const existing = map.get(key) || [];
    existing.push(t);
    map.set(key, existing);
  }

  const clusters: DuplicateCluster[] = [];
  for (const [key, list] of map.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => scoreTrackForKeep(b, rule) - scoreTrackForKeep(a, rule));
    clusters.push({
      key,
      normalizedTitle: normalizeTitleForMatch(sorted[0].title),
      canonicalArtist: sorted[0].canonicalArtist || sorted[0].rawArtist,
      tracks: sorted,
      keepId: sorted[0].id,
      removeIds: sorted.slice(1).map((x) => x.id),
    });
  }
  return clusters.sort((a, b) => b.tracks.length - a.tracks.length || a.canonicalArtist.localeCompare(b.canonicalArtist));
}

export function findOmvAtvPairs(tracks: Track[]): Track[] {
  return tracks.filter((t) => t.availability === 'available' && Boolean(t.atvCandidate));
}

export interface LikesBreakdown {
  pureMusic: Track[];
  musicVideos: Track[];
  nonMusic: Track[];
  unavailable: Track[];
  ytOnlyLikes: Track[];
}

export function classifyLikes(tracks: Track[]): LikesBreakdown {
  const ytmLiked = tracks.filter((t) => t.likedScopes.includes('ytm'));
  const ytOnly = tracks.filter((t) => t.likedScopes.includes('yt') && !t.likedScopes.includes('ytm'));
  return {
    pureMusic: ytmLiked.filter((t) => t.availability === 'available' && (t.mediaType === 'atv' || t.mediaType === 'upload')),
    musicVideos: ytmLiked.filter((t) => t.availability === 'available' && (t.mediaType === 'omv' || t.mediaType === 'ugc')),
    nonMusic: ytmLiked.filter((t) => t.mediaType === 'non_music'),
    unavailable: ytmLiked.filter((t) => t.availability !== 'available'),
    ytOnlyLikes: ytOnly,
  };
}

export interface ArtistCluster {
  canonicalName: string;
  artistRecord?: ArtistRecord;
  rawVariants: { name: string; count: number }[];
  trackIds: string[];
  fragmented: boolean;
  followed: boolean;
}

export function clusterArtists(tracks: Track[], artists: ArtistRecord[]): ArtistCluster[] {
  const byCanonical = new Map<string, { variants: Map<string, number>; trackIds: string[] }>();
  for (const t of tracks) {
    if (t.mediaType === 'non_music') continue;
    const key = t.canonicalArtist || normalizeArtistForMatch(t.rawArtist);
    if (!key || key === 'Unknown Artist') continue;
    const bucket = byCanonical.get(key) || { variants: new Map<string, number>(), trackIds: [] as string[] };
    bucket.variants.set(t.rawArtist, (bucket.variants.get(t.rawArtist) || 0) + 1);
    bucket.trackIds.push(t.id);
    byCanonical.set(key, bucket);
  }

  const recordByName = new Map(artists.map((a) => [a.name.toLowerCase(), a]));
  const result: ArtistCluster[] = [];

  for (const [canonicalName, bucket] of byCanonical.entries()) {
    const rawVariants = Array.from(bucket.variants.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    const hasNoisyName = rawVariants.some((v) => v.name !== canonicalName);
    const rec = recordByName.get(canonicalName.toLowerCase());
    result.push({
      canonicalName,
      artistRecord: rec,
      rawVariants,
      trackIds: bucket.trackIds,
      fragmented: rawVariants.length > 1 || hasNoisyName,
      followed: rec?.followed ?? false,
    });
  }

  return result.sort((a, b) => Number(b.fragmented) - Number(a.fragmented) || b.trackIds.length - a.trackIds.length);
}

export function validateRegex(pattern: string): { valid: boolean; error?: string } {
  if (!pattern) return { valid: true };
  try {
    new RegExp(pattern, 'i');
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid regular expression' };
  }
}

function evaluatePredicate(pred: SmartPredicate, track: Track, playlistMembership: Map<string, Set<string>>): boolean {
  const rawVal = pred.value.trim();
  const fieldValue: string | number | boolean = (() => {
    switch (pred.field) {
      case 'mediaType': return track.mediaType;
      case 'source': return track.source;
      case 'availability': return track.availability;
      case 'title': return track.title;
      case 'artist': return `${track.canonicalArtist} ${track.rawArtist}`;
      case 'album': return track.album;
      case 'year': return track.year;
      case 'durationSec': return track.durationSec;
      case 'playCount': return track.playCount;
      case 'explicit': return track.explicit;
      case 'tag': return track.tags.join(' ');
      case 'inPlaylist': return Array.from(playlistMembership.get(track.id) || []).join(' ');
    }
  })();

  if (pred.operator === 'is_true') return Boolean(fieldValue);
  if (pred.operator === 'is_false') return !fieldValue;

  if (pred.operator === 'gt' || pred.operator === 'lt') {
    const numField = Number(fieldValue);
    const numTarget = Number(rawVal);
    if (Number.isNaN(numTarget)) return true;
    return pred.operator === 'gt' ? numField > numTarget : numField < numTarget;
  }

  const strField = String(fieldValue).toLowerCase();
  const strTarget = rawVal.toLowerCase();

  if (pred.operator === 'equals') return strField === strTarget;
  if (pred.operator === 'not_equals') return strField !== strTarget;
  if (pred.operator === 'contains') return strField.includes(strTarget);
  if (pred.operator === 'not_contains') return !strField.includes(strTarget);
  if (pred.operator === 'regex') {
    if (!rawVal) return true;
    try {
      return new RegExp(rawVal, 'i').test(String(fieldValue));
    } catch {
      return false;
    }
  }
  return false;
}

export function evaluateSmartRule(rule: SmartRule, tracks: Track[], playlists: Playlist[]): Track[] {
  const membership = new Map<string, Set<string>>();
  for (const pl of playlists) {
    for (const tid of pl.trackIds) {
      const set = membership.get(tid) || new Set<string>();
      set.add(pl.title);
      set.add(pl.id);
      membership.set(tid, set);
    }
  }

  if (rule.predicates.length === 0) return tracks;
  return tracks.filter((track) =>
    rule.match === 'all'
      ? rule.predicates.every((p) => evaluatePredicate(p, track, membership))
      : rule.predicates.some((p) => evaluatePredicate(p, track, membership))
  );
}

export interface HealthAuditSummary {
  totalTracks: number;
  atvCount: number;
  omvCount: number;
  ugcCount: number;
  uploadCount: number;
  nonMusicCount: number;
  unavailableCount: number;
  duplicateClusters: number;
  duplicateExtraCount: number;
  omvUpgradeCount: number;
  nonMusicLikedCount: number;
  fragmentedArtistCount: number;
  orphanLibraryCount: number;
  historyCount: number;
}

export function computeHealthAudit(tracks: Track[], playlists: Playlist[], artists: ArtistRecord[]): HealthAuditSummary {
  const userPlaylistIds = new Set<string>();
  for (const p of playlists) {
    if (p.kind !== 'auto') {
      p.trackIds.forEach((id) => userPlaylistIds.add(id));
    }
  }
  const dupes = findDuplicateClusters(tracks, 'prefer_atv');
  const omvPairs = findOmvAtvPairs(tracks);
  const likes = classifyLikes(tracks);
  const artistClusters = clusterArtists(tracks, artists);

  return {
    totalTracks: tracks.length,
    atvCount: tracks.filter((t) => t.mediaType === 'atv').length,
    omvCount: tracks.filter((t) => t.mediaType === 'omv').length,
    ugcCount: tracks.filter((t) => t.mediaType === 'ugc').length,
    uploadCount: tracks.filter((t) => t.mediaType === 'upload').length,
    nonMusicCount: tracks.filter((t) => t.mediaType === 'non_music').length,
    unavailableCount: tracks.filter((t) => t.availability !== 'available').length,
    duplicateClusters: dupes.length,
    duplicateExtraCount: dupes.reduce((acc, c) => acc + c.removeIds.length, 0),
    omvUpgradeCount: omvPairs.length,
    nonMusicLikedCount: likes.nonMusic.length,
    fragmentedArtistCount: artistClusters.filter((c) => c.fragmented).length,
    orphanLibraryCount: tracks.filter(
      (t) => t.source === 'library' && t.availability === 'available' && !userPlaylistIds.has(t.id)
    ).length,
    historyCount: tracks.filter((t) => t.source === 'history').length,
  };
}

export type PlaylistSortKey = 'artist_album' | 'title' | 'duration' | 'year' | 'addedAt' | 'playCount' | 'type_audio_first';

export function sortPlaylistTracks(
  trackIds: string[],
  trackMap: Map<string, Track>,
  sortKey: PlaylistSortKey,
  direction: 'asc' | 'desc' = 'asc'
): string[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...trackIds].sort((idA, idB) => {
    const a = trackMap.get(idA);
    const b = trackMap.get(idB);
    if (!a || !b) return 0;
    let cmp = 0;
    switch (sortKey) {
      case 'artist_album':
        cmp = a.canonicalArtist.localeCompare(b.canonicalArtist) ||
          a.year - b.year ||
          a.album.localeCompare(b.album) ||
          a.title.localeCompare(b.title);
        break;
      case 'title':
        cmp = a.title.localeCompare(b.title);
        break;
      case 'duration':
        cmp = a.durationSec - b.durationSec;
        break;
      case 'year':
        cmp = a.year - b.year;
        break;
      case 'addedAt':
        cmp = a.addedAt.localeCompare(b.addedAt);
        break;
      case 'playCount':
        cmp = a.playCount - b.playCount;
        break;
      case 'type_audio_first':
        cmp = mediaRank[b.mediaType] - mediaRank[a.mediaType] || a.canonicalArtist.localeCompare(b.canonicalArtist);
        break;
    }
    return cmp * factor;
  });
}

export function artistSpacedShuffle(trackIds: string[], trackMap: Map<string, Track>): string[] {
  const groups = new Map<string, string[]>();
  for (const id of trackIds) {
    const artist = trackMap.get(id)?.canonicalArtist || 'unknown';
    const arr = groups.get(artist) || [];
    arr.push(id);
    groups.set(artist, arr);
  }
  // Shuffle within each artist group
  for (const arr of groups.values()) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }
  const result: string[] = [];
  let lastArtist = '';
  while (result.length < trackIds.length) {
    const available = Array.from(groups.entries())
      .filter(([, arr]) => arr.length > 0)
      .sort((a, b) => b[1].length - a[1].length);
    if (available.length === 0) break;
    let chosen = available.find(([artist]) => artist !== lastArtist);
    if (!chosen) chosen = available[0];
    const [artist, arr] = chosen;
    result.push(arr.shift()!);
    lastArtist = artist;
  }
  return result;
}

export interface PlaylistDiffResult {
  onlyA: string[];
  onlyB: string[];
  shared: string[];
}

export function diffPlaylists(a: Playlist, b: Playlist): PlaylistDiffResult {
  const setA = new Set(a.trackIds);
  const setB = new Set(b.trackIds);
  return {
    onlyA: a.trackIds.filter((id) => !setB.has(id)),
    onlyB: b.trackIds.filter((id) => !setA.has(id)),
    shared: Array.from(setA).filter((id) => setB.has(id)),
  };
}

export type SplitMode = 'decade' | 'mediaType' | 'primaryTag' | 'chunk';

export interface SplitGroup {
  name: string;
  trackIds: string[];
}

export function splitPlaylistPreview(
  playlist: Playlist,
  trackMap: Map<string, Track>,
  mode: SplitMode,
  chunkSize = 5
): SplitGroup[] {
  if (mode === 'chunk') {
    const size = Math.max(2, chunkSize);
    const groups: SplitGroup[] = [];
    for (let i = 0; i < playlist.trackIds.length; i += size) {
      groups.push({
        name: `${playlist.title} — Part ${Math.floor(i / size) + 1}`,
        trackIds: playlist.trackIds.slice(i, i + size),
      });
    }
    return groups;
  }

  const map = new Map<string, string[]>();
  for (const id of playlist.trackIds) {
    const t = trackMap.get(id);
    if (!t) continue;
    let key = 'Other';
    if (mode === 'decade') {
      key = t.year > 0 ? `${Math.floor(t.year / 10) * 10}s` : 'Unknown Year';
    } else if (mode === 'mediaType') {
      key = t.mediaType === 'atv' ? 'Audio-Only (ATV)' :
        t.mediaType === 'omv' ? 'Music Videos (OMV)' :
        t.mediaType === 'upload' ? 'Uploads' :
        t.mediaType === 'non_music' ? 'Non-Music Videos' : 'UGC / Lyric Videos';
    } else if (mode === 'primaryTag') {
      key = t.tags[0] ? `${t.tags[0]}` : 'Untagged';
    }
    const list = map.get(key) || [];
    list.push(id);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([label, trackIds]) => ({
      name: `${playlist.title} — ${label}`,
      trackIds,
    }));
}

export function csvEscape(value: string | number | boolean): string {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function getMediaTypeLabel(type: Track['mediaType']): string {
  switch (type) {
    case 'atv': return 'Audio (ATV)';
    case 'omv': return 'Video (OMV)';
    case 'ugc': return 'UGC / Lyric';
    case 'upload': return 'Upload';
    case 'non_music': return 'Non-Music';
  }
}

export function getAvailabilityLabel(status: Track['availability']): string {
  switch (status) {
    case 'available': return 'Available';
    case 'unavailable': return 'Deleted';
    case 'region_locked': return 'Region Locked';
    case 'private': return 'Private';
  }
}
