import type { Playlist, StagedOperation, Track } from '../types/ytm';
import { csvEscape } from './analysis';

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function generateBridgePythonScript(): string {
  return `#!/usr/bin/env python3
"""
CueDeck Local Companion Bridge (cuedeck_bridge.py)
--------------------------------------------------
Connects CueDeck directly to your REAL YouTube Music account using ytmusicapi.
Your browser.json session credentials stay 100% on your own computer.

Setup:
  pip install ytmusicapi
  ytmusicapi browser    # saves browser.json in this folder
  python cuedeck_bridge.py

Listens strictly on http://127.0.0.1:8765
"""

import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

try:
    import ytmusicapi
    from ytmusicapi import YTMusic
except ImportError:
    print("Missing dependency: run 'pip install ytmusicapi'")
    sys.exit(1)

AUTH_FILE = "browser.json"
HOST = "127.0.0.1"
PORT = 8765

try:
    ytm = YTMusic(AUTH_FILE)
except Exception as exc:
    print(f"Could not load {AUTH_FILE}: {exc}")
    print("Run 'ytmusicapi browser' first to create browser.json.")
    sys.exit(1)


def normalize_duration(raw):
    if not raw:
        return 0
    if isinstance(raw, (int, float)):
        return int(raw)
    parts = [int(p) for p in str(raw).split(":") if p.isdigit()]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return parts[0] if parts else 0


def map_item(item, source="library"):
    vid = item.get("videoId") or ""
    artists = item.get("artists") or []
    raw_artist = ", ".join(a.get("name", "") for a in artists if a.get("name")) or "Unknown Artist"
    canonical = artists[0].get("name", raw_artist) if artists else raw_artist
    vtype = item.get("videoType") or ""
    media_type = "atv" if vtype == "MUSIC_VIDEO_TYPE_ATV" else (
        "omv" if vtype == "MUSIC_VIDEO_TYPE_OMV" else (
        "upload" if source == "upload" else "ugc"))
    is_avail = item.get("isAvailable", True)
    return {
        "id": vid,
        "title": item.get("title") or "[Untitled]",
        "rawArtist": raw_artist,
        "canonicalArtist": canonical,
        "album": (item.get("album") or {}).get("name", "") if isinstance(item.get("album"), dict) else "",
        "year": int(item.get("year") or 0) if str(item.get("year") or "").isdigit() else 0,
        "durationSec": item.get("duration_seconds") or normalize_duration(item.get("duration")),
        "source": source,
        "mediaType": media_type,
        "availability": "available" if is_avail else "unavailable",
        "explicit": bool(item.get("isExplicit", False)),
        "likedScopes": ["ytm"] if item.get("likeStatus") == "LIKE" else [],
        "playCount": 0,
        "addedAt": time.strftime("%Y-%m-%d"),
        "tags": [],
        "uploadEntityId": item.get("entityId"),
        "feedbackToken": (item.get("feedbackTokens") or {}).get("remove") or item.get("feedbackToken"),
        "setVideoId": item.get("setVideoId"),
    }


def pull_full_library():
    tracks_by_id = {}

    for item in (ytm.get_library_songs(limit=None) or []):
        t = map_item(item, "library")
        if t["id"]:
            tracks_by_id[t["id"]] = t

    for item in (ytm.get_library_upload_songs(limit=None) or []):
        t = map_item(item, "upload")
        if t["id"]:
            tracks_by_id[t["id"]] = t

    liked_pl = ytm.get_liked_songs(limit=None) or {}
    for item in (liked_pl.get("tracks") or []):
        vid = item.get("videoId")
        if not vid:
            continue
        if vid in tracks_by_id:
            if "ytm" not in tracks_by_id[vid]["likedScopes"]:
                tracks_by_id[vid]["likedScopes"].append("ytm")
        else:
            t = map_item(item, "liked")
            t["likedScopes"] = ["yt", "ytm"]
            tracks_by_id[vid] = t

    for item in (ytm.get_history() or []):
        vid = item.get("videoId")
        if vid and vid not in tracks_by_id:
            tracks_by_id[vid] = map_item(item, "history")

    playlists = []
    for pl_meta in (ytm.get_library_playlists(limit=None) or []):
        pid = pl_meta.get("playlistId")
        if not pid:
            continue
        try:
            full = ytm.get_playlist(pid, limit=None)
        except Exception:
            continue
        track_ids = []
        for item in (full.get("tracks") or []):
            vid = item.get("videoId")
            if not vid:
                continue
            track_ids.append(vid)
            if vid not in tracks_by_id:
                tracks_by_id[vid] = map_item(item, "playlist_only")
        playlists.append({
            "id": pid,
            "title": full.get("title") or pl_meta.get("title") or "Untitled Playlist",
            "description": full.get("description") or "",
            "visibility": (full.get("privacy") or "PRIVATE").lower(),
            "kind": "auto" if pid in ("LM", "SE") else "user",
            "trackIds": track_ids,
            "updatedAt": time.strftime("%Y-%m-%d"),
        })

    artists = []
    for a in (ytm.get_library_subscriptions(limit=None) or []):
        if a.get("browseId"):
            artists.append({
                "id": a["browseId"],
                "name": a.get("artist") or a.get("name") or "Unknown",
                "channelId": a["browseId"],
                "followed": True,
                "genres": [],
                "aliases": [],
            })

    return {
        "tracks": list(tracks_by_id.values()),
        "playlists": playlists,
        "artists": artists,
        "smartRules": [],
        "syncedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def execute_operation(op, dry_run=True):
    cat = op.get("category")
    payload = op.get("payload") or {}
    ids = op.get("affectedIds") or []

    if dry_run:
        return {"status": "done", "message": f"[DRY RUN] Would run {cat} on {len(ids) or 1} item(s)"}

    if cat == "delete_upload":
        for eid in (payload.get("entityIds") or ids):
            ytm.delete_upload_entity(eid)
        return {"status": "done", "message": f"Deleted {len(ids)} upload(s)"}

    if cat == "unlike_scope":
        for vid in ids:
            ytm.rate_song(vid, "INDIFFERENT")
        return {"status": "done", "message": f"Removed like rating on {len(ids)} item(s)"}

    if cat == "delete_track":
        tokens = payload.get("feedbackTokens") or []
        if tokens:
            ytm.edit_song_library_status(feedbackTokens=tokens)
        else:
            for vid in ids:
                ytm.rate_song(vid, "INDIFFERENT")
        return {"status": "done", "message": f"Removed {len(ids)} track(s) from library/likes"}

    if cat == "clear_history":
        tokens = payload.get("feedbackTokens") or []
        if tokens:
            ytm.remove_history_items(tokens)
            return {"status": "done", "message": f"Cleared {len(tokens)} history item(s)"}
        return {"status": "skipped", "message": "No feedbackTokens supplied for history removal"}

    if cat == "swap_omv_to_atv":
        old_id = payload.get("oldId")
        new_id = payload.get("newId")
        if payload.get("removeOld") and old_id:
            ytm.rate_song(old_id, "INDIFFERENT")
        if new_id:
            ytm.rate_song(new_id, "LIKE")
        return {"status": "done", "message": f"Swapped {old_id} -> {new_id}"}

    if cat == "toggle_artist_follow":
        cid = payload.get("channelId")
        if not cid:
            return {"status": "skipped", "message": "Missing YouTube channelId for artist"}
        if payload.get("followed"):
            ytm.subscribe_artists([cid])
        else:
            ytm.unsubscribe_artists([cid])
        return {"status": "done", "message": "Updated artist subscription"}

    if cat in ("create_playlist", "merge_playlists", "materialize_smart_rule"):
        title = payload.get("title") or "CueDeck Playlist"
        desc = payload.get("description") or "Created with CueDeck"
        tids = payload.get("trackIds") or []
        ytm.create_playlist(title, desc, video_ids=tids)
        return {"status": "done", "message": f"Created playlist '{title}' ({len(tids)} tracks)"}

    if cat == "delete_playlist":
        pid = payload.get("playlistId")
        ytm.delete_playlist(pid)
        return {"status": "done", "message": f"Deleted playlist {pid}"}

    if cat == "add_to_playlist":
        pid = payload.get("playlistId")
        tids = payload.get("trackIds") or ids
        ytm.add_playlist_items(pid, tids)
        return {"status": "done", "message": f"Added {len(tids)} track(s) to playlist"}

    if cat == "split_playlist":
        groups = payload.get("groups") or []
        for g in groups:
            ytm.create_playlist(g["name"], "Split via CueDeck", video_ids=g.get("trackIds") or [])
        return {"status": "done", "message": f"Created {len(groups)} split playlists"}

    if cat in ("merge_artist", "update_tags"):
        return {"status": "skipped", "message": "Local CueDeck metadata rule (no YouTube API field)"}

    if cat in ("reorder_playlist", "dedupe_playlist", "remove_from_playlist"):
        return {"status": "skipped", "message": "Use setVideoId refresh via pull or apply_ytm_plan.py"}

    return {"status": "skipped", "message": f"Unsupported operation: {cat}"}


class BridgeHandler(BaseHTTPRequestHandler):
    def _send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(204, {})

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            info = {}
            try:
                info = ytm.get_account_info() or {}
            except Exception:
                pass
            return self._send_json(200, {
                "ok": True,
                "accountName": info.get("accountName", "YouTube Music Account"),
                "accountHandle": info.get("channelHandle", ""),
                "ytmusicapiVersion": getattr(ytmusicapi, "__version__", "installed"),
            })
        if parsed.path == "/pull":
            try:
                return self._send_json(200, pull_full_library())
            except Exception as exc:
                return self._send_json(500, {"error": str(exc)})
        if parsed.path == "/search-atv":
            qs = parse_qs(parsed.query)
            q = (qs.get("q") or [""])[0]
            results = ytm.search(q, filter="songs", limit=3) or []
            return self._send_json(200, {"results": results})
        return self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/execute":
            length = int(self.headers.get("Content-Length") or "0")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            op = body.get("operation") or {}
            dry_run = bool(body.get("dryRun", True))
            delay = float(body.get("delaySec", 0.35))
            try:
                res = execute_operation(op, dry_run=dry_run)
                if not dry_run and delay > 0:
                    time.sleep(delay)
                return self._send_json(200, res)
            except Exception as exc:
                return self._send_json(200, {"status": "failed", "message": str(exc)})
        return self._send_json(404, {"error": "Not found"})


if __name__ == "__main__":
    print(f"CueDeck local bridge listening on http://{HOST}:{PORT}")
    HTTPServer((HOST, PORT), BridgeHandler).serve_forever()
`;
}

