import type { MediaItem, MediaKind, MediaSourceType } from '../types/media';

interface OEmbedResult {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

async function fetchOEmbed(endpoint: string): Promise<OEmbedResult | null> {
  try {
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    return (await res.json()) as OEmbedResult;
  } catch {
    return null;
  }
}

export function detectSourceFromUrl(rawUrl: string, fallbackKind: MediaKind): {
  sourceType: MediaSourceType;
  kind: MediaKind;
  embedUrl?: string;
  defaultTitle: string;
  defaultArtist: string;
} {
  const url = rawUrl.trim();
  const lower = url.toLowerCase();

  // Spotify: track, album, playlist, episode, show
  const spotifyMatch = url.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/i);
  if (spotifyMatch) {
    const [, type, id] = spotifyMatch;
    return {
      sourceType: 'spotify',
      kind: 'audio',
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
      defaultTitle: `Spotify ${type.charAt(0).toUpperCase() + type.slice(1)}`,
      defaultArtist: 'Spotify Web',
    };
  }

  // SoundCloud
  if (lower.includes('soundcloud.com/')) {
    const encoded = encodeURIComponent(url);
    return {
      sourceType: 'soundcloud',
      kind: 'audio',
      embedUrl: `https://w.soundcloud.com/player/?url=${encoded}&color=%238b5cf6&auto_play=true&hide_related=false&show_comments=false&show_user=true&show_reposts=false&show_teaser=true&visual=true`,
      defaultTitle: url.split('/').filter(Boolean).pop()?.replace(/-/g, ' ') || 'SoundCloud Track',
      defaultArtist: 'SoundCloud',
    };
  }

  // YouTube / YouTube Music
  const ytPlaylistMatch = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  const ytVideoMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/|music\.youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/);
  if (ytVideoMatch || ytPlaylistMatch) {
    const isYtMusic = lower.includes('music.youtube.com');
    let embedUrl = '';
    if (ytVideoMatch && ytPlaylistMatch) {
      embedUrl = `https://www.youtube.com/embed/${ytVideoMatch[1]}?list=${ytPlaylistMatch[1]}&autoplay=1`;
    } else if (ytPlaylistMatch) {
      embedUrl = `https://www.youtube.com/embed/videoseries?list=${ytPlaylistMatch[1]}&autoplay=1`;
    } else if (ytVideoMatch) {
      embedUrl = `https://www.youtube.com/embed/${ytVideoMatch[1]}?autoplay=1`;
    }
    return {
      sourceType: 'youtube',
      kind: isYtMusic ? 'audio' : fallbackKind,
      embedUrl,
      defaultTitle: isYtMusic ? 'YouTube Music Track' : 'YouTube Video',
      defaultArtist: isYtMusic ? 'YouTube Music' : 'YouTube',
    };
  }

  // Direct URL
  const isAudioExt = /\.(mp3|wav|ogg|flac|m4a|aac|opus)(\?.*)?$/i.test(lower);
  const isVideoExt = /\.(mp4|webm|mkv|mov|m3u8|ogv)(\?.*)?$/i.test(lower);
  const resolvedKind: MediaKind = isAudioExt ? 'audio' : isVideoExt ? 'video' : fallbackKind;
  const filename = url.split('/').pop()?.split('?')[0] || 'Stream Media';

  return {
    sourceType: 'direct-url',
    kind: resolvedKind,
    defaultTitle: decodeURIComponent(filename).replace(/\.[^/.]+$/, ''),
    defaultArtist: new URL(url).hostname,
  };
}

export async function createMediaItemFromUrl(
  rawUrl: string,
  preferredKind: MediaKind,
  playlistName = 'Web Playlist',
): Promise<MediaItem> {
  const parsed = detectSourceFromUrl(rawUrl, preferredKind);
  let title = parsed.defaultTitle;
  let artist = parsed.defaultArtist;
  let thumbnail: string | undefined;

  if (parsed.sourceType === 'spotify') {
    const meta = await fetchOEmbed(`https://open.spotify.com/oembed?url=${encodeURIComponent(rawUrl)}`);
    if (meta?.title) title = meta.title;
    if (meta?.thumbnail_url) thumbnail = meta.thumbnail_url;
  } else if (parsed.sourceType === 'soundcloud') {
    const meta = await fetchOEmbed(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(rawUrl)}`);
    if (meta?.title) title = meta.title;
    if (meta?.author_name) artist = meta.author_name;
    if (meta?.thumbnail_url) thumbnail = meta.thumbnail_url;
  } else if (parsed.sourceType === 'youtube') {
    const meta = await fetchOEmbed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(rawUrl)}`);
    if (meta?.title) title = meta.title;
    if (meta?.author_name) artist = meta.author_name;
    if (meta?.thumbnail_url) thumbnail = meta.thumbnail_url;
  }

  return {
    id: crypto.randomUUID(),
    title,
    artist,
    kind: parsed.kind,
    sourceType: parsed.sourceType,
    url: rawUrl.trim(),
    embedUrl: parsed.embedUrl,
    thumbnail,
    playlistName,
    addedAt: Date.now(),
  };
}

export function getSampleMediaItems(): MediaItem[] {
  const now = Date.now();
  return [
    {
      id: 'demo-audio-1',
      title: 'Midnight Synthwave (Direct MP3)',
      artist: 'SoundHelix Demo',
      kind: 'audio',
      sourceType: 'direct-url',
      url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
      playlistName: 'Demo Starter',
      addedAt: now - 1000,
    },
    {
      id: 'demo-audio-2',
      title: 'Lofi & Chill Beats Playlist',
      artist: 'Spotify Embed',
      kind: 'audio',
      sourceType: 'spotify',
      url: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn',
      embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DWWQRwui0ExPn?utm_source=generator&theme=0',
      playlistName: 'Demo Starter',
      addedAt: now - 2000,
    },
    {
      id: 'demo-audio-3',
      title: 'Ambient Electronic Set',
      artist: 'SoundCloud Embed',
      kind: 'audio',
      sourceType: 'soundcloud',
      url: 'https://soundcloud.com/forss/flickermood',
      embedUrl:
        'https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/forss/flickermood&color=%238b5cf6&auto_play=false&visual=true',
      playlistName: 'Demo Starter',
      addedAt: now - 3000,
    },
    {
      id: 'demo-video-1',
      title: 'Big Buck Bunny (Direct MP4)',
      artist: 'Blender Foundation',
      kind: 'video',
      sourceType: 'direct-url',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      playlistName: 'Demo Starter',
      addedAt: now - 4000,
    },
  ];
}
