import type { MediaItem, MediaKind } from '../types/media';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const APP_FOLDER_NAME = 'PulseWave Media';

interface TokenResponse {
  access_token?: string;
  error?: string;
  expires_in?: number;
}

interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
}

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

function loadGisScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as unknown as Record<string, unknown>).google) {
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Gagal memuat Google Identity Services')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Gagal memuat script Google Sign-In. Periksa koneksi internet.'));
    document.head.appendChild(script);
  });
}

export function hasActiveDriveToken(): boolean {
  return Boolean(cachedToken && Date.now() < tokenExpiresAt - 30_000);
}

export function clearDriveToken(): void {
  cachedToken = null;
  tokenExpiresAt = 0;
}

export async function connectGoogleDrive(clientId: string): Promise<string> {
  if (!clientId.trim()) {
    throw new Error('Masukkan Google OAuth Client ID terlebih dahulu di Pengaturan Cloud.');
  }

  if (hasActiveDriveToken() && cachedToken) {
    return cachedToken;
  }

  await loadGisScript();

  return new Promise((resolve, reject) => {
    const google = (window as unknown as {
      google?: {
        accounts: {
          oauth2: {
            initTokenClient: (config: {
              client_id: string;
              scope: string;
              callback: (resp: TokenResponse) => void;
            }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
          };
        };
      };
    }).google;

    if (!google?.accounts?.oauth2) {
      reject(new Error('Google OAuth2 client tidak tersedia.'));
      return;
    }

    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Autentikasi Google Drive dibatalkan.'));
          return;
        }
        cachedToken = resp.access_token;
        tokenExpiresAt = Date.now() + (resp.expires_in ?? 3600) * 1000;
        resolve(resp.access_token);
      },
    });

    client.requestAccessToken({ prompt: 'consent' });
  });
}

export async function listDriveMediaFiles(token: string, kindFilter?: MediaKind): Promise<MediaItem[]> {
  const mimeQuery =
    kindFilter === 'audio'
      ? "mimeType contains 'audio/'"
      : kindFilter === 'video'
        ? "mimeType contains 'video/'"
        : "(mimeType contains 'audio/' or mimeType contains 'video/')";

  const q = encodeURIComponent(`${mimeQuery} and trashed = false`);
  const fields = encodeURIComponent('files(id,name,mimeType,size,thumbnailLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=50&orderBy=modifiedTime desc`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    if (res.status === 401) clearDriveToken();
    throw new Error(`Gagal mengambil file Google Drive (${res.status})`);
  }

  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return (data.files ?? []).map((f) => {
    const kind: MediaKind = f.mimeType.startsWith('video/') ? 'video' : 'audio';
    return {
      id: `gdrive-${f.id}`,
      title: f.name.replace(/\.[^/.]+$/, ''),
      artist: 'Google Drive Cloud',
      kind,
      sourceType: 'gdrive',
      gdriveFileId: f.id,
      mimeType: f.mimeType,
      sizeBytes: f.size ? Number(f.size) : undefined,
      thumbnail: f.thumbnailLink,
      playlistName: 'Google Drive',
      addedAt: Date.now(),
    };
  });
}

export async function fetchDriveFileBlob(fileId: string, token: string): Promise<Blob> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    if (res.status === 401) clearDriveToken();
    throw new Error(`Gagal streaming dari Google Drive (${res.status})`);
  }
  return await res.blob();
}

async function getOrCreateAppFolder(token: string): Promise<string> {
  const q = encodeURIComponent(
    `name = '${APP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: { id: string }[] };
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: APP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    throw new Error('Gagal membuat folder PulseWave Media di Google Drive');
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadFileToGoogleDrive(
  file: Blob,
  fileName: string,
  mimeType: string,
  kind: MediaKind,
  token: string,
): Promise<MediaItem> {
  const folderId = await getOrCreateAppFolder(token);
  const metadata = {
    name: fileName,
    mimeType,
    parents: [folderId],
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', file, fileName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    },
  );

  if (!res.ok) {
    if (res.status === 401) clearDriveToken();
    throw new Error(`Upload ke Google Drive gagal (${res.status})`);
  }

  const uploaded = (await res.json()) as DriveFileMeta;
  return {
    id: `gdrive-${uploaded.id}`,
    title: uploaded.name.replace(/\.[^/.]+$/, ''),
    artist: 'Google Drive Cloud',
    kind,
    sourceType: 'gdrive',
    gdriveFileId: uploaded.id,
    mimeType: uploaded.mimeType,
    sizeBytes: uploaded.size ? Number(uploaded.size) : file.size,
    playlistName: 'Google Drive',
    addedAt: Date.now(),
  };
}
