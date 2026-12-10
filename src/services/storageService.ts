import type { AppSettings, MediaItem, MediaKind, StorageStats } from '../types/media';

const DB_NAME = 'pulsewave-media-db';
const DB_VERSION = 1;
const STORE_ITEMS = 'mediaItems';
const STORE_HANDLES = 'fileHandles';
const STORE_BLOBS = 'fileBlobs';
const STORE_SETTINGS = 'settings';
const OPFS_DIR_NAME = 'pulsewave-media';

const DEFAULT_SETTINGS: AppSettings = {
  googleClientId: '',
  downloaderApiUrl: '',
  preferredLocalStorage: 'opfs',
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ITEMS)) {
        db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txRequest<T>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = action(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export function isOpfsSupported(): boolean {
  return typeof navigator !== 'undefined' && 'storage' in navigator && 'getDirectory' in navigator.storage;
}

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'showOpenFilePicker' in window;
}

export async function getStorageStats(): Promise<StorageStats> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted = false;

  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? 0;
    } catch {
      // ignore
    }
  }

  if (navigator.storage?.persisted) {
    try {
      persisted = await navigator.storage.persisted();
    } catch {
      // ignore
    }
  }

  return {
    usageBytes,
    quotaBytes,
    persisted,
    opfsSupported: isOpfsSupported(),
    fsAccessSupported: isFileSystemAccessSupported(),
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (navigator.storage?.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

export async function getAllMediaItems(): Promise<MediaItem[]> {
  const items = await txRequest<MediaItem[]>(STORE_ITEMS, 'readonly', (store) => store.getAll());
  return items.sort((a, b) => b.addedAt - a.addedAt);
}

export async function saveMediaItem(item: MediaItem): Promise<void> {
  await txRequest(STORE_ITEMS, 'readwrite', (store) => store.put(item));
}

export async function deleteMediaItem(item: MediaItem): Promise<void> {
  await txRequest(STORE_ITEMS, 'readwrite', (store) => store.delete(item.id));
  await txRequest(STORE_HANDLES, 'readwrite', (store) => store.delete(item.id));
  await txRequest(STORE_BLOBS, 'readwrite', (store) => store.delete(item.id));

  if (item.sourceType === 'local-opfs' && item.opfsPath && isOpfsSupported()) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: false });
      await dir.removeEntry(item.opfsPath);
    } catch {
      // File may already be removed
    }
  }
}

async function writeToOpfs(fileName: string, data: Blob): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

async function readFromOpfs(fileName: string): Promise<File | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: false });
    const fileHandle = await dir.getFileHandle(fileName, { create: false });
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

export async function saveLocalBlobToLibrary(
  file: Blob,
  fileName: string,
  kind: MediaKind,
  playlistName = 'Lokal',
): Promise<MediaItem> {
  const id = crypto.randomUUID();
  const safeName = `${id}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const cleanTitle = fileName.replace(/\.[^/.]+$/, '');

  let savedToOpfs = false;
  if (isOpfsSupported()) {
    try {
      await writeToOpfs(safeName, file);
      savedToOpfs = true;
    } catch {
      savedToOpfs = false;
    }
  }

  if (!savedToOpfs) {
    await txRequest(STORE_BLOBS, 'readwrite', (store) => store.put(file, id));
  }

  const item: MediaItem = {
    id,
    title: cleanTitle,
    artist: savedToOpfs ? 'Penyimpanan Lokal (OPFS)' : 'Penyimpanan Lokal (IndexedDB)',
    kind,
    sourceType: 'local-opfs',
    opfsPath: savedToOpfs ? safeName : undefined,
    mimeType: file.type || (kind === 'audio' ? 'audio/mpeg' : 'video/mp4'),
    sizeBytes: file.size,
    playlistName,
    addedAt: Date.now(),
  };

  await saveMediaItem(item);
  return item;
}

export async function saveFileHandleToLibrary(
  handle: FileSystemFileHandle,
  kind: MediaKind,
  playlistName = 'Folder Lokal',
): Promise<MediaItem> {
  const file = await handle.getFile();
  const id = crypto.randomUUID();
  const cleanTitle = file.name.replace(/\.[^/.]+$/, '');

  await txRequest(STORE_HANDLES, 'readwrite', (store) => store.put(handle, id));

  const item: MediaItem = {
    id,
    title: cleanTitle,
    artist: 'Link File Lokal (Hemat Storage)',
    kind,
    sourceType: 'local-handle',
    mimeType: file.type || (kind === 'audio' ? 'audio/mpeg' : 'video/mp4'),
    sizeBytes: file.size,
    playlistName,
    addedAt: Date.now(),
  };

  await saveMediaItem(item);
  return item;
}

export async function resolveLocalFileBlob(item: MediaItem): Promise<Blob | null> {
  if (item.sourceType === 'local-handle') {
    const handle = await txRequest<FileSystemFileHandle | undefined>(
      STORE_HANDLES,
      'readonly',
      (store) => store.get(item.id),
    );
    if (!handle) return null;

    const permHandle = handle as FileSystemFileHandle & {
      queryPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
      requestPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
    };

    if (permHandle.queryPermission) {
      let state = await permHandle.queryPermission({ mode: 'read' });
      if (state !== 'granted' && permHandle.requestPermission) {
        state = await permHandle.requestPermission({ mode: 'read' });
      }
      if (state !== 'granted') return null;
    }

    return await handle.getFile();
  }

  if (item.sourceType === 'local-opfs') {
    if (item.opfsPath && isOpfsSupported()) {
      const file = await readFromOpfs(item.opfsPath);
      if (file) return file;
    }
    const blob = await txRequest<Blob | undefined>(STORE_BLOBS, 'readonly', (store) => store.get(item.id));
    return blob ?? null;
  }

  return null;
}

export async function getSettings(): Promise<AppSettings> {
  const stored = await txRequest<Partial<AppSettings> | undefined>(
    STORE_SETTINGS,
    'readonly',
    (store) => store.get('app'),
  );
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await txRequest(STORE_SETTINGS, 'readwrite', (store) => store.put(settings, 'app'));
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
