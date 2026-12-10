import React, { useMemo, useState } from 'react';
import {
  Disc3,
  ListMusic,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaItem, MediaSourceType } from '../types/media';
import { formatBytes } from '../services/storageService';

interface AudioPlayerViewProps {
  items: MediaItem[];
  currentItem: MediaItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  playbackRate: number;
  isLoadingStream: boolean;
  onSelectTrack: (item: MediaItem) => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onDeleteTrack: (item: MediaItem) => void;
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

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const AudioPlayerView: React.FC<AudioPlayerViewProps> = ({
  items,
  currentItem,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeatMode,
  playbackRate,
  isLoadingStream,
  onSelectTrack,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onPlaybackRateChange,
  onDeleteTrack,
  onOpenAddModal,
  onLoadSamples,
}) => {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | MediaSourceType>('all');

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesSource = sourceFilter === 'all' || item.sourceType === sourceFilter;
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q || item.title.toLowerCase().includes(q) || item.artist.toLowerCase().includes(q);
      return matchesSource && matchesQuery;
    });
  }, [items, search, sourceFilter]);

  const isEmbed = Boolean(currentItem?.embedUrl);

  return (
    <div className="player-grid">
      {/* Now Playing Stage */}
      <section className="glass-card now-playing-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
            SEDANG DIPUTAR
          </span>
          {currentItem && (
            <span className="source-tag">{SOURCE_LABELS[currentItem.sourceType]}</span>
          )}
        </div>

        {currentItem && isEmbed ? (
          <iframe
            key={currentItem.id}
            src={currentItem.embedUrl}
            className="embed-frame"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            title={currentItem.title}
          />
        ) : (
          <div className="art-stage">
            {currentItem?.thumbnail ? (
              <img src={currentItem.thumbnail} alt={currentItem.title} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
                <div className={`eq-bars ${isPlaying ? 'playing' : ''}`}>
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                </div>
                <Disc3
                  size={36}
                  style={{
                    color: 'var(--accent-cyan)',
                    opacity: 0.7,
                  }}
                />
              </div>
            )}
          </div>
        )}

        <div>
          <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>
            {currentItem ? currentItem.title : 'Belum ada audio dipilih'}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            {currentItem
              ? `${currentItem.artist}${currentItem.sizeBytes ? ` • ${formatBytes(currentItem.sizeBytes)}` : ''}`
              : 'Pilih lagu dari playlist atau tambahkan dari Web / Lokal / Google Drive'}
          </p>
        </div>

        {!isEmbed && (
          <>
            <div>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={Math.min(currentTime, duration || 100)}
                disabled={!currentItem || isLoadingStream}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="range-slider"
                aria-label="Seek audio"
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.75rem',
                  color: 'var(--text-secondary)',
                  marginTop: 6,
                }}
              >
                <span>{formatTime(currentTime)}</span>
                <span>{isLoadingStream ? 'Memuat stream...' : formatTime(duration)}</span>
              </div>
            </div>

            <div className="controls-row">
              <div className="transport-group">
                <button
                  type="button"
                  className={`btn btn-icon ${shuffle ? 'btn-primary' : ''}`}
                  onClick={onToggleShuffle}
                  title="Acak (Shuffle)"
                >
                  <Shuffle size={17} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  onClick={onPrev}
                  disabled={!currentItem}
                  title="Sebelumnya"
                >
                  <SkipBack size={18} />
                </button>
                <button
                  type="button"
                  className="play-fab"
                  onClick={onTogglePlay}
                  disabled={!currentItem || isLoadingStream}
                  title={isPlaying ? 'Jeda' : 'Putar'}
                >
                  {isPlaying ? <Pause size={22} /> : <Play size={22} style={{ marginLeft: 2 }} />}
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  onClick={onNext}
                  disabled={!currentItem}
                  title="Berikutnya"
                >
                  <SkipForward size={18} />
                </button>
                <button
                  type="button"
                  className={`btn btn-icon ${repeatMode !== 'off' ? 'btn-primary' : ''}`}
                  onClick={onCycleRepeat}
                  title={`Repeat: ${repeatMode}`}
                >
                  {repeatMode === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
                </button>
              </div>

              <div className="volume-group" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <select
                  value={playbackRate}
                  onChange={(e) => onPlaybackRateChange(Number(e.target.value))}
                  className="input-field"
                  style={{ width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}
                  aria-label="Kecepatan putar"
                >
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2.0x</option>
                </select>
                <button type="button" className="btn btn-icon" onClick={onToggleMute} title="Mute">
                  {isMuted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="range-slider"
                  style={{ width: 78 }}
                  aria-label="Volume"
                />
              </div>
            </div>
          </>
        )}
      </section>

      {/* Playlist & Sources */}
      <section className="glass-card playlist-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ListMusic size={19} style={{ color: 'var(--accent-purple)' }} />
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Playlist Audio ({filteredItems.length})</h3>
          </div>
          <button type="button" className="btn btn-primary" onClick={onOpenAddModal}>
            <Plus size={16} /> Tambah Audio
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
            placeholder="Cari judul, artis, atau sumber..."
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
              ['spotify', 'Spotify'],
              ['soundcloud', 'SoundCloud'],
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
            <p style={{ margin: '0 0 12px', fontSize: '0.9rem' }}>
              Playlist audio masih kosong.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={onOpenAddModal}>
                <Plus size={15} /> Tambah Lagu / Link
              </button>
              <button type="button" className="btn" onClick={onLoadSamples}>
                <Sparkles size={15} /> Muat Contoh Playlist
              </button>
            </div>
          </div>
        ) : (
          <div className="track-list">
            {filteredItems.map((item) => {
              const active = currentItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`track-row ${active ? 'active' : ''}`}
                  onClick={() => onSelectTrack(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectTrack(item);
                  }}
                >
                  <div className="track-thumb">
                    {item.thumbnail ? (
                      <img src={item.thumbnail} alt={item.title} />
                    ) : (
                      <Disc3 size={20} style={{ color: active ? '#c4b5fd' : 'var(--text-secondary)' }} />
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
                      onDeleteTrack(item);
                    }}
                    title="Hapus dari playlist"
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
