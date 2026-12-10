import React, { useState } from 'react';
import { Check, Cloud, HardDrive, ShieldCheck, X } from 'lucide-react';
import type { AppSettings, StorageStats } from '../types/media';
import { formatBytes, requestPersistentStorage } from '../services/storageService';

interface SettingsModalProps {
  settings: AppSettings;
  storageStats: StorageStats;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onRefreshStats: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  storageStats,
  onClose,
  onSaveSettings,
  onRefreshStats,
}) => {
  const [googleClientId, setGoogleClientId] = useState(settings.googleClientId);
  const [downloaderApiUrl, setDownloaderApiUrl] = useState(settings.downloaderApiUrl);
  const [savedToast, setSavedToast] = useState(false);

  const usagePct =
    storageStats.quotaBytes > 0
      ? Math.min(100, Math.round((storageStats.usageBytes / storageStats.quotaBytes) * 100))
      : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      ...settings,
      googleClientId: googleClientId.trim(),
      downloaderApiUrl: downloaderApiUrl.trim(),
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  const handlePersist = async () => {
    await requestPersistentStorage();
    await onRefreshStats();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Pengaturan Storage &amp; Cloud</h3>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {/* Storage Quota Section */}
        <div
          style={{
            padding: 14,
            borderRadius: 'var(--radius-md)',
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid var(--border-subtle)',
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: '0.9rem' }}>
              <HardDrive size={16} style={{ color: 'var(--accent-cyan)' }} />
              Penyimpanan Browser (OPFS / IndexedDB)
            </div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              {formatBytes(storageStats.usageBytes)} / {formatBytes(storageStats.quotaBytes)}
            </span>
          </div>

          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${usagePct}%` }} />
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 10,
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Status: {storageStats.persisted ? 'Persistent (Aman dari auto-hapus)' : 'Standard'}
            </span>
            {!storageStats.persisted && (
              <button type="button" className="btn" style={{ padding: '6px 10px', fontSize: '0.76rem' }} onClick={handlePersist}>
                <ShieldCheck size={14} /> Aktifkan Persistent Storage
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label
              htmlFor="gdrive-client-id"
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.86rem', fontWeight: 600, marginBottom: 6 }}
            >
              <Cloud size={15} style={{ color: 'var(--accent-purple)' }} />
              Google Drive OAuth Client ID
            </label>
            <input
              id="gdrive-client-id"
              type="text"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
              placeholder="1234567890-xxxx.apps.googleusercontent.com"
              className="input-field"
            />
            <p style={{ margin: '6px 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              Buat OAuth Client ID (Web Application) di Google Cloud Console, aktifkan Google Drive API, lalu tambahkan
              origin aplikasi ini ke <em>Authorized JavaScript origins</em>.
            </p>
          </div>

          <div>
            <label
              htmlFor="downloader-api-url"
              style={{ display: 'block', fontSize: '0.86rem', fontWeight: 600, marginBottom: 6 }}
            >
              URL Backend Downloader (Cobalt / yt-dlp API)
            </label>
            <input
              id="downloader-api-url"
              type="url"
              value={downloaderApiUrl}
              onChange={(e) => setDownloaderApiUrl(e.target.value)}
              placeholder="http://localhost:9000"
              className="input-field"
            />
            <p style={{ margin: '6px 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              Opsional: isi endpoint API Cobalt v10+ atau server yt-dlp Anda untuk mengunduh dari YouTube, TikTok, IG,
              dan SoundCloud.
            </p>
          </div>

          <button type="submit" className="btn btn-primary">
            {savedToast ? (
              <>
                <Check size={16} /> Tersimpan!
              </>
            ) : (
              'Simpan Pengaturan'
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
