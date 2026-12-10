import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  Download,
  FolderPlus,
  Link2,
  Settings,
  Trash2,
} from 'lucide-react';
import type { AppSettings, DownloadTask, MediaItem } from '../types/media';
import {
  detectDownloadPlatform,
  downloadWithProgress,
  getPlatformLabel,
  resolveViaDownloaderApi,
} from '../services/downloaderService';
import { saveLocalBlobToLibrary } from '../services/storageService';
import { connectGoogleDrive, uploadFileToGoogleDrive } from '../services/googleDriveService';

interface DownloaderViewProps {
  settings: AppSettings;
  onSavedToLibrary: (item: MediaItem) => void;
  onOpenSettings: () => void;
}

export const DownloaderView: React.FC<DownloaderViewProps> = ({
  settings,
  onSavedToLibrary,
  onOpenSettings,
}) => {
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState<'mp4' | 'mp3' | 'webm' | 'm4a'>('mp4');
  const [quality, setQuality] = useState('1080p');
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const detectedPlatform = useMemo(() => {
    if (!url.trim()) return null;
    return detectDownloadPlatform(url.trim());
  }, [url]);

  const updateTask = (id: string, patch: Partial<DownloadTask>) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleStartDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) return;

    const platform = detectDownloadPlatform(cleanUrl);
    const id = crypto.randomUUID();
    const newTask: DownloadTask = {
      id,
      url: cleanUrl,
      platform,
      title: `${getPlatformLabel(platform)} (${format.toUpperCase()})`,
      format,
      quality,
      progress: 0,
      status: 'downloading',
    };

    setTasks((prev) => [newTask, ...prev]);
    setUrl('');

    try {
      let targetDownloadUrl = cleanUrl;
      let suggestedName = '';

      if (platform !== 'direct') {
        if (!settings.downloaderApiUrl.trim()) {
          throw new Error(
            `Link ${getPlatformLabel(platform)} memerlukan URL Backend Downloader (Cobalt / yt-dlp API) di Pengaturan karena browser memblokir CORS/ekstraksi langsung. Untuk link .mp4/.mp3 langsung bisa langsung diunduh.`,
          );
        }
        const resolved = await resolveViaDownloaderApi(
          settings.downloaderApiUrl,
          cleanUrl,
          format,
          quality,
        );
        targetDownloadUrl = resolved.downloadUrl;
        suggestedName = resolved.suggestedName;
      }

      const { blob, fileName } = await downloadWithProgress(targetDownloadUrl, (pct) => {
        updateTask(id, { progress: pct });
      });

      const finalName = suggestedName || fileName;
      const blobUrl = URL.createObjectURL(blob);

      updateTask(id, {
        status: 'completed',
        progress: 100,
        blobUrl,
        fileBlob: blob,
        fileName: finalName,
        title: finalName,
      });
    } catch (err) {
      updateTask(id, {
        status: 'error',
        error: err instanceof Error ? err.message : 'Gagal mengunduh media.',
      });
    }
  };

  const handleSaveTaskToOpfs = async (task: DownloadTask) => {
    if (!task.fileBlob || !task.fileName) return;
    setBusyId(task.id);
    try {
      const kind = task.format === 'mp3' || task.format === 'm4a' ? 'audio' : 'video';
      const item = await saveLocalBlobToLibrary(task.fileBlob, task.fileName, kind, 'Hasil Download');
      onSavedToLibrary(item);
      updateTask(task.id, { savedToLibrary: true });
    } finally {
      setBusyId(null);
    }
  };

  const handleUploadTaskToDrive = async (task: DownloadTask) => {
    if (!task.fileBlob || !task.fileName) return;
    setBusyId(task.id);
    try {
      const token = await connectGoogleDrive(settings.googleClientId);
      const kind = task.format === 'mp3' || task.format === 'm4a' ? 'audio' : 'video';
      const item = await uploadFileToGoogleDrive(
        task.fileBlob,
        task.fileName,
        task.fileBlob.type || (kind === 'audio' ? 'audio/mpeg' : 'video/mp4'),
        kind,
        token,
      );
      onSavedToLibrary(item);
      updateTask(task.id, { savedToLibrary: true });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal upload ke Google Drive.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="glass-card" style={{ padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>All Video &amp; Audio Downloader</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Tempel link YouTube, TikTok, Instagram, X, Facebook, SoundCloud, atau Direct MP4/MP3.
            </p>
          </div>
          <button type="button" className="btn" onClick={onOpenSettings}>
            <Settings size={15} />
            {settings.downloaderApiUrl ? 'API Terhubung' : 'Atur Backend API'}
          </button>
        </div>

        <form onSubmit={handleStartDownload} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 280px', position: 'relative' }}>
              <Link2
                size={16}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://... (tempel link video atau audio)"
                className="input-field"
                style={{ paddingLeft: 38 }}
              />
            </div>

            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as 'mp4' | 'mp3' | 'webm' | 'm4a')}
              className="input-field"
              style={{ width: 125 }}
              aria-label="Format file"
            >
              <option value="mp4">MP4 Video</option>
              <option value="webm">WebM Video</option>
              <option value="mp3">MP3 Audio</option>
              <option value="m4a">M4A Audio</option>
            </select>

            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="input-field"
              style={{ width: 120 }}
              aria-label="Kualitas"
            >
              <option value="1080p">1080p HD</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
              <option value="360p">360p</option>
            </select>

            <button type="submit" className="btn btn-primary">
              <Download size={16} /> Unduh
            </button>
          </div>

          {detectedPlatform && (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Platform terdeteksi:</span>
              <span className="source-tag">{getPlatformLabel(detectedPlatform)}</span>
              {detectedPlatform !== 'direct' && !settings.downloaderApiUrl && (
                <span style={{ color: '#fcd34d' }}>
                  (Butuh Backend Cobalt / yt-dlp API di Pengaturan untuk link sosial media)
                </span>
              )}
            </div>
          )}
        </form>
      </section>

      {/* Download Queue */}
      <section className="glass-card" style={{ padding: 20 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '1rem' }}>Antrean &amp; Riwayat Unduhan ({tasks.length})</h3>

        {tasks.length === 0 ? (
          <div
            style={{
              padding: '28px 16px',
              textAlign: 'center',
              color: 'var(--text-secondary)',
              border: '1px dashed var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.88rem',
            }}
          >
            Belum ada unduhan. Hasil unduhan bisa langsung disimpan ke <strong>OPFS Lokal</strong>, di-upload ke{' '}
            <strong>Google Drive</strong>, atau diunduh ke perangkat.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {tasks.map((task) => (
              <div
                key={task.id}
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-md)',
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem', wordBreak: 'break-word' }}>
                      {task.title}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {getPlatformLabel(task.platform)} • {task.format.toUpperCase()} • {task.quality}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-icon btn-danger"
                    onClick={() => {
                      if (task.blobUrl) URL.revokeObjectURL(task.blobUrl);
                      setTasks((prev) => prev.filter((t) => t.id !== task.id));
                    }}
                    title="Hapus dari daftar"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                {task.status === 'downloading' && (
                  <div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${task.progress}%` }} />
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      Mengunduh... {task.progress}%
                    </div>
                  </div>
                )}

                {task.status === 'error' && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      color: '#fda4af',
                      fontSize: '0.82rem',
                      background: 'rgba(244, 63, 94, 0.1)',
                      padding: 10,
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{task.error}</span>
                  </div>
                )}

                {task.status === 'completed' && task.blobUrl && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <a
                      href={task.blobUrl}
                      download={task.fileName || `media.${task.format}`}
                      className="btn btn-primary"
                      style={{ textDecoration: 'none' }}
                    >
                      <Download size={15} /> Download ke Perangkat
                    </a>
                    <button
                      type="button"
                      className="btn"
                      disabled={task.savedToLibrary || busyId === task.id}
                      onClick={() => handleSaveTaskToOpfs(task)}
                    >
                      {task.savedToLibrary ? (
                        <>
                          <CheckCircle2 size={15} style={{ color: 'var(--accent-emerald)' }} /> Tersimpan di Library
                        </>
                      ) : (
                        <>
                          <FolderPlus size={15} /> Simpan ke Library (OPFS)
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busyId === task.id}
                      onClick={() => handleUploadTaskToDrive(task)}
                    >
                      <CloudUpload size={15} /> Upload ke Google Drive
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