export function generatePullPythonScript(): string {
  return `#!/usr/bin/env python3
"""
CueDeck Library Pull Script (cuedeck_pull.py)
Exports your real YouTube Music library to cuedeck_library.json so you can
import it into CueDeck without keeping a local server running.

Setup:
  pip install ytmusicapi
  ytmusicapi browser    # generates browser.json
  python cuedeck_pull.py
"""

import json
import time
from ytmusicapi import YTMusic

ytm = YTMusic("browser.json")

def to_sec(raw):
    if not raw:
        return 0
    if isinstance(raw, (int, float)):
        return int(raw)
    parts = [int(p) for p in str(raw).split(":") if p.isdigit()]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return parts[0] if parts else 0

tracks = {}
for src, items in [
    ("library", ytm.get_library_songs(limit=None) or []),
    ("upload", ytm.get_library_upload_songs(limit=None) or []),
    ("history", ytm.get_history() or []),
]:
    for it in items:
        vid = it.get("videoId")
        if not vid:
            continue
        artists = it.get("artists") or []
        raw_artist = ", ".join(a.get("name", "") for a in artists) or "Unknown Artist"
        tracks[vid] = {
            "id": vid,
            "title": it.get("title") or "[Untitled]",
            "rawArtist": raw_artist,
            "canonicalArtist": artists[0].get("name", raw_artist) if artists else raw_artist,
            "album": (it.get("album") or {}).get("name", "") if isinstance(it.get("album"), dict) else "",
            "year": int(it.get("year") or 0) if str(it.get("year") or "").isdigit() else 0,
            "durationSec": it.get("duration_seconds") or to_sec(it.get("duration")),
            "source": src,
            "mediaType": "atv" if it.get("videoType") == "MUSIC_VIDEO_TYPE_ATV" else ("upload" if src == "upload" else "omv"),
            "availability": "available" if it.get("isAvailable", True) else "unavailable",
            "explicit": bool(it.get("isExplicit", False)),
            "likedScopes": ["ytm"] if it.get("likeStatus") == "LIKE" else [],
            "playCount": 0,
            "addedAt": time.strftime("%Y-%m-%d"),
            "tags": [],
        }

playlists = []
for pl in (ytm.get_library_playlists(limit=None) or []):
    pid = pl.get("playlistId")
    if not pid:
        continue
    full = ytm.get_playlist(pid, limit=None)
    playlists.append({
        "id": pid,
        "title": full.get("title") or "Untitled",
        "description": full.get("description") or "",
        "visibility": (full.get("privacy") or "PRIVATE").lower(),
        "kind": "auto" if pid in ("LM", "SE") else "user",
        "trackIds": [t["videoId"] for t in (full.get("tracks") or []) if t.get("videoId")],
        "updatedAt": time.strftime("%Y-%m-%d"),
    })

out = {"tracks": list(tracks.values()), "playlists": playlists, "artists": [], "smartRules": []}
with open("cuedeck_library.json", "w", encoding="utf-8") as f:
    json.dump(out, f, indent=2)

print(f"Exported {len(tracks)} tracks and {len(playlists)} playlists to cuedeck_library.json")
`;
}

