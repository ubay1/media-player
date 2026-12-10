import React, { useMemo, useRef, useState } from 'react';
import {
  Film,
  Maximize,
  PictureInPicture2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import type { MediaItem, MediaSourceType } from '../types/media';
import { formatBytes } from '../services/storageService';

interface VideoPlayerViewProps {
  items: MediaItem[];
  currentVideo: MediaItem | null;
  videoSrc: string | null;
  isLoadingStream: boolean;
  onSelectVideo: (item: MediaItem) => void;
  onDeleteVideo: (item: MediaItem) => void;
  onOpenAddModal: () => void;
  onLoadSamples: () => void;
}

const SOURCE_LABELS: Record<MediaSourceType, string> = {
  'local-opfs': 'Lokal (OPFS)',
  'local-handle': 'Link Lokal',
  gdrive: 'Google Drive',
  spotify: 'Spotify',
  soundcloud: 'SoundCloud',
  youtube: 'YouTube',
  'direct-url': 'Direct URL',
};

export const VideoPlayerView: React.FC<VideoPlayerViewProps> = ({
  items,
  currentVideo,
  videoSrc,
  isLoadingStream,
  onSelectVideo,
  onDeleteVideo,
  onOpenAddModal,
  onLoadSamples,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | MediaSourceType>('all');
  const [playbackRate, setPlaybackRate] = useState(1);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesSource = sourceFilter === 'all' || item.sourceType === sourceFilter;
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q || item.title.toLowerCase().includes(q) || item.artist.toLowerCase().includes(q);
      return matchesSource && matchesQuery;
    });
  }, [items, search, sourceFilter]);

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const handlePip = async () => {
    const el = videoRef.current;
    if (!el || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
    } catch {
      // Ignore if PiP blocked
    }
  };

  const handleFullscreen = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore
    }
  };

  const isEmbed = Boolean(currentVideo?.embedUrl);

  return (
    <div className="player-grid">
      {/* Cinema Stage */}
      <section className="glass-card now-playing-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
            CINEMA PLAYER
          </span>
          {currentVideo && (
            <span className="source-tag">{SOURCE_LABELS[currentVideo.sourceType]}</span>
          )}
        </div>

        {currentVideo && isEmbed ? (
          <iframe
            key={currentVideo.id}
            src={currentVideo.embedUrl}
            className="video-embed-frame"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            title={currentVideo.title}
          />
        ) : currentVideo && videoSrc ? (
          <video
            ref={videoRef}
            key={videoSrc}
            src={videoSrc}
            controls
            autoPlay
            playsInline
            className="native-video"
            onLoadedMetadata={() => {
              if (videoRef.current) videoRef.current.playbackRate = playbackRate;
            }}
          />
        ) : (
          <div
            className="art-stage"
            style={{ aspectRatio: '16 / 9', minHeight: 220, flexDirection: 'column', gap: 10 }}
          >
            <Film size={44} style={{ color: 'var(--accent-cyan)', opacity: 0.7 }} />
            <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              {isLoadingStream ? 'Memuat video stream...' : 'Pilih video dari daftar atau tambah baru'}
            </span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
              {currentVideo ? currentVideo.title : 'Belum ada video dipilih'}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {currentVideo
                ? `${currentVideo.artist}${currentVideo.sizeBytes ? ` • ${formatBytes(currentVideo.sizeBytes)}` : ''}`
                : 'Mendukung MP4, WebM, MKV, YouTube, Google Drive & OPFS Lokal'}
            </p>
          </div>

          {!isEmbed && videoSrc && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <select
                value={playbackRate}
                onChange={(e) => handleSpeedChange(Number(e.target.value))}
                className="input-field"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }}
                aria-label="Kecepatan video"
              >
                <option value={0.5}>0.5x</option>
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
                <option value={2}>2.0x</option>
              </select>
              <button type="button" className="btn btn-icon" onClick={handlePip} title="Picture-in-Picture">
                <PictureInPicture2 size={17} />
              </button>
              <button type="button" className="btn btn-icon" onClick={handleFullscreen} title="Fullscreen">
                <Maximize size={17} />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Video Library */}
      <section className="glass-card playlist-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Video size={19} style={{ color: 'var(--accent-cyan)' }} />
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Koleksi Video ({filteredItems.length})</h3>
          </div>
          <button type="button" className="btn btn-primary" onClick={onOpenAddModal}>
            <Plus size={16} /> Tambah Video
          </button>
        </div>

        <div style={{ position: 'relative' }}>
          <Search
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
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari video..."
            className="input-field"
            style={{ paddingLeft: 36 }}
          />
        </div>

        <div className="filter-pills">
          {(
            [
              ['all', 'Semua'],
              ['local-opfs', 'Lokal (OPFS)'],
              ['local-handle', 'Link Lokal'],
              ['gdrive', 'Google Drive'],
              ['youtube', 'YouTube'],
              ['direct-url', 'Direct URL'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`pill ${sourceFilter === key ? 'active' : ''}`}
              onClick={() => setSourceFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredItems.length === 0 ? (
          <div
            style={{
              padding: '32px 16px',
              textAlign: 'center',
              color: 'var(--text-secondary)',
              border: '1px dashed var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <p style={{ margin: '0 0 12px', fontSize: '0.9rem' }}>Koleksi video masih kosong.</p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={onOpenAddModal}>
                <Plus size={15} /> Tambah Video
              </button>
              <button type="button" className="btn" onClick={onLoadSamples}>
                <Sparkles size={15} /> Muat Contoh Video
              </button>
            </div>
          </div>
        ) : (
          <div className="track-list">
            {filteredItems.map((item) => {
              const active = currentVideo?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`track-row ${active ? 'active' : ''}`}
                  onClick={() => onSelectVideo(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectVideo(item);
                  }}
                >
                  <div className="track-thumb">
                    {item.thumbnail ? (
                      <img src={item.thumbnail} alt={item.title} />
                    ) : (
                      <Film size={20} style={{ color: active ? '#67e8f9' : 'var(--text-secondary)' }} />
                    )}
                  </div>
                  <div className="track-meta">
                    <div className="track-title">{item.title}</div>
                    <div className="track-sub">
                      <span className="source-tag">{SOURCE_LABELS[item.sourceType]}</span>
                      <span>{item.artist}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-icon btn-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteVideo(item);
                    }}
                    title="Hapus video"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
