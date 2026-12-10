import type { DownloadPlatform } from '../types/media';

export function detectDownloadPlatform(rawUrl: string): DownloadPlatform {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('tiktok.com')) return 'tiktok';
  if (lower.includes('instagram.com')) return 'instagram';
  if (lower.includes('twitter.com') || lower.includes('x.com')) return 'twitter';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'facebook';
  if (lower.includes('soundcloud.com')) return 'soundcloud';
  if (lower.includes('vimeo.com')) return 'vimeo';
  if (/\.(mp4|mp3|webm|m4a|wav|ogg|flac|mov)(\?.*)?$/i.test(lower)) return 'direct';
  return 'unknown';
}

export function getPlatformLabel(platform: DownloadPlatform): string {
  const map: Record<DownloadPlatform, string> = {
    youtube: 'YouTube',
    tiktok: 'TikTok',
    instagram: 'Instagram',
    twitter: 'X / Twitter',
    facebook: 'Facebook',
    soundcloud: 'SoundCloud',
    vimeo: 'Vimeo',
    direct: 'Direct Media URL',
    unknown: 'Web URL',
  };
  return map[platform];
}

export async function downloadWithProgress(
  targetUrl: string,
  onProgress: (percent: number) => void,
): Promise<{ blob: Blob; fileName: string }> {
  const res = await fetch(targetUrl);
  if (!res.ok) {
    throw new Error(`Server mengembalikan status ${res.status}`);
  }

  const contentLength = Number(res.headers.get('content-length') || 0);
  const contentType = res.headers.get('content-type') || 'video/mp4';
  const disposition = res.headers.get('content-disposition') || '';
  const nameMatch = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
  const fallbackName = targetUrl.split('/').pop()?.split('?')[0] || `download-${Date.now()}.mp4`;
  const fileName = decodeURIComponent(nameMatch?.[1] || fallbackName);

  if (!res.body) {
    const blob = await res.blob();
    onProgress(100);
    return { blob, fileName };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(new Uint8Array(value));
      received += value.length;
      if (contentLength > 0) {
        onProgress(Math.min(99, Math.round((received / contentLength) * 100)));
      } else {
        onProgress(Math.min(90, Math.round((received / (1024 * 1024)) * 10)));
      }
    }
  }

  onProgress(100);
  return { blob: new Blob(chunks, { type: contentType }), fileName };
}

interface CobaltResponse {
  status?: 'tunnel' | 'redirect' | 'picker' | 'error';
  url?: string;
  filename?: string;
  picker?: { url: string; type?: string }[];
  error?: { code?: string };
}

export async function resolveViaDownloaderApi(
  apiUrl: string,
  mediaUrl: string,
  format: 'mp4' | 'mp3' | 'webm' | 'm4a',
  quality: string,
): Promise<{ downloadUrl: string; suggestedName: string }> {
  const endpoint = apiUrl.trim().replace(/\/+$/, '');
  if (!endpoint) {
    throw new Error('URL Backend Downloader belum diisi.');
  }

  const isAudioOnly = format === 'mp3' || format === 'm4a';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: mediaUrl,
      downloadMode: isAudioOnly ? 'audio' : 'auto',
      audioFormat: isAudioOnly ? format : 'mp3',
      videoQuality: quality.replace('p', ''),
    }),
  });

  if (!res.ok) {
    throw new Error(`API Downloader merespons dengan status ${res.status}`);
  }

  const data = (await res.json()) as CobaltResponse;
  if (data.status === 'error') {
    throw new Error(data.error?.code || 'API gagal memproses link ini.');
  }

  const resolvedUrl = data.url || data.picker?.[0]?.url;
  if (!resolvedUrl) {
    throw new Error('API tidak mengembalikan URL download yang valid.');
  }

  return {
    downloadUrl: resolvedUrl,
    suggestedName: data.filename || `pulsewave-${Date.now()}.${format}`,
  };
}