export function generateApplyPythonScript(ops: StagedOperation[], delaySec = 0.4): string {
  const enabled = ops.filter((o) => o.enabled);
  const opsJson = JSON.stringify(enabled, null, 2);
  return `#!/usr/bin/env python3
"""
CueDeck Apply Plan (apply_ytm_plan.py)
Generated ${new Date().toISOString()} — ${enabled.length} enabled operation(s).

Usage:
  python apply_ytm_plan.py           # DRY RUN (safe preview, writes nothing)
  python apply_ytm_plan.py --apply   # LIVE UPDATE to your YouTube Music account
"""

import argparse
import json
import time
from ytmusicapi import YTMusic

OPERATIONS = json.loads(r'''${opsJson.replace(/'''/g, "\\'\\'\\'")}''')

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Execute real changes on your YTM account")
    parser.add_argument("--auth", default="browser.json", help="Path to ytmusicapi browser.json")
    parser.add_argument("--delay", type=float, default=${delaySec}, help="Seconds between API calls")
    args = parser.parse_args()

    dry_run = not args.apply
    print(f"Mode: {'DRY RUN' if dry_run else 'LIVE APPLY'} | Operations: {len(OPERATIONS)}")
    ytm = None if dry_run else YTMusic(args.auth)
    results = []

    for i, op in enumerate(OPERATIONS, start=1):
        cat = op.get("category")
        summary = op.get("summary")
        payload = op.get("payload") or {}
        ids = op.get("affectedIds") or []
        print(f"[{i}/{len(OPERATIONS)}] {summary}")

        if dry_run:
            results.append({"id": op["id"], "status": "dry_run"})
            continue

        try:
            if cat == "delete_upload":
                for eid in (payload.get("entityIds") or ids):
                    ytm.delete_upload_entity(eid)
            elif cat == "unlike_scope":
                for vid in ids:
                    ytm.rate_song(vid, "INDIFFERENT")
            elif cat == "delete_track":
                tokens = payload.get("feedbackTokens") or []
                if tokens:
                    ytm.edit_song_library_status(feedbackTokens=tokens)
                else:
                    for vid in ids:
                        ytm.rate_song(vid, "INDIFFERENT")
            elif cat == "swap_omv_to_atv":
                if payload.get("removeOld") and payload.get("oldId"):
                    ytm.rate_song(payload["oldId"], "INDIFFERENT")
                if payload.get("newId"):
                    ytm.rate_song(payload["newId"], "LIKE")
            elif cat in ("create_playlist", "merge_playlists", "materialize_smart_rule"):
                ytm.create_playlist(
                    payload.get("title", "CueDeck Playlist"),
                    payload.get("description", "Created via CueDeck"),
                    video_ids=payload.get("trackIds", []),
                )
            elif cat == "delete_playlist":
                ytm.delete_playlist(payload["playlistId"])
            elif cat == "add_to_playlist":
                ytm.add_playlist_items(payload["playlistId"], payload.get("trackIds", ids))
            elif cat == "split_playlist":
                for g in payload.get("groups", []):
                    ytm.create_playlist(g["name"], "Split via CueDeck", video_ids=g.get("trackIds", []))
            elif cat == "clear_history":
                tokens = payload.get("feedbackTokens") or []
                if tokens:
                    ytm.remove_history_items(tokens)
            elif cat == "toggle_artist_follow" and payload.get("channelId"):
                if payload.get("followed"):
                    ytm.subscribe_artists([payload["channelId"]])
                else:
                    ytm.unsubscribe_artists([payload["channelId"]])
            else:
                print(f"  -> Skipped (local metadata or requires setVideoId lookup): {cat}")
                results.append({"id": op["id"], "status": "skipped"})
                continue

            results.append({"id": op["id"], "status": "done"})
            time.sleep(args.delay)
        except Exception as exc:
            print(f"  -> FAILED: {exc}")
            results.append({"id": op["id"], "status": "failed", "error": str(exc)})

    with open("cuedeck_run_log.json", "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    print("Finished. Saved cuedeck_run_log.json")

if __name__ == "__main__":
    main()
`;
}

