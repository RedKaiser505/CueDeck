export type MediaType = 'atv' | 'omv' | 'ugc' | 'upload' | 'non_music';
export type TrackSource = 'library' | 'upload' | 'liked' | 'history' | 'playlist_only';
export type AvailabilityStatus = 'available' | 'unavailable' | 'region_locked' | 'private';
export type LikeScope = 'yt' | 'ytm';
export type Visibility = 'private' | 'unlisted' | 'public';

export interface AtvCandidate {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: number;
  durationSec: number;
  confidence: 'exact' | 'high' | 'review';
  note: string;
}

export interface Track {
  id: string;
  title: string;
  rawArtist: string;
  canonicalArtist: string;
  album: string;
  year: number;
  durationSec: number;
  source: TrackSource;
  mediaType: MediaType;
  availability: AvailabilityStatus;
  explicit: boolean;
  likedScopes: LikeScope[];
  playCount: number;
  addedAt: string; // YYYY-MM-DD
  lastPlayedAt?: string;
  tags: string[];
  uploadEntityId?: string;
  feedbackToken?: string;
  channelId?: string;
  setVideoId?: string;
  atvCandidate?: AtvCandidate;
  nonMusicCategory?: string;
}

export interface Playlist {
  id: string;
  title: string;
  description: string;
  visibility: Visibility;
  kind: 'user' | 'auto' | 'smart_materialized';
  trackIds: string[];
  updatedAt: string;
  linkedRuleId?: string;
}

export interface ArtistRecord {
  id: string;
  name: string;
  channelId?: string;
  followed: boolean;
  genres: string[];
  aliases: string[];
}

export type PredicateField =
  | 'mediaType'
  | 'source'
  | 'availability'
  | 'title'
  | 'artist'
  | 'album'
  | 'year'
  | 'durationSec'
  | 'playCount'
  | 'explicit'
  | 'tag'
  | 'inPlaylist';

export type PredicateOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'regex'
  | 'gt'
  | 'lt'
  | 'is_true'
  | 'is_false';

export interface SmartPredicate {
  id: string;
  field: PredicateField;
  operator: PredicateOperator;
  value: string;
}

export interface SmartRule {
  id: string;
  name: string;
  description: string;
  match: 'all' | 'any';
  predicates: SmartPredicate[];
  materializedPlaylistId?: string;
}

export type OperationCategory =
  | 'delete_track'
  | 'delete_upload'
  | 'unlike_scope'
  | 'clear_history'
  | 'swap_omv_to_atv'
  | 'merge_artist'
  | 'toggle_artist_follow'
  | 'update_tags'
  | 'reorder_playlist'
  | 'dedupe_playlist'
  | 'split_playlist'
  | 'merge_playlists'
  | 'create_playlist'
  | 'delete_playlist'
  | 'add_to_playlist'
  | 'remove_from_playlist'
  | 'materialize_smart_rule';

export interface StagedOperation {
  id: string;
  createdAt: string;
  category: OperationCategory;
  summary: string;
  detail: string;
  enabled: boolean;
  destructive: boolean;
  ytmSupported: 'full' | 'partial' | 'local_only';
  affectedIds: string[];
  before: string;
  after: string;
  payload: Record<string, unknown>;
}

export interface LibrarySnapshot {
  tracks: Track[];
  playlists: Playlist[];
  artists: ArtistRecord[];
  smartRules: SmartRule[];
}

export interface SnapshotCheckpoint {
  id: string;
  label: string;
  timestamp: string;
  data: LibrarySnapshot;
}

export type ViewId =
  | 'overview'
  | 'sync'
  | 'library'
  | 'omv-atv'
  | 'likes'
  | 'artists'
  | 'playlists'
  | 'smart-rules'
  | 'queue';

export interface LibraryFilterPreset {
  tab?: 'all' | 'duplicates';
  source?: TrackSource | 'all';
  mediaType?: MediaType | 'all';
  availability?: AvailabilityStatus | 'all';
  query?: string;
  onlyOrphans?: boolean;
}

export interface BridgeState {
  url: string;
  status: 'disconnected' | 'checking' | 'connected' | 'error';
  accountName?: string;
  accountHandle?: string;
  ytmusicapiVersion?: string;
  lastSyncedAt?: string;
  error?: string;
}

export interface ExecutionItemResult {
  opId: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  message?: string;
  ranAt?: string;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
  undoAvailable?: boolean;
}
