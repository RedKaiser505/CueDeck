import type { LibrarySnapshot, Playlist, StagedOperation, Track } from '../types/ytm';
import { uid } from './analysis';

function cloneSnapshot(s: LibrarySnapshot): LibrarySnapshot {
  return {
    tracks: s.tracks.map((t) => ({ ...t, likedScopes: [...t.likedScopes], tags: [...t.tags] })),
    playlists: s.playlists.map((p) => ({ ...p, trackIds: [...p.trackIds] })),
    artists: s.artists.map((a) => ({ ...a, genres: [...a.genres], aliases: [...a.aliases] })),
    smartRules: s.smartRules.map((r) => ({ ...r, predicates: r.predicates.map((p) => ({ ...p })) })),
  };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function applyOperationsToSnapshot(
  current: LibrarySnapshot,
  operations: StagedOperation[]
): LibrarySnapshot {
  const next = cloneSnapshot(current);
  const enabledOps = operations.filter((o) => o.enabled);

  for (const op of enabledOps) {
    const ids = new Set(op.affectedIds);

    switch (op.category) {
      case 'delete_track':
      case 'delete_upload': {
        next.tracks = next.tracks.filter((t) => !ids.has(t.id));
        next.playlists = next.playlists.map((p) => ({
          ...p,
          trackIds: p.trackIds.filter((tid) => !ids.has(tid)),
          updatedAt: today(),
        }));
        break;
      }

      case 'clear_history': {
        next.tracks = next.tracks.filter((t) => t.source !== 'history' && !ids.has(t.id));
        break;
      }

      case 'unlike_scope': {
        const scope = (op.payload.scope as 'yt' | 'ytm' | 'both') || 'ytm';
        next.tracks = next.tracks.map((t) => {
          if (!ids.has(t.id)) return t;
          const likedScopes = scope === 'both' ? [] : t.likedScopes.filter((sc) => sc !== scope);
          return { ...t, likedScopes };
        });
        if (scope === 'ytm' || scope === 'both') {
          next.playlists = next.playlists.map((p) =>
            p.id === 'pl_liked_music'
              ? { ...p, trackIds: p.trackIds.filter((tid) => !ids.has(tid)), updatedAt: today() }
              : p
          );
        }
        break;
      }

      case 'swap_omv_to_atv': {
        const oldId = String(op.payload.oldId || '');
        const removeOld = Boolean(op.payload.removeOld);
        const existingOld = next.tracks.find((t) => t.id === oldId);
        const cand = existingOld?.atvCandidate;
        if (existingOld && cand) {
          const alreadyHasAtv = next.tracks.some((t) => t.id === cand.id);
          if (!alreadyHasAtv) {
            const replacement: Track = {
              id: cand.id,
              title: cand.title,
              rawArtist: cand.artist,
              canonicalArtist: cand.artist,
              album: cand.album,
              year: cand.year,
              durationSec: cand.durationSec,
              source: existingOld.source === 'playlist_only' ? 'library' : existingOld.source,
              mediaType: 'atv',
              availability: 'available',
              explicit: existingOld.explicit,
              likedScopes: [...existingOld.likedScopes],
              playCount: existingOld.playCount,
              addedAt: existingOld.addedAt,
              lastPlayedAt: existingOld.lastPlayedAt,
              tags: [...existingOld.tags],
            };
            next.tracks.push(replacement);
          } else {
            next.tracks = next.tracks.map((t) =>
              t.id === cand.id
                ? {
                    ...t,
                    likedScopes: Array.from(new Set([...t.likedScopes, ...existingOld.likedScopes])),
                    playCount: t.playCount + existingOld.playCount,
                  }
                : t
            );
          }

          next.playlists = next.playlists.map((p) => {
            if (!p.trackIds.includes(oldId)) return p;
            const mapped = p.trackIds.map((tid) => (tid === oldId ? cand.id : tid));
            const deduped = Array.from(new Set(mapped));
            return { ...p, trackIds: deduped, updatedAt: today() };
          });

          if (removeOld) {
            next.tracks = next.tracks.filter((t) => t.id !== oldId);
          } else {
            next.tracks = next.tracks.map((t) => (t.id === oldId ? { ...t, atvCandidate: undefined } : t));
          }
        }
        break;
      }

      case 'merge_artist': {
        const canonicalName = String(op.payload.canonicalName || '');
        const rawVariants = (op.payload.rawVariants as string[]) || [];
        const variantSet = new Set(rawVariants);
        next.tracks = next.tracks.map((t) =>
          variantSet.has(t.rawArtist) || t.canonicalArtist === canonicalName
            ? { ...t, rawArtist: canonicalName, canonicalArtist: canonicalName }
            : t
        );
        next.artists = next.artists.map((a) =>
          a.name === canonicalName ? { ...a, aliases: [] } : a
        );
        break;
      }

      case 'toggle_artist_follow': {
        const artistName = String(op.payload.artistName || '');
        const followed = Boolean(op.payload.followed);
        const found = next.artists.some((a) => a.name.toLowerCase() === artistName.toLowerCase());
        if (found) {
          next.artists = next.artists.map((a) =>
            a.name.toLowerCase() === artistName.toLowerCase() ? { ...a, followed } : a
          );
        } else {
          next.artists.push({
            id: uid('art'),
            name: artistName,
            followed,
            genres: [],
            aliases: [],
          });
        }
        break;
      }

      case 'update_tags': {
        const tags = (op.payload.tags as string[]) || [];
        next.tracks = next.tracks.map((t) => (ids.has(t.id) ? { ...t, tags: [...tags] } : t));
        break;
      }

      case 'reorder_playlist': {
        const playlistId = String(op.payload.playlistId || '');
        const orderedIds = (op.payload.orderedIds as string[]) || [];
        next.playlists = next.playlists.map((p) =>
          p.id === playlistId ? { ...p, trackIds: [...orderedIds], updatedAt: today() } : p
        );
        break;
      }

      case 'dedupe_playlist': {
        const playlistId = String(op.payload.playlistId || '');
        const removeIds = new Set((op.payload.removeIds as string[]) || []);
        next.playlists = next.playlists.map((p) => {
          if (p.id !== playlistId) return p;
          const seen = new Set<string>();
          const filtered = p.trackIds.filter((tid) => {
            if (removeIds.has(tid) || seen.has(tid)) return false;
            seen.add(tid);
            return true;
          });
          return { ...p, trackIds: filtered, updatedAt: today() };
        });
        break;
      }

      case 'split_playlist': {
        const groups = (op.payload.groups as { name: string; trackIds: string[] }[]) || [];
        for (const g of groups) {
          const pl: Playlist = {
            id: uid('pl'),
            title: g.name,
            description: `Split from ${String(op.payload.sourceTitle || 'playlist')}`,
            visibility: 'private',
            kind: 'user',
            trackIds: [...g.trackIds],
            updatedAt: today(),
          };
          next.playlists.push(pl);
        }
        break;
      }

      case 'merge_playlists':
      case 'create_playlist':
      case 'materialize_smart_rule': {
        const title = String(op.payload.title || 'New Playlist');
        const description = String(op.payload.description || '');
        const trackIds = Array.from(new Set((op.payload.trackIds as string[]) || []));
        const linkedRuleId = op.payload.linkedRuleId ? String(op.payload.linkedRuleId) : undefined;
        const newPlId = uid('pl');
        next.playlists.push({
          id: newPlId,
          title,
          description,
          visibility: (op.payload.visibility as Playlist['visibility']) || 'private',
          kind: op.category === 'materialize_smart_rule' ? 'smart_materialized' : 'user',
          trackIds,
          updatedAt: today(),
          linkedRuleId,
        });
        if (linkedRuleId) {
          next.smartRules = next.smartRules.map((r) =>
            r.id === linkedRuleId ? { ...r, materializedPlaylistId: newPlId } : r
          );
        }
        break;
      }

      case 'delete_playlist': {
        const playlistId = String(op.payload.playlistId || '');
        next.playlists = next.playlists.filter((p) => p.id !== playlistId);
        break;
      }

      case 'add_to_playlist': {
        const playlistId = String(op.payload.playlistId || '');
        const addIds = (op.payload.trackIds as string[]) || op.affectedIds;
        next.playlists = next.playlists.map((p) => {
          if (p.id !== playlistId) return p;
          return {
            ...p,
            trackIds: Array.from(new Set([...p.trackIds, ...addIds])),
            updatedAt: today(),
          };
        });
        break;
      }

      case 'remove_from_playlist': {
        const playlistId = String(op.payload.playlistId || '');
        const remSet = new Set((op.payload.trackIds as string[]) || op.affectedIds);
        next.playlists = next.playlists.map((p) =>
          p.id === playlistId
            ? { ...p, trackIds: p.trackIds.filter((tid) => !remSet.has(tid)), updatedAt: today() }
            : p
        );
        break;
      }
    }
  }

  return next;
}
