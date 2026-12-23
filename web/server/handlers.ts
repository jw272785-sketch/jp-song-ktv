import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseLyricsText } from './romajiEngine.js';
import type { LrcCandidate, ResolveYoutubeResponse } from '../src/types.js';

type NodeReq = IncomingMessage & { body?: unknown };

export function extractYoutubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function cleanVideoTitle(rawTitle: string): { query: string; title: string; artist: string } {
  const stripped = rawTitle
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\((?:official|mv|music video|lyric|lyrics|audio|live|cover|フル|full|歌詞付|歌詞|高音質)[^)]*\)/gi,
      ' '
    )
    .replace(/（(?:フル|歌詞付|歌詞|カバー|cover|live|公式|mv)[^）]*）/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const quoteMatch = stripped.match(/(.+?)[「『](.+?)[」』]/);
  if (quoteMatch) {
    return {
      artist: quoteMatch[1].trim(),
      title: quoteMatch[2].trim(),
      query: `${quoteMatch[2].trim()} ${quoteMatch[1].trim()}`,
    };
  }

  const dashParts = stripped
    .split(/\s[-–—/／|]\s/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (dashParts.length >= 2) {
    return {
      title: dashParts[0],
      artist: dashParts[1],
      query: `${dashParts[0]} ${dashParts[1]}`,
    };
  }

  return {
    title: stripped || rawTitle,
    artist: '',
    query: stripped || rawTitle,
  };
}

interface LrcLibItem {
  id: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}

export async function searchLrcLib(query: string): Promise<LrcCandidate[]> {
  if (!query.trim()) return [];
  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(query.trim())}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'NightDriveJpKTV/0.1' },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as LrcLibItem[];
  if (!Array.isArray(data)) return [];

  const hasJapanese = (txt?: string) => Boolean(txt && /[\u3040-\u30ff\u4e00-\u9faf]/.test(txt));

  const ranked = [...data].sort((a, b) => {
    const score = (item: LrcLibItem) =>
      (item.syncedLyrics ? 10 : 0) +
      (hasJapanese(item.syncedLyrics || item.plainLyrics) ? 5 : 0);
    return score(b) - score(a);
  });

  return ranked.slice(0, 6).map((item) => ({
    id: item.id,
    trackName: item.trackName || 'Unknown',
    artistName: item.artistName || 'Unknown',
    duration: item.duration || 0,
    hasSynced: Boolean(item.syncedLyrics),
    syncedLyrics: item.syncedLyrics || undefined,
    plainLyrics: item.plainLyrics || undefined,
  }));
}

export async function readJsonBody<T>(req: NodeReq): Promise<T> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body ? (JSON.parse(req.body) as T) : ({} as T);
    }
    return req.body as T;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as T) : ({} as T);
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export async function handleResolveYoutube(req: NodeReq, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  try {
    const body = await readJsonBody<{ url?: string; customQuery?: string }>(req);
    const videoId = extractYoutubeVideoId(body.url || '');
    if (!videoId) {
      sendJson(res, 400, { error: '请输入有效的 YouTube 视频链接或 11 位视频 ID' });
      return;
    }

    let rawTitle = `YouTube Video (${videoId})`;
    let authorName = '';
    let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`
      );
      if (oembedRes.ok) {
        const oembed = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (oembed.title) rawTitle = oembed.title;
        if (oembed.author_name) authorName = oembed.author_name;
        if (oembed.thumbnail_url) thumbnail = oembed.thumbnail_url;
      }
    } catch {
      // Ignore oEmbed failure and proceed with fallback
    }

    const cleaned = cleanVideoTitle(rawTitle);
    const searchQuery = body.customQuery?.trim() || cleaned.query;

    let candidates = await searchLrcLib(searchQuery);
    if (candidates.length === 0 && cleaned.title && cleaned.title !== searchQuery) {
      candidates = await searchLrcLib(cleaned.title);
    }

    const best = candidates.find((c) => c.syncedLyrics) || candidates[0];
    const bestLyricsText = best?.syncedLyrics || best?.plainLyrics || '';
    const lines = bestLyricsText ? await parseLyricsText(bestLyricsText) : [];

    const payload: ResolveYoutubeResponse = {
      videoId,
      title: cleaned.title || rawTitle,
      artist: cleaned.artist || authorName || 'YouTube',
      thumbnail,
      matchedTrack: best
        ? {
            id: best.id,
            trackName: best.trackName,
            artistName: best.artistName,
            duration: best.duration,
          }
        : undefined,
      candidates,
      lines,
      source: lines.length > 0 ? 'lrclib' : 'none',
    };

    sendJson(res, 200, payload);
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : '解析 YouTube 链接失败',
    });
  }
}

export async function handleParseLyrics(req: NodeReq, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  try {
    const body = await readJsonBody<{ rawLyrics?: string; zhText?: string }>(req);
    const rawLyrics = body.rawLyrics || '';
    if (!rawLyrics.trim()) {
      sendJson(res, 400, { error: '请先输入或粘贴日文歌词' });
      return;
    }
    const zhLines = body.zhText
      ? body.zhText
          .split(/\r?\n/)
          .map((l) => l.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim())
          .filter(Boolean)
      : undefined;
    const lines = await parseLyricsText(rawLyrics, zhLines);
    sendJson(res, 200, { lines });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : '歌词转换失败',
    });
  }
}

export async function handleSearchLyrics(req: NodeReq, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const q = parsedUrl.searchParams.get('q') || '';
    const candidates = await searchLrcLib(q);
    sendJson(res, 200, { candidates });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : '歌词搜索失败',
    });
  }
}