export function generateYtmDeleterCommands(ops: StagedOperation[]): string {
  const lines: string[] = [
    '#!/usr/bin/env bash',
    '# CueDeck — Equivalent ytm_deleter CLI commands',
    '# Install: pip install ytmusic-deleter',
    '',
    '# 1. Verify authentication',
    'ytmusic-deleter whoami',
    '',
  ];
  const enabled = ops.filter((o) => o.enabled);
  const hasUploads = enabled.some((o) => o.category === 'delete_upload');
  const hasHistory = enabled.some((o) => o.category === 'clear_history');
  const hasDeletes = enabled.some((o) => o.category === 'delete_track');
  const hasPlaylists = enabled.some((o) => o.category === 'delete_playlist' || o.category === 'dedupe_playlist' || o.category === 'reorder_playlist');

  if (hasUploads) lines.push('# Delete uploaded songs from YouTube Music cloud', 'ytmusic-deleter delete-uploads', '');
  if (hasHistory) lines.push('# Clear listening history (interactive confirmation)', 'ytmusic-deleter delete-history', '');
  if (hasDeletes) lines.push('# Review / remove library songs (or use apply_ytm_plan.py for targeted IDs)', 'ytmusic-deleter remove-library', '');
  if (hasPlaylists) lines.push('# Manage / sort / dedupe playlists via interactive CLI', 'ytmusic-deleter', '');

  lines.push('# For exact per-track swaps, targeted deletions, and split playlists:');
  lines.push('python apply_ytm_plan.py           # dry-run preview');
  lines.push('python apply_ytm_plan.py --apply   # apply real updates');
  return lines.join('\n');
}

export function generateManifestJson(ops: StagedOperation[], tracks: Track[], playlists: Playlist[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      generator: 'CueDeck',
      stats: {
        tracks: tracks.length,
        playlists: playlists.length,
        queuedOperations: ops.filter((o) => o.enabled).length,
      },
      operations: ops,
      snapshot: { tracks, playlists },
    },
    null,
    2
  );
}

export function generateLibraryCsv(tracks: Track[]): string {
  const header = ['id', 'title', 'rawArtist', 'canonicalArtist', 'album', 'year', 'durationSec', 'source', 'mediaType', 'availability', 'likedScopes', 'playCount', 'addedAt', 'tags'];
  const rows = tracks.map((t) => [
    t.id,
    t.title,
    t.rawArtist,
    t.canonicalArtist,
    t.album,
    t.year,
    t.durationSec,
    t.source,
    t.mediaType,
    t.availability,
    t.likedScopes.join('|'),
    t.playCount,
    t.addedAt,
    t.tags.join('|'),
  ].map(csvEscape).join(','));
  return [header.join(','), ...rows].join('\n');
}
