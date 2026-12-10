import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Film,
  Headphones,
  Pause,
  Play,
  Settings,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import type { ActiveMenu, AppSettings, MediaItem, MediaKind, StorageStats } from './types/media';
import {
  deleteMediaItem,
  formatBytes,
  getAllMediaItems,
  getSettings,
  getStorageStats,
  resolveLocalFileBlob,
  saveMediaItem,
  saveSettings,
} from './services/storageService';
import { getSampleMediaItems } from './services/sourceParser';
import { connectGoogleDrive, fetchDriveFileBlob } from './services/googleDriveService';
import { AudioPlayerView } from './components/AudioPlayerView';
import { VideoPlayerView } from './components/VideoPlayerView';
import { DownloaderView } from './components/DownloaderView';
import { MediaLibraryModal } from './components/MediaLibraryModal';
import { SettingsModal } from './components/SettingsModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [activeMenu, setActiveMenu] = useState<ActiveMenu>('audio');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    googleClientId: '',
    downloaderApiUrl: '',
    preferredLocalStorage: 'opfs',
  });
  const [storageStats, setStorageStats] = useState<StorageStats>({
    usageBytes: 0,
    quotaBytes: 0,
    persisted: false,
    opfsSupported: false,
    fsAccessSupported: false,
  });

  // Audio state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const [currentAudio, setCurrentAudio] = useState<MediaItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);

  // Video state
  const videoObjectUrlRef = useRef<string | null>(null);
  const [currentVideo, setCurrentVideo] = useState<MediaItem | null>(null);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const [isLoadingVideo, setIsLoadingVideo] = useState(false);

  // Modals & PWA state
  const [addModalKind, setAddModalKind] = useState<MediaKind | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalledPwa, setIsInstalledPwa] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone) ||
      document.referrer.startsWith('android-app://') ||
      localStorage.getItem('pulsewave-pwa-installed') === '1'
    );
  });
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const refreshStats = useCallback(async () => {
    const stats = await getStorageStats();
    setStorageStats(stats);
  }, []);

  useEffect(() => {
    (async () => {
      const [loadedItems, loadedSettings] = await Promise.all([getAllMediaItems(), getSettings()]);
      setItems(loadedItems);
      setSettings(loadedSettings);
      await refreshStats();
    })();
  }, [refreshStats]);

  useEffect(() => {
    const handleInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
      setIsInstalledPwa(false);
      localStorage.removeItem('pulsewave-pwa-installed');
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setIsInstalledPwa(true);
      setShowInstallGuide(false);
      localStorage.setItem('pulsewave-pwa-installed', '1');
    };
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalledPwa(true);
        localStorage.setItem('pulsewave-pwa-installed', '1');
      }
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', handleInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener('change', handleDisplayModeChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener('change', handleDisplayModeChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const audioItems = useMemo(() => items.filter((i) => i.kind === 'audio'), [items]);
  const videoItems = useMemo(() => items.filter((i) => i.kind === 'video'), [items]);

  const resolvePlayableSource = useCallback(
    async (item: MediaItem, prevObjectUrlRef: React.MutableRefObject<string | null>): Promise<string | null> => {
      if (prevObjectUrlRef.current) {
        URL.revokeObjectURL(prevObjectUrlRef.current);
        prevObjectUrlRef.current = null;
      }

      if (item.embedUrl) {
        return null;
      }

      if (item.sourceType === 'direct-url') {
        return item.url ?? null;
      }

      if (item.sourceType === 'local-opfs' || item.sourceType === 'local-handle') {
        const blob = await resolveLocalFileBlob(item);
        if (!blob) {
          throw new Error('File lokal tidak dapat diakses. Pastikan izin file diberikan.');
        }
        const objUrl = URL.createObjectURL(blob);
        prevObjectUrlRef.current = objUrl;
        return objUrl;
      }

      if (item.sourceType === 'gdrive' && item.gdriveFileId) {
        const token = await connectGoogleDrive(settings.googleClientId);
        const blob = await fetchDriveFileBlob(item.gdriveFileId, token);
        const objUrl = URL.createObjectURL(blob);
        prevObjectUrlRef.current = objUrl;
        return objUrl;
      }

      return item.url ?? null;
    },
    [settings.googleClientId],
  );

  const handleSelectAudio = useCallback(
    async (item: MediaItem) => {
      setCurrentAudio(item);
      setCurrentTime(0);
      setDuration(0);

      const audioEl = audioRef.current;
      if (!audioEl) return;

      if (item.embedUrl) {
        audioEl.pause();
        audioEl.removeAttribute('src');
        setIsPlaying(false);
        return;
      }

      setIsLoadingAudio(true);
      try {
        const src = await resolvePlayableSource(item, audioObjectUrlRef);
        if (!src) return;
        audioEl.src = src;
        audioEl.playbackRate = playbackRate;
        audioEl.volume = isMuted ? 0 : volume;
        await audioEl.play();
        setIsPlaying(true);

        if ('mediaSession' in navigator) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: item.title,
            artist: item.artist,
            album: item.playlistName || 'PulseWave Media Hub',
            artwork: [
              {
                src: item.thumbnail || '/icons/icon.svg',
                sizes: '512x512',
                type: item.thumbnail ? 'image/jpeg' : 'image/svg+xml',
              },
            ],
          });
          navigator.mediaSession.playbackState = 'playing';
        }
      } catch (err) {
        setIsPlaying(false);
        showToast(err instanceof Error ? err.message : 'Gagal memutar audio.');
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [isMuted, playbackRate, resolvePlayableSource, showToast, volume],
  );

  const handleNextAudio = useCallback(() => {
    if (audioItems.length === 0) return;
    if (repeatMode === 'one' && currentAudio && !currentAudio.embedUrl) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        void audioRef.current.play();
      }
      return;
    }

    const idx = currentAudio ? audioItems.findIndex((i) => i.id === currentAudio.id) : -1;
    let nextIdx = 0;
    if (shuffle && audioItems.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * audioItems.length);
      } while (nextIdx === idx);
    } else {
      nextIdx = idx + 1;
      if (nextIdx >= audioItems.length) {
        if (repeatMode === 'all') nextIdx = 0;
        else {
          setIsPlaying(false);
          return;
        }
      }
    }
    void handleSelectAudio(audioItems[nextIdx]);
  }, [audioItems, currentAudio, handleSelectAudio, repeatMode, shuffle]);

  const handlePrevAudio = useCallback(() => {
    if (audioItems.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    const idx = currentAudio ? audioItems.findIndex((i) => i.id === currentAudio.id) : 0;
    const prevIdx = (idx - 1 + audioItems.length) % audioItems.length;
    void handleSelectAudio(audioItems[prevIdx]);
  }, [audioItems, currentAudio, handleSelectAudio]);

  const handleTogglePlay = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !currentAudio || currentAudio.embedUrl) return;
    if (isPlaying) {
      audioEl.pause();
      setIsPlaying(false);
    } else {
      void audioEl.play();
      setIsPlaying(true);
    }
  }, [currentAudio, isPlaying]);

  // Sync Media Session API so audio continues playing in background & lock screen controls work
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      [
        'play',
        () => {
          void audioRef.current?.play();
        },
      ],
      [
        'pause',
        () => {
          audioRef.current?.pause();
        },
      ],
      ['previoustrack', handlePrevAudio],
      ['nexttrack', handleNextAudio],
      [
        'seekto',
        (details) => {
          if (audioRef.current && typeof details.seekTime === 'number') {
            audioRef.current.currentTime = details.seekTime;
            setCurrentTime(details.seekTime);
          }
        },
      ],
      [
        'seekbackward',
        (details) => {
          if (audioRef.current) {
            const offset = details.seekOffset ?? 10;
            audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - offset);
          }
        },
      ],
      [
        'seekforward',
        (details) => {
          if (audioRef.current) {
            const offset = details.seekOffset ?? 10;
            audioRef.current.currentTime = Math.min(
              audioRef.current.duration || Infinity,
              audioRef.current.currentTime + offset,
            );
          }
        },
      ],
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser
      }
    }

    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
    };
  }, [handleNextAudio, handlePrevAudio, isPlaying]);

  // Keep lock-screen progress bar in sync
  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    if (!currentAudio || currentAudio.embedUrl || !Number.isFinite(duration) || duration <= 0) return;

    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate,
        position: Math.min(currentTime, duration),
      });
    } catch {
      // ignore invalid position state
    }
  }, [currentAudio, currentTime, duration, playbackRate]);

  const handleSelectVideo = useCallback(
    async (item: MediaItem) => {
      // Pause background audio when starting a video
      if (audioRef.current && isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      }

      setCurrentVideo(item);
      if (item.embedUrl) {
        setVideoSrc(null);
        return;
      }

      setIsLoadingVideo(true);
      try {
        const src = await resolvePlayableSource(item, videoObjectUrlRef);
        setVideoSrc(src);
      } catch (err) {
        setVideoSrc(null);
        showToast(err instanceof Error ? err.message : 'Gagal memuat video.');
      } finally {
        setIsLoadingVideo(false);
      }
    },
    [isPlaying, resolvePlayableSource, showToast],
  );

  const handleAddItems = async (newItems: MediaItem[]) => {
    for (const item of newItems) {
      await saveMediaItem(item);
    }
    const refreshed = await getAllMediaItems();
    setItems(refreshed);
    await refreshStats();
    showToast(`${newItems.length} item ditambahkan ke library.`);
  };

  const handleDeleteItem = async (item: MediaItem) => {
    await deleteMediaItem(item);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    if (currentAudio?.id === item.id) {
      audioRef.current?.pause();
      setCurrentAudio(null);
      setIsPlaying(false);
    }
    if (currentVideo?.id === item.id) {
      setCurrentVideo(null);
      setVideoSrc(null);
    }
    await refreshStats();
  };

  const handleLoadSamples = async () => {
    const samples = getSampleMediaItems();
    const existingIds = new Set(items.map((i) => i.id));
    const toAdd = samples.filter((s) => !existingIds.has(s.id));
    if (toAdd.length === 0) {
      showToast('Contoh playlist sudah dimuat.');
      return;
    }
    await handleAddItems(toAdd);
  };

  const handleInstallPwa = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
        setIsInstalledPwa(true);
      }
      return;
    }
    setShowInstallGuide(true);
  };

  const usagePct =
    storageStats.quotaBytes > 0
      ? Math.min(100, Math.round((storageStats.usageBytes / storageStats.quotaBytes) * 100))
      : 0;

  return (
    <div className="app-shell">
      {/* Hidden native audio element (kept mounted for continuous background playback) */}
      <audio
        ref={audioRef}
        preload="auto"
        playsInline
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onEnded={handleNextAudio}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Headphones size={20} />
          </div>
          <div>
            <h1 className="brand-title">PulseWave</h1>
            <p className="brand-sub">Media Hub PWA</p>
          </div>
        </div>

        <nav className="nav-list" aria-label="Menu utama">
          <button
            type="button"
            className={`nav-btn ${activeMenu === 'audio' ? 'active' : ''}`}
            onClick={() => setActiveMenu('audio')}
          >
            <Headphones size={18} />
            <span>Audio Player</span>
            <span className="nav-badge">{audioItems.length}</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeMenu === 'video' ? 'active' : ''}`}
            onClick={() => setActiveMenu('video')}
          >
            <Film size={18} />
            <span>Video Player</span>
            <span className="nav-badge">{videoItems.length}</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeMenu === 'downloader' ? 'active' : ''}`}
            onClick={() => setActiveMenu('downloader')}
          >
            <Download size={18} />
            <span>All Video Downloader</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="storage-mini-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
              <span>Storage OPFS</span>
              <span>{usagePct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${usagePct}%` }} />
            </div>
            <div style={{ color: 'var(--text-secondary)', marginTop: 6, fontSize: '0.72rem' }}>
              {formatBytes(storageStats.usageBytes)} / {formatBytes(storageStats.quotaBytes)}
            </div>
          </div>

          {!isInstalledPwa && (
            <button type="button" className="btn btn-primary" onClick={handleInstallPwa}>
              <Smartphone size={16} /> Install App
            </button>
          )}

          <button type="button" className="btn" onClick={() => setShowSettings(true)}>
            <Settings size={16} /> Cloud &amp; Storage
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-area">
        <div className="mobile-brand">
          <div className="brand-icon" style={{ width: 32, height: 32, borderRadius: 10 }}>
            <Headphones size={16} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.98rem', lineHeight: 1.1 }}>PulseWave</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Media Hub PWA</div>
          </div>
        </div>

        <header className="topbar">
          <div>
            <h2 className="page-title">
              {activeMenu === 'audio'
                ? 'Audio Player'
                : activeMenu === 'video'
                  ? 'Video Player'
                  : 'All Video Downloader'}
            </h2>
            <p className="page-subtitle">
              {activeMenu === 'audio'
                ? 'Putar MP3, Spotify, SoundCloud, YouTube, File Lokal (OPFS) & Google Drive'
                : activeMenu === 'video'
                  ? 'Nonton video lokal, Google Drive, YouTube, atau stream MP4/WebM'
                  : 'Unduh video & audio lalu simpan ke OPFS, Google Drive, atau perangkat'}
            </p>
          </div>

          <div className="topbar-actions">
            {isOffline && (
              <span className="source-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <WifiOff size={13} /> Offline Mode
              </span>
            )}
            {!isInstalledPwa && (
              <button type="button" className="btn btn-primary" onClick={handleInstallPwa}>
                <Smartphone size={15} /> Install App
              </button>
            )}
            <button type="button" className="btn" onClick={() => setShowSettings(true)}>
              <Settings size={15} /> Pengaturan
            </button>
          </div>
        </header>

        {activeMenu === 'audio' && (
          <AudioPlayerView
            items={audioItems}
            currentItem={currentAudio}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            shuffle={shuffle}
            repeatMode={repeatMode}
            playbackRate={playbackRate}
            isLoadingStream={isLoadingAudio}
            onSelectTrack={handleSelectAudio}
            onTogglePlay={handleTogglePlay}
            onNext={handleNextAudio}
            onPrev={handlePrevAudio}
            onSeek={(t) => {
              if (audioRef.current) {
                audioRef.current.currentTime = t;
                setCurrentTime(t);
              }
            }}
            onVolumeChange={(v) => {
              setVolume(v);
              setIsMuted(v === 0);
              if (audioRef.current) audioRef.current.volume = v;
            }}
            onToggleMute={() => {
              const next = !isMuted;
              setIsMuted(next);
              if (audioRef.current) audioRef.current.volume = next ? 0 : volume;
            }}
            onToggleShuffle={() => setShuffle((s) => !s)}
            onCycleRepeat={() =>
              setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
            }
            onPlaybackRateChange={(r) => {
              setPlaybackRate(r);
              if (audioRef.current) audioRef.current.playbackRate = r;
            }}
            onDeleteTrack={handleDeleteItem}
            onOpenAddModal={() => setAddModalKind('audio')}
            onLoadSamples={handleLoadSamples}
          />
        )}

        {activeMenu === 'video' && (
          <VideoPlayerView
            items={videoItems}
            currentVideo={currentVideo}
            videoSrc={videoSrc}
            isLoadingStream={isLoadingVideo}
            onSelectVideo={handleSelectVideo}
            onDeleteVideo={handleDeleteItem}
            onOpenAddModal={() => setAddModalKind('video')}
            onLoadSamples={handleLoadSamples}
          />
        )}

        <div style={{ display: activeMenu === 'downloader' ? 'block' : 'none' }}>
          <DownloaderView
            settings={settings}
            onSavedToLibrary={async (item) => {
              await saveMediaItem(item);
              const refreshed = await getAllMediaItems();
              setItems(refreshed);
              await refreshStats();
              showToast(`"${item.title}" disimpan ke library!`);
            }}
            onOpenSettings={() => setShowSettings(true)}
          />
        </div>
      </main>

      {/* Persistent Mini Audio Bar when browsing Video/Downloader */}
      {activeMenu !== 'audio' && currentAudio && !currentAudio.embedUrl && (
        <div className="mini-player-bar">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="track-title">{currentAudio.title}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {currentAudio.artist}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn" onClick={() => setActiveMenu('audio')}>
              Buka Player
            </button>
            <button type="button" className="play-fab" style={{ width: 40, height: 40 }} onClick={handleTogglePlay}>
              {isPlaying ? <Pause size={17} /> : <Play size={17} style={{ marginLeft: 2 }} />}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-nav" aria-label="Navigasi mobile">
        <button
          type="button"
          className={`mobile-nav-btn ${activeMenu === 'audio' ? 'active' : ''}`}
          onClick={() => setActiveMenu('audio')}
        >
          <Headphones size={20} />
          <span>Audio</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeMenu === 'video' ? 'active' : ''}`}
          onClick={() => setActiveMenu('video')}
        >
          <Film size={20} />
          <span>Video</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeMenu === 'downloader' ? 'active' : ''}`}
          onClick={() => setActiveMenu('downloader')}
        >
          <Download size={20} />
          <span>Downloader</span>
        </button>
      </nav>

      {/* Modals */}
      {addModalKind && (
        <MediaLibraryModal
          kind={addModalKind}
          settings={settings}
          onClose={() => setAddModalKind(null)}
          onAddItems={handleAddItems}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          storageStats={storageStats}
          onClose={() => setShowSettings(false)}
          onSaveSettings={async (next) => {
            await saveSettings(next);
            setSettings(next);
          }}
          onRefreshStats={refreshStats}
        />
      )}

      {showInstallGuide && (
        <div className="modal-backdrop" onClick={() => setShowInstallGuide(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Smartphone size={18} style={{ color: 'var(--accent-cyan)' }} /> Install PulseWave PWA
              </h3>
              <button type="button" className="btn btn-icon" onClick={() => setShowInstallGuide(false)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Android (Chrome / Edge):</strong>
                <br />
                Ketuk menu titik tiga (⋮) di pojok kanan atas browser, lalu pilih <strong>Install app</strong> / <strong>Tambahkan ke layar utama</strong>.
              </div>
              <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>iPhone / iPad (Safari):</strong>
                <br />
                Ketuk tombol <Share size={13} style={{ verticalAlign: 'middle' }} /> <strong>Share</strong> di bawah Safari, lalu pilih <strong>Add to Home Screen</strong>.
              </div>
              <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Desktop (Chrome / Edge):</strong>
                <br />
                Klik ikon <strong>Install</strong> di sisi kanan address bar (atau buka melalui HTTPS / <code>localhost</code> agar tombol install otomatis muncul).
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
}

export default App;
