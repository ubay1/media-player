export type MediaKind = 'audio' | 'video';

export type MediaSourceType =
  | 'local-opfs'
  | 'local-handle'
  | 'gdrive'
  | 'spotify'
  | 'soundcloud'
  | 'youtube'
  | 'direct-url';

export interface MediaItem {
  id: string;
  title: string;
  artist: string;
  kind: MediaKind;
  sourceType: MediaSourceType;
  /** Direct playable URL or original web URL */
  url?: string;
  /** Official iframe embed URL for Spotify / SoundCloud / YouTube */
  embedUrl?: string;
  /** Filename inside OPFS directory */
  opfsPath?: string;
  /** Google Drive file ID */
  gdriveFileId?: string;
  mimeType?: string;
  sizeBytes?: number;
  duration?: number;
  thumbnail?: string;
  playlistName?: string;
  addedAt: number;
}

export interface StorageStats {
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
  opfsSupported: boolean;
  fsAccessSupported: boolean;
}

export interface AppSettings {
  googleClientId: string;
  downloaderApiUrl: string;
  preferredLocalStorage: 'opfs' | 'handle';
}

export type ActiveMenu = 'audio' | 'video' | 'downloader';

export type DownloadPlatform =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'twitter'
  | 'facebook'
  | 'soundcloud'
  | 'vimeo'
  | 'direct'
  | 'unknown';

export interface DownloadTask {
  id: string;
  url: string;
  platform: DownloadPlatform;
  title: string;
  format: 'mp4' | 'mp3' | 'webm' | 'm4a';
  quality: string;
  progress: number;
  status: 'pending' | 'downloading' | 'completed' | 'error';
  error?: string;
  blobUrl?: string;
  fileBlob?: Blob;
  fileName?: string;
  savedToLibrary?: boolean;
}
