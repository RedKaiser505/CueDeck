import type { LibrarySnapshot, Playlist, Track } from '../types/ytm';
import { normalizeArtistForMatch, uid } from './analysis';

export interface ParsedImportPreview {
  format: 'cuedeck_json' | 'takeout_csv' | 'generic_csv' | 'json_array';
  headers: string[];
  rowCount: number;
  sampleRows: Record<string, string>[];
  snapshot: LibrarySnapshot;
  warnings: string[];
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur.trim());
        cur = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        if (ch === '\r') i++;
        row.push(cur.trim());
        if (row.some((cell) => cell.length > 0)) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function findColumn(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().trim());
  for (const cand of candidates) {
    const idx = lower.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseImportFile(filename: string, rawText: string): ParsedImportPreview {
  const warnings: string[] = [];
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('File is empty.');
  }

  // JSON handling (CueDeck export, cuedeck_pull.py dump, or raw array)
  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const data = parsed.snapshot || parsed;
    if (Array.isArray(data.tracks)) {
      const tracks: Track[] = data.tracks.map((t: Partial<Track>) => ({
        id: String(t.id || uid('vid')),
        title: String(t.title || '[Untitled]'),
        rawArtist: String(t.rawArtist || t.canonicalArtist || 'Unknown Artist'),
        canonicalArtist: String(t.canonicalArtist || normalizeArtistForMatch(String(t.rawArtist || 'Unknown Artist'))),
        album: String(t.album || ''),
        year: Number(t.year || 0),
        durationSec: Number(t.durationSec || 0),
        source: (t.source as Track['source']) || 'library',
        mediaType: (t.mediaType as Track['mediaType']) || 'atv',
        availability: (t.availability as Track['availability']) || 'available',
        explicit: Boolean(t.explicit),
        likedScopes: Array.isArray(t.likedScopes) ? t.likedScopes : [],
        playCount: Number(t.playCount || 0),
        addedAt: String(t.addedAt || new Date().toISOString().slice(0, 10)),
        tags: Array.isArray(t.tags) ? t.tags : [],
        uploadEntityId: t.uploadEntityId,
        feedbackToken: t.feedbackToken,
        atvCandidate: t.atvCandidate,
      }));
      const playlists: Playlist[] = Array.isArray(data.playlists) ? data.playlists : [];
      const sampleRows = tracks.slice(0, 5).map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.rawArtist,
        type: t.mediaType,
      }));
      return {
        format: 'cuedeck_json',
        headers: ['id', 'title', 'artist', 'type'],
        rowCount: tracks.length,
        sampleRows,
        snapshot: {
          tracks,
          playlists,
          artists: Array.isArray(data.artists) ? data.artists : [],
          smartRules: Array.isArray(data.smartRules) ? data.smartRules : [],
        },
        warnings,
      };
    }

    if (Array.isArray(parsed)) {
      const tracks: Track[] = parsed.map((it: Record<string, unknown>) => ({
        id: String(it.videoId || it.id || uid('vid')),
        title: String(it.title || it.name || '[Untitled]'),
        rawArtist: String(it.artist || it.channel || 'Unknown Artist'),
        canonicalArtist: normalizeArtistForMatch(String(it.artist || it.channel || 'Unknown Artist')),
        album: String(it.album || ''),
        year: Number(it.year || 0),
        durationSec: Number(it.durationSec || it.duration_seconds || 0),
        source: 'library',
        mediaType: 'atv',
        availability: 'available',
        explicit: Boolean(it.isExplicit || it.explicit),
        likedScopes: [],
        playCount: 0,
        addedAt: new Date().toISOString().slice(0, 10),
        tags: [],
      }));
      return {
        format: 'json_array',
        headers: ['id', 'title', 'artist'],
        rowCount: tracks.length,
        sampleRows: tracks.slice(0, 5).map((t) => ({ id: t.id, title: t.title, artist: t.rawArtist })),
        snapshot: { tracks, playlists: [], artists: [], smartRules: [] },
        warnings: ['Detected flat JSON array — imported tracks without playlist hierarchy.'],
      };
    }
    throw new Error('JSON did not contain a tracks array or CueDeck snapshot.');
  }

  // CSV handling (Google Takeout or generic track export)
  const rows = parseCsvLines(trimmed);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }
  const headers = rows[0];
  const bodyRows = rows.slice(1);
  const idxId = findColumn(headers, ['video id', 'videoid', 'id']);
  const idxTitle = findColumn(headers, ['song title', 'title', 'track']);
  const idxArtist = findColumn(headers, ['artist name', 'artist', 'channel']);
  const idxAlbum = findColumn(headers, ['album title', 'album']);
  const idxYear = findColumn(headers, ['year']);
  const idxDur = findColumn(headers, ['duration', 'seconds']);
  const idxDate = findColumn(headers, ['timestamp', 'added', 'date']);
  const isTakeout = headers.some((h) => h.toLowerCase().includes('video id') || h.toLowerCase().includes('playlist video creation'));

  if (idxTitle === -1 && idxId === -1) {
    throw new Error('Could not find a Title or Video ID column in this CSV.');
  }

  const tracks: Track[] = bodyRows.map((cols) => {
    const id = idxId >= 0 && cols[idxId] ? cols[idxId] : uid('csv');
    const title = idxTitle >= 0 && cols[idxTitle] ? cols[idxTitle] : '[Untitled]';
    const rawArtist = idxArtist >= 0 && cols[idxArtist] ? cols[idxArtist] : 'Unknown Artist';
    return {
      id,
      title,
      rawArtist,
      canonicalArtist: normalizeArtistForMatch(rawArtist),
      album: idxAlbum >= 0 ? cols[idxAlbum] || '' : '',
      year: idxYear >= 0 ? Number(cols[idxYear] || 0) || 0 : 0,
      durationSec: idxDur >= 0 ? Number(cols[idxDur] || 0) || 0 : 0,
      source: 'library',
      mediaType: title.toLowerCase().includes('official video') ? 'omv' : 'atv',
      availability: title.toLowerCase().includes('deleted video') ? 'unavailable' : 'available',
      explicit: false,
      likedScopes: [],
      playCount: 0,
      addedAt: idxDate >= 0 && cols[idxDate] ? cols[idxDate].slice(0, 10) : new Date().toISOString().slice(0, 10),
      tags: [],
    };
  });

  if (idxArtist === -1) warnings.push('No Artist column detected — defaulted to Unknown Artist.');
  const playlistTitle = filename.replace(/\.(csv|json)$/i, '').replace(/[-_]+/g, ' ').trim();
  const playlists: Playlist[] = isTakeout
    ? [{
        id: uid('pl'),
        title: playlistTitle || 'Imported Takeout Playlist',
        description: `Imported from ${filename}`,
        visibility: 'private',
        kind: 'user',
        trackIds: tracks.map((t) => t.id),
        updatedAt: new Date().toISOString().slice(0, 10),
      }]
    : [];

  return {
    format: isTakeout ? 'takeout_csv' : 'generic_csv',
    headers,
    rowCount: tracks.length,
    sampleRows: bodyRows.slice(0, 5).map((r) => {
      const obj: Record<string, string> = {};
      headers.slice(0, 5).forEach((h, i) => {
        obj[h] = r[i] || '';
      });
      return obj;
    }),
    snapshot: { tracks, playlists, artists: [], smartRules: [] },
    warnings,
  };
}
