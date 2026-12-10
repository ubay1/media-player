import React, { useRef, useState } from 'react';
import { Cloud, FolderOpen, Globe, HardDrive, Link, Upload, X } from 'lucide-react';
import type { AppSettings, MediaItem, MediaKind } from '../types/media';
import { createMediaItemFromUrl } from '../services/sourceParser';
import {
  isFileSystemAccessSupported,
  saveFileHandleToLibrary,
  saveLocalBlobToLibrary,
} from '../services/storageService';
import {
  connectGoogleDrive,
  listDriveMediaFiles,
  uploadFileToGoogleDrive,
} from '../services/googleDriveService';

interface MediaLibraryModalProps {
  kind: MediaKind;
  settings: AppSettings;
  onClose: () => void;
  onAddItems: (items: MediaItem[]) => void;
  onOpenSettings: () => void;
}

export const MediaLibraryModal: React.FC<MediaLibraryModalProps> = ({
  kind,
  settings,
  onClose,
  onAddItems,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<'web' | 'local' | 'gdrive'>('web');
  const [webUrl, setWebUrl] = useState('');
  const [playlistName, setPlaylistName] = useState(kind === 'audio' ? 'Playlist Saya' : 'Koleksi Video');
  const [localMode, setLocalMode] = useState<'opfs' | 'handle' | 'gdrive-upload'>('opfs');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<MediaItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const acceptAttr = kind === 'audio' ? 'audio/*' : 'video/*';
  const kindLabel = kind === 'audio' ? 'Audio' : 'Video';

  const handleAddWebUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webUrl.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const item = await createMediaItemFromUrl(webUrl.trim(), kind, playlistName.trim() || 'Web');
      onAddItems([item]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'URL tidak valid.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setBusy(true);
    setError(null);
    try {
      const created: MediaItem[] = [];
      if (localMode === 'gdrive-upload') {
        const token = await connectGoogleDrive(settings.googleClientId);
        for (const file of files) {
          const item = await uploadFileToGoogleDrive(
            file,
            file.name,
            file.type || (kind === 'audio' ? 'audio/mpeg' : 'video/mp4'),
            kind,
            token,
          );
          created.push(item);
        }
      } else {
        for (const file of files) {
          const item = await saveLocalBlobToLibrary(file, file.name, kind, playlistName.trim() || 'Lokal');
          created.push(item);
        }
      }
      onAddItems(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan file.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handlePickFileHandles = async () => {
    if (!isFileSystemAccessSupported()) {
      setError('Browser ini belum mendukung File System Access API. Gunakan mode Simpan di Browser (OPFS).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const picker = (window as unknown as {
        showOpenFilePicker: (opts: {
          multiple: boolean;
          types: { description: string; accept: Record<string, string[]> }[];
        }) => Promise<FileSystemFileHandle[]>;
      }).showOpenFilePicker;

      const handles = await picker({
        multiple: true,
        types: [
          {
            description: `${kindLabel} Files`,
            accept:
              kind === 'audio'
                ? { 'audio/*': ['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.aac'] }
                : { 'video/*': ['.mp4', '.webm', '.mkv', '.mov', '.ogv'] },
          },
        ],
      });

      const created: MediaItem[] = [];
      for (const h of handles) {
        const item = await saveFileHandleToLibrary(h, kind, playlistName.trim() || 'Folder Lokal');
        created.push(item);
      }
      onAddItems(created);
      onClose();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Gagal menautkan file lokal.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDriveFiles = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await connectGoogleDrive(settings.googleClientId);
      const files = await listDriveMediaFiles(token, kind);
      setDriveFiles(files);
      if (files.length === 0) {
        setError(`Tidak ditemukan file ${kindLabel.toLowerCase()} di Google Drive Anda.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal terhubung ke Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Tambah {kindLabel} ke Library</h3>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-item ${tab === 'web' ? 'active' : ''}`}
            onClick={() => setTab('web')}
          >
            <Globe size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Dari Web
          </button>
          <button
            type="button"
            className={`tab-item ${tab === 'local' ? 'active' : ''}`}
            onClick={() => setTab('local')}
          >
            <HardDrive size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            File Lokal
          </button>
          <button
            type="button"
            className={`tab-item ${tab === 'gdrive' ? 'active' : ''}`}
            onClick={() => setTab('gdrive')}
          >
            <Cloud size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Google Drive
          </button>
        </div>

        {error && (
          <div
            style={{
              marginBottom: 14,
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(244, 63, 94, 0.3)',
              color: '#fda4af',
              fontSize: '0.84rem',
            }}
          >
            {error}
          </div>
        )}

        {tab === 'web' && (
          <form onSubmit={handleAddWebUrl} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Tempel link dari <strong>Spotify</strong> (track/playlist/album), <strong>SoundCloud</strong>,{' '}
              <strong>YouTube / YT Music</strong>, atau link langsung <code>.mp3</code> / <code>.mp4</code>.
            </div>

            <input
              type="url"
              required
              value={webUrl}
              onChange={(e) => setWebUrl(e.target.value)}
              placeholder={
                kind === 'audio'
                  ? 'https://open.spotify.com/... atau https://soundcloud.com/...'
                  : 'https://www.youtube.com/watch?v=... atau https://.../video.mp4'
              }
              className="input-field"
            />

            <input
              type="text"
              value={playlistName}
              onChange={(e) => setPlaylistName(e.target.value)}
              placeholder="Nama Playlist / Folder"
              className="input-field"
            />

            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Link size={16} /> {busy ? 'Mengambil metadata...' : `Tambahkan ${kindLabel}`}
            </button>
          </form>
        )}

        {tab === 'local' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Pilih metode penyimpanan file lokal agar tidak terbatas kuota <code>localStorage</code>:
            </div>

            <label
              style={{
                display: 'flex',
                gap: 10,
                padding: 12,
                borderRadius: 'var(--radius-md)',
                border: `1px solid ${localMode === 'opfs' ? 'var(--accent-purple)' : 'var(--border-subtle)'}`,
                background: 'rgba(255,255,255,0.03)',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="localMode"
                checked={localMode === 'opfs'}
                onChange={() => setLocalMode('opfs')}
              />
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Simpan Offline di Browser (OPFS)</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Menggunakan Origin Private File System (kapasitas hingga beberapa GB, bisa diputar offline).
                </div>
              </div>
            </label>

            <label
              style={{
                display: 'flex',
                gap: 10,
                padding: 12,
                borderRadius: 'var(--radius-md)',
                border: `1px solid ${localMode === 'handle' ? 'var(--accent-purple)' : 'var(--border-subtle)'}`,
                background: 'rgba(255,255,255,0.03)',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="localMode"
                checked={localMode === 'handle'}
                onChange={() => setLocalMode('handle')}
              />
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                  Link File Lokal (0 MB Kuota Web)
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Menautkan file langsung dari disk perangkat tanpa menyalin ke storage browser (Chrome/Edge Desktop).
                </div>
              </div>
            </label>

            <label
              style={{
                display: 'flex',
                gap: 10,
                padding: 12,
                borderRadius: 'var(--radius-md)',
                border: `1px solid ${localMode === 'gdrive-upload' ? 'var(--accent-purple)' : 'var(--border-subtle)'}`,
                background: 'rgba(255,255,255,0.03)',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="localMode"
                checked={localMode === 'gdrive-upload'}
                onChange={() => setLocalMode('gdrive-upload')}
              />
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Upload ke Google Drive</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Simpan file ke folder <em>PulseWave Media</em> di Google Drive Anda supaya hemat ruang perangkat.
                </div>
              </div>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept={acceptAttr}
              multiple
              style={{ display: 'none' }}
              onChange={handleFileInputChange}
            />

            {localMode === 'handle' ? (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={handlePickFileHandles}>
                <FolderOpen size={16} /> {busy ? 'Menautkan...' : `Pilih File ${kindLabel} dari Perangkat`}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />{' '}
                {busy
                  ? 'Memproses...'
                  : localMode === 'gdrive-upload'
                    ? `Pilih & Upload ${kindLabel} ke Drive`
                    : `Pilih & Simpan ${kindLabel} (OPFS)`}
              </button>
            )}
          </div>
        )}

        {tab === 'gdrive' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Hubungkan Google Drive untuk memutar koleksi {kindLabel.toLowerCase()} langsung dari cloud tanpa
              memenuhi storage browser.
            </div>

            {!settings.googleClientId ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-md)',
                  background: 'rgba(139, 92, 246, 0.12)',
                  border: '1px solid var(--border-accent)',
                  fontSize: '0.84rem',
                }}
              >
                <p style={{ margin: '0 0 10px' }}>
                  Google OAuth Client ID belum diatur. Atur sekali di menu Pengaturan untuk mengaktifkan Google Drive.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                >
                  Buka Pengaturan Google Drive
                </button>
              </div>
            ) : (
              <>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={handleLoadDriveFiles}>
                  <Cloud size={16} /> {busy ? 'Menghubungkan...' : 'Muat File dari Google Drive'}
                </button>

                {driveFiles.length > 0 && (
                  <>
                    <div className="track-list" style={{ maxHeight: 240 }}>
                      {driveFiles.map((f) => (
                        <div key={f.id} className="track-row">
                          <div className="track-meta">
                            <div className="track-title">{f.title}</div>
                            <div className="track-sub">{f.mimeType}</div>
                          </div>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              onAddItems([f]);
                            }}
                          >
                            + Tambah
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        onAddItems(driveFiles);
                        onClose();
                      }}
                    >
                      Tambahkan Semua ({driveFiles.length})
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
